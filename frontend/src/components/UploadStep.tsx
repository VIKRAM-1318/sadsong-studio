'use client';

import { useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Film, Loader2, Trash2, UploadCloud } from 'lucide-react';
import {
  deleteVideoFromSession,
  formatBytes,
  formatTime,
  resolveApiUrl,
  uploadVideosToSession,
} from '@/lib/api';
import type { UploadedVideoItem } from '@/types/studio';

const MAX_VIDEOS = 60;
const MAX_SIZE_BYTES = 100 * 1024 * 1024;
const MAX_DURATION_SEC = 30;

interface UploadStepProps {
  sessionId: string;
  videos: UploadedVideoItem[];
  setVideos: React.Dispatch<React.SetStateAction<UploadedVideoItem[]>>;
  onContinue: () => void;
}

function defaultEditConfig() {
  return {
    song: null,
    songStart: 0,
    songVolume: 100,
    fadeIn: false,
    fadeOut: false,
    loopSong: true,
    muteOriginal: true,
    originalVolume: 10,
  };
}

function readBrowserVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve(null);
    }, 3000);
    video.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = Number.isFinite(video.duration) ? video.duration : null;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    video.onerror = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(null);
    };
    video.src = url;
  });
}

export function UploadStep({ sessionId, videos, setVideos, onContinue }: UploadStepProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const validVideos = videos.filter((v) => !v.rejected);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploadError(null);

    let currentValidCount = videos.filter((v) => !v.rejected).length;
    const toUpload: File[] = [];
    const instantRejected: UploadedVideoItem[] = [];

    for (const file of files) {
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (ext !== '.mp4' && ext !== '.mov') {
        instantRejected.push({
          id: `rej_${crypto.randomUUID().slice(0, 8)}`,
          originalName: file.name,
          size: file.size,
          duration: 0,
          width: 0,
          height: 0,
          fps: null,
          hasAudio: false,
          rejected: true,
          reason: 'Unsupported format. Only MP4 and MOV videos are accepted.',
          thumbnailUrl: null,
          edit: defaultEditConfig(),
        });
        continue;
      }

      if (file.size > MAX_SIZE_BYTES) {
        instantRejected.push({
          id: `rej_${crypto.randomUUID().slice(0, 8)}`,
          originalName: file.name,
          size: file.size,
          duration: 0,
          width: 0,
          height: 0,
          fps: null,
          hasAudio: false,
          rejected: true,
          reason: `File size ${formatBytes(file.size)} exceeds the 100 MB limit.`,
          thumbnailUrl: null,
          edit: defaultEditConfig(),
        });
        continue;
      }

      if (currentValidCount + toUpload.length >= MAX_VIDEOS) {
        instantRejected.push({
          id: `rej_${crypto.randomUUID().slice(0, 8)}`,
          originalName: file.name,
          size: file.size,
          duration: 0,
          width: 0,
          height: 0,
          fps: null,
          hasAudio: false,
          rejected: true,
          reason: `Batch limit reached (max ${MAX_VIDEOS} videos per session).`,
          thumbnailUrl: null,
          edit: defaultEditConfig(),
        });
        continue;
      }

      // Quick browser duration check to reject >30s immediately before uploading
      const quickDur = await readBrowserVideoDuration(file);
      if (quickDur !== null && quickDur > MAX_DURATION_SEC) {
        instantRejected.push({
          id: `rej_${crypto.randomUUID().slice(0, 8)}`,
          originalName: file.name,
          size: file.size,
          duration: quickDur,
          width: 0,
          height: 0,
          fps: null,
          hasAudio: false,
          rejected: true,
          reason: `Video is ${quickDur.toFixed(1)}s long (max 30s allowed).`,
          thumbnailUrl: null,
          edit: defaultEditConfig(),
        });
        continue;
      }

      toUpload.push(file);
    }

    if (instantRejected.length > 0) {
      setVideos((prev) => [...prev, ...instantRejected]);
    }

    if (toUpload.length === 0) return;

    // Upload in small chunks of 3 so up to 60 videos upload smoothly
    setUploadingCount(toUpload.length);
    try {
      for (let i = 0; i < toUpload.length; i += 3) {
        const chunk = toUpload.slice(i, i + 3);
        const uploaded = await uploadVideosToSession(sessionId, chunk);
        const mapped: UploadedVideoItem[] = uploaded.map((item) => ({
          id: item.id,
          originalName: item.originalName,
          size: item.size,
          duration: item.duration || 0,
          width: item.width || 0,
          height: item.height || 0,
          fps: item.fps ?? null,
          hasAudio: Boolean(item.hasAudio),
          rejected: item.rejected,
          reason: item.reason,
          thumbnailUrl: item.thumbnailUrl ? resolveApiUrl(item.thumbnailUrl) : null,
          streamUrl: item.streamUrl ? resolveApiUrl(item.streamUrl) : undefined,
          edit: defaultEditConfig(),
        }));
        setVideos((prev) => [...prev, ...mapped]);
        setUploadingCount((c) => Math.max(0, c - chunk.length));
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload videos to server.');
    } finally {
      setUploadingCount(0);
    }
  };

  const handleRemove = async (item: UploadedVideoItem) => {
    setVideos((prev) => prev.filter((v) => v.id !== item.id));
    if (!item.rejected) {
      try {
        await deleteVideoFromSession(sessionId, item.id);
      } catch {
        // Ignore cleanup failure
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files) handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`group cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition sm:p-12 ${
          dragOver
            ? 'border-pink-500 bg-pink-500/10'
            : 'border-white/15 bg-[#12121b] hover:border-pink-500/50 hover:bg-[#151521]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".mp4,.mov,video/mp4,video/quicktime"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500/20 to-violet-500/20 text-pink-400 transition group-hover:scale-105">
          {uploadingCount > 0 ? (
            <Loader2 className="h-7 w-7 animate-spin" />
          ) : (
            <UploadCloud className="h-7 w-7" />
          )}
        </div>
        <h1 className="mt-4 text-lg font-semibold text-white sm:text-xl">
          {uploadingCount > 0
            ? `Inspecting & uploading ${uploadingCount} video${uploadingCount > 1 ? 's' : ''}...`
            : 'Drop your Reels videos here'}
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Tap to browse or drag &amp; drop up to <strong className="text-zinc-200">60 videos</strong> at once
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-400">
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">Max 30s per video</span>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">MP4 or MOV</span>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">Max 100 MB each</span>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
            {validVideos.length} / {MAX_VIDEOS} uploaded
          </span>
        </div>
      </div>

      {uploadError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Video Grid */}
      {videos.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-200">
              Uploaded Videos ({validVideos.length} ready
              {videos.length - validVideos.length > 0
                ? ` · ${videos.length - validVideos.length} rejected`
                : ''}
              )
            </h2>
            {validVideos.length > 0 && (
              <button
                type="button"
                onClick={onContinue}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-pink-500/20 transition hover:brightness-110"
              >
                <span>Pick Sad Song</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {videos.map((v) => (
              <div
                key={v.id}
                className={`group relative flex flex-col overflow-hidden rounded-2xl border ${
                  v.rejected
                    ? 'border-rose-500/40 bg-rose-950/20'
                    : 'border-white/10 bg-[#12121b]'
                }`}
              >
                <div className="relative aspect-[9/14] w-full bg-black/50">
                  {v.thumbnailUrl && !v.rejected ? (
                    <img
                      src={v.thumbnailUrl}
                      alt={v.originalName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center">
                      {v.rejected ? (
                        <AlertCircle className="h-8 w-8 text-rose-400" />
                      ) : (
                        <Film className="h-8 w-8 text-zinc-600" />
                      )}
                    </div>
                  )}

                  {!v.rejected && (
                    <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                      {formatTime(v.duration)}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => handleRemove(v)}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-zinc-300 transition hover:bg-rose-600 hover:text-white"
                    title="Remove video"
                    aria-label={`Remove ${v.originalName}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-1 flex-col justify-between p-2.5">
                  <p className="truncate text-xs font-medium text-white" title={v.originalName}>
                    {v.originalName}
                  </p>
                  {v.rejected ? (
                    <p className="mt-1 text-[11px] leading-snug text-rose-300">{v.reason}</p>
                  ) : (
                    <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400">
                      <span>
                        {v.width}×{v.height}
                        {v.fps ? ` · ${Math.round(v.fps)}fps` : ''}
                      </span>
                      <span>{formatBytes(v.size)}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sticky mobile bottom CTA */}
      {validVideos.length > 0 && (
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onContinue}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:brightness-110 sm:w-auto"
          >
            <span>Continue to Pick Song ({validVideos.length} video{validVideos.length > 1 ? 's' : ''})</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
