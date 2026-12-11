'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  KeyRound,
  Loader2,
  Music,
  Pause,
  Play,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { formatTime, prepareYoutubeSong, uploadOwnSong } from '@/lib/api';
import { SONG_PRESETS, searchYoutubeSongs } from '@/lib/youtube';
import type { LanguageTab, SongAsset, UploadedVideoItem, YouTubeSearchResult } from '@/types/studio';

interface SongPickerStepProps {
  sessionId: string;
  apiKey: string;
  videos: UploadedVideoItem[];
  targetVideoId: string | 'all';
  onChangeTarget: (target: string | 'all') => void;
  onAssignSong: (song: SongAsset, target: string | 'all') => void;
  onOpenSettings: () => void;
  onContinueToEdit: () => void;
}

const LANGUAGES: LanguageTab[] = ['Telugu', 'Tamil', 'Hindi', 'All'];

export function SongPickerStep({
  sessionId,
  apiKey,
  videos,
  targetVideoId,
  onChangeTarget,
  onAssignSong,
  onOpenSettings,
  onContinueToEdit,
}: SongPickerStepProps) {
  const [language, setLanguage] = useState<LanguageTab>('Telugu');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [loadingVideoId, setLoadingVideoId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [uploadedSongs, setUploadedSongs] = useState<SongAsset[]>([]);
  const [songAssetCache, setSongAssetCache] = useState<Record<string, SongAsset>>({});

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ownAudioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setPreviewingId(null);
  };

  const runSearch = async (searchQuery: string, lang: LanguageTab) => {
    if (!apiKey.trim()) {
      setSearchError('Add your YouTube Data API v3 key in Settings to search songs, or upload your own MP3/M4A below.');
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const items = await searchYoutubeSongs(apiKey, searchQuery, lang);
      setResults(items);
      if (items.length === 0) {
        setSearchError('No songs found. Try a different search or upload your own MP3/M4A.');
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'YouTube search failed.');
    } finally {
      setSearching(false);
    }
  };

  const getOrFetchYoutubeAsset = async (item: YouTubeSearchResult): Promise<SongAsset> => {
    if (songAssetCache[item.videoId]) return songAssetCache[item.videoId];
    const asset = await prepareYoutubeSong(item.videoId, {
      title: item.title,
      channelTitle: item.channelTitle,
      thumbnailUrl: item.thumbnailUrl,
    });
    setSongAssetCache((prev) => ({ ...prev, [item.videoId]: asset }));
    return asset;
  };

  const handleTogglePreview = async (item: YouTubeSearchResult) => {
    if (previewingId === item.videoId) {
      stopPreview();
      return;
    }
    stopPreview();
    setLoadingVideoId(item.videoId);
    setSearchError(null);
    try {
      const asset = await getOrFetchYoutubeAsset(item);
      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      audioRef.current.src = asset.audioUrl;
      audioRef.current.currentTime = Math.min(30, Math.max(0, asset.duration * 0.25));
      audioRef.current.onended = () => setPreviewingId(null);
      await audioRef.current.play();
      setPreviewingId(item.videoId);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to preview audio.');
    } finally {
      setLoadingVideoId(null);
    }
  };

  const handleSelectYoutubeSong = async (item: YouTubeSearchResult) => {
    stopPreview();
    setLoadingVideoId(item.videoId);
    setSearchError(null);
    try {
      const asset = await getOrFetchYoutubeAsset(item);
      onAssignSong(asset, targetVideoId);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Could not prepare YouTube song.');
    } finally {
      setLoadingVideoId(null);
    }
  };

  const handleOwnSongUpload = async (file: File) => {
    setUploadingAudio(true);
    setSearchError(null);
    try {
      const asset = await uploadOwnSong(sessionId, file);
      setUploadedSongs((prev) => [asset, ...prev]);
      onAssignSong(asset, targetVideoId);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to upload audio file.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const allHaveSong = videos.length > 0 && videos.every((v) => Boolean(v.edit.song));
  const anyHasSong = videos.some((v) => Boolean(v.edit.song));

  return (
    <div className="space-y-6">
      {/* Target Video Selector */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#12121b] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">Assigning song to</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onChangeTarget('all')}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                targetVideoId === 'all'
                  ? 'bg-pink-500 text-white'
                  : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              All {videos.length} Videos
            </button>
            {videos.map((v, idx) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onChangeTarget(v.id)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  targetVideoId === v.id
                    ? 'bg-violet-600 text-white'
                    : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
              >
                <span className="max-w-[110px] truncate">
                  #{idx + 1} {v.originalName}
                </span>
                {v.edit.song && <Check className="h-3 w-3 text-emerald-300" />}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={!anyHasSong}
          onClick={() => {
            stopPreview();
            onContinueToEdit();
          }}
          className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-pink-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span>{allHaveSong ? 'Open Song Editor' : 'Continue to Editor'}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* API Key Missing Prompt */}
      {!apiKey.trim() && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <p className="text-sm font-semibold text-amber-200">YouTube API key not set yet</p>
              <p className="text-xs text-amber-200/80">
                Paste your free YouTube Data API v3 key in Settings to search Telugu, Tamil &amp; Hindi sad songs — or
                upload your own MP3/M4A below.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-black transition hover:bg-amber-300"
          >
            Add API Key
          </button>
        </div>
      )}

      {/* Search & Presets */}
      <div className="rounded-2xl border border-white/10 bg-[#12121b] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Language Tabs */}
          <div className="flex items-center gap-1 rounded-xl bg-black/40 p-1">
            {LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  language === lang ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>

          <p className="text-[11px] text-zinc-400">Songs are for your personal Reels; please respect copyright.</p>
        </div>

        {/* Preset Lists */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs font-medium text-zinc-400">
            <Sparkles className="h-3.5 w-3.5 text-pink-400" /> Presets:
          </span>
          {SONG_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setLanguage(preset.language);
                setQuery(preset.query);
                runSearch(preset.query, preset.language);
              }}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-200 transition hover:border-pink-500/50 hover:bg-pink-500/10"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query, language);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${language === 'All' ? 'Telugu / Tamil / Hindi' : language} sad songs...`}
              className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 focus:border-pink-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="flex items-center gap-2 rounded-xl bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
          >
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            <span className="hidden sm:inline">Search</span>
          </button>
        </form>

        {searchError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{searchError}</span>
          </div>
        )}

        {/* Search Results */}
        {results.length > 0 && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {results.map((item) => {
              const isBusy = loadingVideoId === item.videoId;
              const isPlaying = previewingId === item.videoId;
              const isAssignedToTarget =
                targetVideoId === 'all'
                  ? videos.every((v) => v.edit.song?.youtubeVideoId === item.videoId)
                  : videos.find((v) => v.id === targetVideoId)?.edit.song?.youtubeVideoId === item.videoId;

              return (
                <div
                  key={item.videoId}
                  className={`flex items-center gap-3 rounded-xl border p-2.5 transition ${
                    isAssignedToTarget
                      ? 'border-pink-500/60 bg-pink-500/10'
                      : 'border-white/10 bg-black/30 hover:border-white/20'
                  }`}
                >
                  <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                    {item.thumbnailUrl ? (
                      <img src={item.thumbnailUrl} alt={item.title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Music className="h-5 w-5 text-zinc-600" />
                      </div>
                    )}
                    <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[10px] font-medium text-white">
                      {formatTime(item.durationSec)}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 truncate text-[11px] text-zinc-400">{item.channelTitle}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleTogglePreview(item)}
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-white/15 disabled:opacity-50"
                      >
                        {isBusy && !isPlaying ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : isPlaying ? (
                          <Pause className="h-3 w-3 text-pink-400" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                        <span>{isPlaying ? 'Pause' : 'Preview'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSelectYoutubeSong(item)}
                        className={`flex items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                          isAssignedToTarget
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-pink-500 text-white hover:bg-pink-400'
                        }`}
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Fetching...</span>
                          </>
                        ) : isAssignedToTarget ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span>Selected</span>
                          </>
                        ) : (
                          <span>Use Song</span>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Upload Own Song Fallback */}
      <div className="rounded-2xl border border-white/10 bg-[#12121b] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Or upload your own song</h3>
            <p className="text-xs text-zinc-400">
              Works without any API key. Accepts MP3, M4A, or WAV audio files.
            </p>
          </div>
          <div>
            <input
              ref={ownAudioInputRef}
              type="file"
              accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleOwnSongUpload(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploadingAudio}
              onClick={() => ownAudioInputRef.current?.click()}
              className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              {uploadingAudio ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              <span>{uploadingAudio ? 'Uploading & analyzing...' : 'Upload MP3 / M4A / WAV'}</span>
            </button>
          </div>
        </div>

        {uploadedSongs.length > 0 && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {uploadedSongs.map((song) => {
              const isAssigned =
                targetVideoId === 'all'
                  ? videos.every((v) => v.edit.song?.key === song.key)
                  : videos.find((v) => v.id === targetVideoId)?.edit.song?.key === song.key;
              return (
                <div
                  key={song.key}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">{song.title}</p>
                    <p className="text-[11px] text-zinc-400">Uploaded · {formatTime(song.duration)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAssignSong(song, targetVideoId)}
                    className={`ml-3 shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isAssigned
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-pink-500 text-white hover:bg-pink-400'
                    }`}
                  >
                    {isAssigned ? 'Selected' : 'Use Song'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
