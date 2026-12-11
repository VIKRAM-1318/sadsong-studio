'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CopyCheck,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatTime } from '@/lib/api';
import { WaveformScrubber } from '@/components/WaveformScrubber';
import type { UploadedVideoItem, VideoEditConfig } from '@/types/studio';

interface EditorStepProps {
  videos: UploadedVideoItem[];
  activeVideoId: string;
  onSelectVideo: (videoId: string) => void;
  onUpdateVideoEdit: (videoId: string, patch: Partial<VideoEditConfig>) => void;
  onApplyToAll: (sourceVideoId: string) => void;
  onChangeSongForVideo: (videoId: string) => void;
  onStartExport: () => void;
  exporting: boolean;
  exportError: string | null;
}

export function EditorStep({
  videos,
  activeVideoId,
  onSelectVideo,
  onUpdateVideoEdit,
  onApplyToAll,
  onChangeSongForVideo,
  onStartExport,
  exporting,
  exportError,
}: EditorStepProps) {
  const activeVideo = videos.find((v) => v.id === activeVideoId) || videos[0];
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadOffset, setPlayheadOffset] = useState(0);
  const [appliedFlash, setAppliedFlash] = useState(false);

  const edit = activeVideo?.edit;
  const song = edit?.song || null;

  // Pause and reset preview when switching active video or song
  useEffect(() => {
    setIsPlaying(false);
    setPlayheadOffset(0);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
  }, [activeVideo?.id, song?.key]);

  // Sync audio element volume / original video mute
  useEffect(() => {
    if (!videoRef.current || !edit) return;
    videoRef.current.muted = edit.muteOriginal;
    videoRef.current.volume = edit.muteOriginal ? 0 : Math.max(0, Math.min(0.2, edit.originalVolume / 100));
  }, [edit?.muteOriginal, edit?.originalVolume, edit]);

  // 60fps audio fade & loop sync loop while playing
  useEffect(() => {
    if (!isPlaying || !activeVideo || !edit || !song) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    const tick = () => {
      const vid = videoRef.current;
      const aud = audioRef.current;
      if (vid && aud) {
        const elapsed = vid.currentTime;
        setPlayheadOffset(elapsed);

        const baseVol = Math.max(0, Math.min(1, edit.songVolume / 100));
        let fadeMult = 1;
        if (edit.fadeIn && elapsed < 1) {
          fadeMult = Math.min(fadeMult, Math.max(0, elapsed));
        }
        if (edit.fadeOut && activeVideo.duration > 1 && elapsed > activeVideo.duration - 1) {
          fadeMult = Math.min(fadeMult, Math.max(0, activeVideo.duration - elapsed));
        }
        aud.volume = Math.max(0, Math.min(1, baseVol * fadeMult));

        // Handle song loop or end if song segment finishes before video
        const remaining = Math.max(0.2, song.duration - edit.songStart);
        if (elapsed >= remaining) {
          if (edit.loopSong) {
            const targetAudioTime = edit.songStart + ((elapsed - remaining) % remaining);
            if (Math.abs(aud.currentTime - targetAudioTime) > 0.35) {
              aud.currentTime = targetAudioTime;
            }
            if (aud.paused && !vid.paused) {
              aud.play().catch(() => {});
            }
          } else if (!aud.paused) {
            aud.pause();
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, activeVideo, edit, song]);

  if (!activeVideo || !edit) return null;

  const startPreviewFrom = async (startSec: number, autoplay = true) => {
    const vid = videoRef.current;
    const aud = audioRef.current;
    if (!vid) return;

    vid.currentTime = 0;
    setPlayheadOffset(0);

    if (aud && song) {
      const clamped = Math.max(0, Math.min(startSec, Math.max(0, song.duration - 0.2)));
      aud.currentTime = clamped;
      aud.volume = edit.fadeIn ? 0 : Math.max(0, Math.min(1, edit.songVolume / 100));
    }

    if (autoplay) {
      try {
        await vid.play();
        if (aud && song) await aud.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const togglePlayPause = async () => {
    const vid = videoRef.current;
    const aud = audioRef.current;
    if (!vid) return;

    if (isPlaying) {
      vid.pause();
      aud?.pause();
      setIsPlaying(false);
    } else {
      if (vid.currentTime >= activeVideo.duration - 0.1) {
        await startPreviewFrom(edit.songStart, true);
        return;
      }
      if (aud && song) {
        const remaining = Math.max(0.2, song.duration - edit.songStart);
        const offset = edit.loopSong ? vid.currentTime % remaining : vid.currentTime;
        aud.currentTime = Math.min(song.duration, edit.songStart + offset);
      }
      await vid.play();
      if (aud && song) await aud.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const handleWaveformChange = (newStart: number, triggerPreview: boolean) => {
    onUpdateVideoEdit(activeVideo.id, { songStart: newStart });
    if (triggerPreview) {
      startPreviewFrom(newStart, true);
    }
  };

  const handleApplyAllClick = () => {
    onApplyToAll(activeVideo.id);
    setAppliedFlash(true);
    setTimeout(() => setAppliedFlash(false), 1800);
  };

  const missingSongsCount = videos.filter((v) => !v.edit.song).length;

  return (
    <div className="space-y-6">
      {/* Video Switcher Strip */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#12121b] p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
          {videos.map((v, idx) => {
            const isActive = v.id === activeVideo.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onSelectVideo(v.id)}
                className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition ${
                  isActive
                    ? 'border-pink-500 bg-pink-500/15 text-white'
                    : 'border-white/10 bg-black/30 text-zinc-300 hover:border-white/25'
                }`}
              >
                {v.thumbnailUrl && (
                  <img src={v.thumbnailUrl} alt="" className="h-8 w-6 rounded object-cover" />
                )}
                <div className="max-w-[130px]">
                  <p className="truncate text-xs font-medium">
                    #{idx + 1} {v.originalName}
                  </p>
                  <p className="truncate text-[10px] text-zinc-400">
                    {v.edit.song ? `${v.edit.song.title}` : 'No song selected'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {videos.length > 1 && song && (
          <button
            type="button"
            onClick={handleApplyAllClick}
            className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-pink-500/40 bg-pink-500/15 px-3.5 py-2 text-xs font-semibold text-pink-200 transition hover:bg-pink-500/25"
          >
            <CopyCheck className="h-3.5 w-3.5" />
            <span>
              {appliedFlash ? `Applied to all ${videos.length}!` : `Apply Song & Trim to All (${videos.length})`}
            </span>
          </button>
        )}
      </div>

      {/* Main Editor Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Video Preview Player */}
        <div className="lg:col-span-5">
          <div className="relative mx-auto max-w-[340px] overflow-hidden rounded-3xl border border-white/15 bg-black shadow-2xl">
            <div className="relative aspect-[9/16] w-full bg-black">
              <video
                ref={videoRef}
                src={activeVideo.streamUrl}
                playsInline
                preload="auto"
                onClick={togglePlayPause}
                onEnded={() => {
                  setIsPlaying(false);
                  audioRef.current?.pause();
                }}
                className="h-full w-full cursor-pointer object-contain"
              />

              {song && <audio ref={audioRef} src={song.audioUrl} preload="auto" crossOrigin="anonymous" />}

              {/* Top Overlay Pill */}
              <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
                <span className="truncate rounded-full bg-black/70 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                  {song ? `♪ ${song.title}` : 'No song selected'}
                </span>
                {song && (
                  <span className="shrink-0 rounded-full bg-pink-500/90 px-2.5 py-1 text-[11px] font-semibold text-white">
                    @{formatTime(edit.songStart)}
                  </span>
                )}
              </div>

              {/* Center Play/Pause Button */}
              <button
                type="button"
                onClick={togglePlayPause}
                className="absolute inset-0 flex items-center justify-center bg-black/10 transition hover:bg-black/25"
                aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
              >
                <span
                  className={`flex h-14 w-14 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md transition ${
                    isPlaying ? 'opacity-0 hover:opacity-100' : 'opacity-100'
                  }`}
                >
                  {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="ml-0.5 h-6 w-6" />}
                </span>
              </button>

              {/* Bottom Time Progress */}
              <div className="pointer-events-none absolute inset-x-3 bottom-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-white drop-shadow">
                  <span>{formatTime(playheadOffset, true)}</span>
                  <span>{formatTime(activeVideo.duration, true)}</span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full bg-gradient-to-r from-pink-500 to-violet-400"
                    style={{
                      width: `${Math.min(100, (playheadOffset / Math.max(0.1, activeVideo.duration)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Waveform & Controls Panel */}
        <div className="space-y-5 lg:col-span-7">
          {/* Active Song Header */}
          <div className="rounded-2xl border border-white/10 bg-[#12121b] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-pink-500/15 text-pink-400">
                  {song?.thumbnailUrl ? (
                    <img src={song.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Music className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">
                    {song ? song.title : 'No song chosen for this video'}
                  </p>
                  <p className="truncate text-xs text-zinc-400">
                    {song ? song.channelOrSubtitle : 'Pick a song to edit its hook & mix'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onChangeSongForVideo(activeVideo.id)}
                className="shrink-0 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
              >
                {song ? 'Change Song' : 'Pick Song'}
              </button>
            </div>

            {song && (
              <WaveformScrubber
                peaks={song.peaks}
                songDuration={song.duration}
                clipDuration={activeVideo.duration}
                startTime={edit.songStart}
                playheadOffset={playheadOffset}
                onChangeStart={handleWaveformChange}
              />
            )}
          </div>

          {/* Audio Mixing & Fades */}
          <div className="rounded-2xl border border-white/10 bg-[#12121b] p-4 sm:p-5 space-y-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <SlidersHorizontal className="h-4 w-4 text-pink-400" />
              <span>Audio Mix &amp; Effects</span>
            </div>

            {/* Song Volume */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-zinc-200">
                  <Volume2 className="h-3.5 w-3.5 text-pink-400" />
                  Sad Song Volume
                </span>
                <span className="font-semibold text-pink-300">{edit.songVolume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={edit.songVolume}
                onChange={(e) => onUpdateVideoEdit(activeVideo.id, { songVolume: Number(e.target.value) })}
                className="w-full cursor-pointer"
              />
            </div>

            {/* Mute Original Audio Toggle + Optional 0-20% Mix */}
            <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <VolumeX className="h-4 w-4 text-zinc-400" />
                  <div>
                    <p className="text-xs font-semibold text-white">Mute original video audio</p>
                    <p className="text-[11px] text-zinc-400">
                      {edit.muteOriginal
                        ? 'Original song/audio is completely stripped.'
                        : 'Mixing subtle original audio underneath the sad song.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={edit.muteOriginal}
                  onClick={() =>
                    onUpdateVideoEdit(activeVideo.id, { muteOriginal: !edit.muteOriginal })
                  }
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    edit.muteOriginal ? 'bg-pink-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`block h-5 w-5 translate-y-0.5 rounded-full bg-white transition ${
                      edit.muteOriginal ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {!edit.muteOriginal && (
                <div className="space-y-1.5 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300">Keep original audio at low volume</span>
                    <span className="font-semibold text-violet-300">{edit.originalVolume}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={edit.originalVolume}
                    onChange={(e) =>
                      onUpdateVideoEdit(activeVideo.id, { originalVolume: Number(e.target.value) })
                    }
                    className="w-full cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Toggles: Fade In, Fade Out, Loop */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => onUpdateVideoEdit(activeVideo.id, { fadeIn: !edit.fadeIn })}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                  edit.fadeIn
                    ? 'border-pink-500/60 bg-pink-500/15 text-white'
                    : 'border-white/10 bg-black/30 text-zinc-400 hover:text-white'
                }`}
              >
                <span>Fade In (1s)</span>
                <span className={`h-2 w-2 rounded-full ${edit.fadeIn ? 'bg-pink-400' : 'bg-zinc-600'}`} />
              </button>

              <button
                type="button"
                onClick={() => onUpdateVideoEdit(activeVideo.id, { fadeOut: !edit.fadeOut })}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                  edit.fadeOut
                    ? 'border-pink-500/60 bg-pink-500/15 text-white'
                    : 'border-white/10 bg-black/30 text-zinc-400 hover:text-white'
                }`}
              >
                <span>Fade Out (1s)</span>
                <span className={`h-2 w-2 rounded-full ${edit.fadeOut ? 'bg-pink-400' : 'bg-zinc-600'}`} />
              </button>

              <button
                type="button"
                onClick={() => onUpdateVideoEdit(activeVideo.id, { loopSong: !edit.loopSong })}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                  edit.loopSong
                    ? 'border-violet-500/60 bg-violet-500/15 text-white'
                    : 'border-white/10 bg-black/30 text-zinc-400 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Repeat className="h-3.5 w-3.5" />
                  Loop if shorter
                </span>
                <span className={`h-2 w-2 rounded-full ${edit.loopSong ? 'bg-violet-400' : 'bg-zinc-600'}`} />
              </button>
            </div>
          </div>

          {exportError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {exportError}
            </div>
          )}

          {/* Export CTA */}
          <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
            <p className="text-xs text-zinc-400">
              {missingSongsCount > 0
                ? `${missingSongsCount} video${missingSongsCount > 1 ? 's' : ''} still need a song.`
                : 'Exports full original resolution · H.264 CRF 18 · AAC 192k · Loudness normalized'}
            </p>
            <button
              type="button"
              disabled={exporting || missingSongsCount > 0}
              onClick={() => {
                videoRef.current?.pause();
                audioRef.current?.pause();
                setIsPlaying(false);
                onStartExport();
              }}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              <span>{exporting ? 'Starting Queue...' : `Export All (${videos.length} Video${videos.length > 1 ? 's' : ''})`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
