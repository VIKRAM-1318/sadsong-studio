'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';
import { testYoutubeApiKey } from '@/lib/youtube';

interface SettingsModalProps {
  open: boolean;
  initialKey: string;
  onClose: () => void;
  onSaveKey: (key: string) => void;
}

export function SettingsModal({ open, initialKey, onClose, onSaveKey }: SettingsModalProps) {
  const [keyInput, setKeyInput] = useState(initialKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    if (open) {
      setKeyInput(initialKey);
      setStatus(null);
    }
  }, [open, initialKey]);

  if (!open) return null;

  const handleSave = () => {
    onSaveKey(keyInput.trim());
    setStatus({ type: 'ok', msg: 'Saved in your browser localStorage.' });
  };

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    try {
      await testYoutubeApiKey(keyInput);
      onSaveKey(keyInput.trim());
      setStatus({ type: 'ok', msg: 'Key works! Saved to your browser.' });
    } catch (err) {
      setStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Key validation failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleClear = () => {
    setKeyInput('');
    onSaveKey('');
    setStatus({ type: 'ok', msg: 'API key removed from this browser.' });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#12121b] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pink-500/15 text-pink-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">YouTube Data API v3 Key</h2>
              <p className="text-xs text-zinc-400">Paste once to search Telugu, Tamil &amp; Hindi sad songs</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="yt-api-key" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Your API Key
            </label>
            <div className="relative">
              <input
                id="yt-api-key"
                type={showKey ? 'text' : 'password'}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-3.5 pr-10 text-sm text-white placeholder-zinc-500 focus:border-pink-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                aria-label={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-200/90">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <p>
              Your key is stored <strong>only in your browser (localStorage)</strong> and sent directly from your
              browser to YouTube&apos;s API. It is never sent to our backend server.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-zinc-300 space-y-1">
            <p className="font-medium text-white">How to get a free key (10,000 units/day):</p>
            <ol className="list-decimal space-y-0.5 pl-4 text-zinc-400">
              <li>Open Google Cloud Console and create/select a project.</li>
              <li>Go to APIs &amp; Services → Library → Enable <strong>YouTube Data API v3</strong>.</li>
              <li>Go to Credentials → Create Credentials → <strong>API Key</strong> and paste it above.</li>
            </ol>
            <p className="pt-1 text-[11px] text-zinc-500">
              No key? You can still upload your own MP3, M4A, or WAV songs in Step 2.
            </p>
          </div>

          {status && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${
                status.type === 'ok'
                  ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border border-rose-500/30 bg-rose-500/10 text-rose-300'
              }`}
            >
              {status.type === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              <span>{status.msg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={handleClear}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-medium text-zinc-400 transition hover:bg-white/5 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove Key
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={testing || !keyInput.trim()}
                onClick={handleTest}
                className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-40"
              >
                {testing ? 'Testing...' : 'Test & Save'}
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="rounded-xl bg-gradient-to-r from-pink-500 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-pink-500/20 transition hover:brightness-110"
              >
                Save Key
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
