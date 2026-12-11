'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import { formatBytes, formatTime, getDownloadAllZipUrl, getDownloadVideoUrl } from '@/lib/api';
import type { BatchSnapshot } from '@/types/studio';

interface DownloadStepProps {
  batch: BatchSnapshot;
  onBackToEdit: () => void;
  onClearAndStartOver: () => void;
}

export function DownloadStep({ batch, onBackToEdit, onClearAndStartOver }: DownloadStepProps) {
  const [previewItem, setPreviewItem] = useState<{ videoId: string; title: string } | null>(null);

  const overallPct =
    batch.total > 0
      ? Math.round(batch.items.reduce((acc, item) => acc + item.progress, 0) / batch.total)
      : 0;

  return (
    <div className="space-y-6">
      {/* Batch Summary Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#12121b] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-white">
              {batch.allFinished ? 'Your Reels are ready!' : 'Rendering your Reels...'}
            </h2>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-zinc-200">
              {batch.doneCount} / {batch.total} Done
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            {batch.allFinished
              ? 'Full original resolution preserved · Normalized audio · Ready for Instagram Reels.'
              : `Processing up to 3 videos in parallel (${batch.processingCount} active, ${batch.queuedCount} queued)...`}
          </p>
          <div className="mt-2 h-2 w-full max-w-md overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-pink-500 to-violet-500 transition-all duration-300"
              style={{ width: `${overallPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {batch.doneCount > 0 && (
            <a
              href={getDownloadAllZipUrl(batch.batchId)}
              download="sadsong-studio-reels.zip"
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:brightness-110"
            >
              <Archive className="h-4 w-4" />
              <span>Download All ZIP ({batch.doneCount})</span>
            </a>
          )}
          <button
            type="button"
            onClick={onBackToEdit}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Editor</span>
          </button>
          <button
            type="button"
            onClick={onClearAndStartOver}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3.5 py-2.5 text-xs font-medium text-zinc-400 transition hover:bg-white/5 hover:text-rose-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Clear Batch</span>
          </button>
        </div>
      </div>

      {/* Per-Video Queue List */}
      <div className="space-y-3">
        {batch.items.map((item) => (
          <div
            key={item.videoId}
            className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#12121b] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2.5">
                {item.status === 'done' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
                {item.status === 'processing' && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-pink-400" />}
                {item.status === 'queued' && <Clock className="h-4 w-4 shrink-0 text-zinc-400" />}
                {item.status === 'failed' && <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />}

                <p className="truncate text-sm font-semibold text-white">{item.outputFilename}</p>

                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    item.status === 'done'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : item.status === 'processing'
                        ? 'bg-pink-500/15 text-pink-300'
                        : item.status === 'failed'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-white/10 text-zinc-400'
                  }`}
                >
                  {item.status}
                </span>
              </div>

              {/* Progress bar */}
              <div className="flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full transition-all duration-300 ${
                      item.status === 'failed'
                        ? 'bg-rose-500'
                        : item.status === 'done'
                          ? 'bg-emerald-400'
                          : 'bg-gradient-to-r from-pink-500 to-violet-500'
                    }`}
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
                <span className="w-10 text-right text-xs font-medium text-zinc-400">{item.progress}%</span>
              </div>

              {item.status === 'failed' && item.error && (
                <p className="text-xs text-rose-300">{item.error}</p>
              )}

              {item.status === 'done' && item.outputInfo && (
                <p className="text-xs text-zinc-400">
                  {item.outputInfo.width}×{item.outputInfo.height}
                  {item.outputInfo.fps ? ` · ${Math.round(item.outputInfo.fps)}fps` : ''} ·{' '}
                  {formatTime(item.outputInfo.duration)} · {formatBytes(item.outputInfo.size)}
                </p>
              )}
            </div>

            {item.status === 'done' && (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewItem({ videoId: item.videoId, title: item.outputFilename })}
                  className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Preview</span>
                </button>
                <a
                  href={getDownloadVideoUrl(batch.batchId, item.videoId, false)}
                  download={item.outputFilename}
                  className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-zinc-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </a>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Finished Video Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-[#12121b] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <p className="truncate text-sm font-semibold text-white">{previewItem.title}</p>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-black">
              <video
                src={getDownloadVideoUrl(batch.batchId, previewItem.videoId, true)}
                controls
                autoPlay
                playsInline
                className="mx-auto max-h-[72vh] w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
