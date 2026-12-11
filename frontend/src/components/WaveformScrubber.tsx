'use client';

import { useRef, useState } from 'react';
import { formatTime } from '@/lib/api';

interface WaveformScrubberProps {
  peaks: number[];
  songDuration: number;
  clipDuration: number;
  startTime: number;
  playheadOffset: number; // 0..clipDuration
  onChangeStart: (newStart: number, triggerPreview: boolean) => void;
}

export function WaveformScrubber({
  peaks,
  songDuration,
  clipDuration,
  startTime,
  playheadOffset,
  onChangeStart,
}: WaveformScrubberProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const safeSongDur = Math.max(1, songDuration);
  const effectiveClip = Math.min(clipDuration, safeSongDur);
  const maxStart = safeSongDur > effectiveClip ? Math.max(0, safeSongDur - effectiveClip) : Math.max(0, safeSongDur - 0.5);

  const clampedStart = Math.max(0, Math.min(startTime, maxStart));
  const windowLeftPct = (clampedStart / safeSongDur) * 100;
  const windowWidthPct = Math.min(100 - windowLeftPct, (effectiveClip / safeSongDur) * 100);
  const playheadPct = Math.min(
    100,
    ((clampedStart + Math.min(playheadOffset, effectiveClip)) / safeSongDur) * 100
  );

  const pointerToStartTime = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return clampedStart;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const rawSec = ratio * safeSongDur;
    return Math.round(Math.max(0, Math.min(maxStart, rawSec)) * 10) / 10;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    const nextStart = pointerToStartTime(e.clientX);
    onChangeStart(nextStart, false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const nextStart = pointerToStartTime(e.clientX);
    onChangeStart(nextStart, false);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    const nextStart = pointerToStartTime(e.clientX);
    onChangeStart(nextStart, true);
  };

  const nudge = (delta: number) => {
    const next = Math.round(Math.max(0, Math.min(maxStart, clampedStart + delta)) * 10) / 10;
    onChangeStart(next, true);
  };

  const bars = peaks.length > 0 ? peaks : Array.from({ length: 120 }, () => 0.35);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-pink-500/20 px-2 py-0.5 font-semibold text-pink-300">
            Starts at {formatTime(clampedStart)}
          </span>
          <span className="text-zinc-400">
            → {formatTime(Math.min(safeSongDur, clampedStart + effectiveClip))} ({effectiveClip.toFixed(1)}s clip)
          </span>
        </div>
        <span className="text-zinc-500">Total {formatTime(safeSongDur)}</span>
      </div>

      {/* Interactive Instagram-style Waveform Box */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setDragging(false)}
        className="relative h-24 w-full cursor-ew-resize touch-none select-none overflow-hidden rounded-2xl border border-white/15 bg-black/60 px-1 py-2"
        role="slider"
        aria-label="Song start position"
        aria-valuemin={0}
        aria-valuemax={Math.round(maxStart)}
        aria-valuenow={Math.round(clampedStart)}
      >
        {/* Waveform Bars */}
        <div className="relative flex h-full w-full items-center justify-between gap-[1px]">
          {bars.map((amp, idx) => {
            const barPct = (idx / bars.length) * 100;
            const inWindow = barPct >= windowLeftPct && barPct <= windowLeftPct + windowWidthPct;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors duration-75 ${
                  inWindow
                    ? 'bg-gradient-to-t from-pink-500 via-rose-400 to-violet-400'
                    : 'bg-zinc-700/60'
                }`}
                style={{ height: `${Math.max(12, Math.round(amp * 92))}%` }}
              />
            );
          })}
        </div>

        {/* Selected Clip Window Overlay */}
        <div
          className="pointer-events-none absolute inset-y-1 rounded-xl border-2 border-pink-400 bg-pink-500/10 shadow-[0_0_20px_rgba(236,72,153,0.25)]"
          style={{
            left: `${windowLeftPct}%`,
            width: `${Math.max(2, windowWidthPct)}%`,
          }}
        >
          <div className="absolute -left-0.5 top-1/2 h-6 w-1.5 -translate-y-1/2 rounded-full bg-white shadow" />
          <div className="absolute -right-0.5 top-1/2 h-6 w-1.5 -translate-y-1/2 rounded-full bg-white shadow" />
        </div>

        {/* Live Playhead */}
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
          style={{ left: `${playheadPct}%` }}
        />
      </div>

      {/* Fine-tune controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-zinc-400">Drag or tap waveform to pick the hook</p>
        <div className="flex items-center gap-1">
          {[-5, -1, -0.5, 0.5, 1, 5].map((delta) => (
            <button
              key={delta}
              type="button"
              onClick={() => nudge(delta)}
              className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/15"
            >
              {delta > 0 ? `+${delta}s` : `${delta}s`}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
