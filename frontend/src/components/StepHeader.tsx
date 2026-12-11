'use client';

import { Check, KeyRound, Music2, Settings } from 'lucide-react';
import type { StudioStep } from '@/types/studio';

interface StepHeaderProps {
  currentStep: StudioStep;
  onStepChange: (step: StudioStep) => void;
  hasVideos: boolean;
  hasAnySong: boolean;
  hasBatch: boolean;
  hasApiKey: boolean;
  onOpenSettings: () => void;
}

const STEPS: { id: StudioStep; num: number; label: string }[] = [
  { id: 'upload', num: 1, label: 'Upload' },
  { id: 'song', num: 2, label: 'Pick Song' },
  { id: 'edit', num: 3, label: 'Edit' },
  { id: 'download', num: 4, label: 'Download' },
];

export function StepHeader({
  currentStep,
  onStepChange,
  hasVideos,
  hasAnySong,
  hasBatch,
  hasApiKey,
  onOpenSettings,
}: StepHeaderProps) {
  const canVisit = (step: StudioStep) => {
    if (step === 'upload') return true;
    if (step === 'song') return hasVideos;
    if (step === 'edit') return hasVideos && hasAnySong;
    if (step === 'download') return hasBatch;
    return false;
  };

  const currentIdx = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#09090f]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 via-rose-500 to-violet-600 shadow-lg shadow-pink-500/20">
              <Music2 className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">SadSong Studio</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                  Reels Editor
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">Free · No watermark · Full quality</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 sm:hidden"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>API Key</span>
            <span
              className={`h-2 w-2 rounded-full ${hasApiKey ? 'bg-emerald-400' : 'bg-amber-400'}`}
              title={hasApiKey ? 'YouTube API key saved' : 'API key not set'}
            />
          </button>
        </div>

        {/* 1 Upload -> 2 Pick Song -> 3 Edit -> 4 Download */}
        <nav aria-label="Editor steps" className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          {STEPS.map((step, idx) => {
            const active = step.id === currentStep;
            const enabled = canVisit(step.id);
            const completed = idx < currentIdx && enabled;
            return (
              <div key={step.id} className="flex items-center">
                <button
                  type="button"
                  disabled={!enabled}
                  onClick={() => enabled && onStepChange(step.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-gradient-to-r from-pink-500 to-violet-600 text-white shadow-md shadow-pink-500/20'
                      : enabled
                        ? 'bg-white/5 text-zinc-300 hover:bg-white/10'
                        : 'cursor-not-allowed bg-transparent text-zinc-600'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : completed
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-white/10 text-zinc-400'
                    }`}
                  >
                    {completed ? <Check className="h-2.5 w-2.5" /> : step.num}
                  </span>
                  <span>{step.label}</span>
                </button>
                {idx < STEPS.length - 1 && <span className="mx-1 text-xs text-zinc-600">→</span>}
              </div>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onOpenSettings}
          className="hidden items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 sm:flex"
        >
          <KeyRound className="h-3.5 w-3.5 text-pink-400" />
          <span>Settings</span>
          <span
            className={`h-2 w-2 rounded-full ${hasApiKey ? 'bg-emerald-400' : 'bg-amber-400'}`}
            title={hasApiKey ? 'YouTube API key saved' : 'Add YouTube API key'}
          />
        </button>
      </div>
    </header>
  );
}
