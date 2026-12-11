'use client';

import { useEffect, useState } from 'react';
import { StepHeader } from '@/components/StepHeader';
import { SettingsModal } from '@/components/SettingsModal';
import { UploadStep } from '@/components/UploadStep';
import { SongPickerStep } from '@/components/SongPickerStep';
import { EditorStep } from '@/components/EditorStep';
import { DownloadStep } from '@/components/DownloadStep';
import {
  clearBackendSession,
  fetchBatchStatus,
  startBatchProcessing,
  type ProcessItemPayload,
} from '@/lib/api';
import { getStoredYoutubeApiKey, saveYoutubeApiKey } from '@/lib/youtube';
import type {
  BatchSnapshot,
  SongAsset,
  StudioStep,
  UploadedVideoItem,
  VideoEditConfig,
} from '@/types/studio';

function createSessionId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `sess_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function SadSongStudioPage() {
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [step, setStep] = useState<StudioStep>('upload');
  const [apiKey, setApiKey] = useState<string>('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [videos, setVideos] = useState<UploadedVideoItem[]>([]);
  const [songTargetVideoId, setSongTargetVideoId] = useState<string | 'all'>('all');
  const [activeEditorVideoId, setActiveEditorVideoId] = useState<string>('');

  const [batch, setBatch] = useState<BatchSnapshot | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    setApiKey(getStoredYoutubeApiKey());
  }, []);

  const validVideos = videos.filter((v) => !v.rejected);

  // Keep activeEditorVideoId pointed at a valid video
  useEffect(() => {
    if (validVideos.length > 0 && !validVideos.some((v) => v.id === activeEditorVideoId)) {
      setActiveEditorVideoId(validVideos[0].id);
    }
  }, [validVideos, activeEditorVideoId]);

  // Poll active batch status until all jobs finish
  useEffect(() => {
    if (!batch || batch.allFinished) return;
    const timer = setInterval(async () => {
      try {
        const updated = await fetchBatchStatus(batch.batchId);
        setBatch(updated);
      } catch {
        // Retry on next tick
      }
    }, 800);
    return () => clearInterval(timer);
  }, [batch]);

  const handleSaveApiKey = (newKey: string) => {
    saveYoutubeApiKey(newKey);
    setApiKey(newKey);
  };

  const handleAssignSong = (song: SongAsset, target: string | 'all') => {
    setVideos((prev) =>
      prev.map((v) => {
        if (v.rejected) return v;
        if (target === 'all' || v.id === target) {
          return {
            ...v,
            edit: {
              ...v.edit,
              song,
              songStart: 0,
            },
          };
        }
        return v;
      })
    );
    if (target !== 'all') {
      setActiveEditorVideoId(target);
      setStep('edit');
    }
  };

  const handleUpdateVideoEdit = (videoId: string, patch: Partial<VideoEditConfig>) => {
    setVideos((prev) =>
      prev.map((v) => (v.id === videoId ? { ...v, edit: { ...v.edit, ...patch } } : v))
    );
  };

  const handleApplyToAll = (sourceVideoId: string) => {
    const src = validVideos.find((v) => v.id === sourceVideoId);
    if (!src) return;
    setVideos((prev) =>
      prev.map((v) => (v.rejected ? v : { ...v, edit: { ...src.edit } }))
    );
  };

  const handleStartExport = async () => {
    setExportError(null);
    const items: ProcessItemPayload[] = [];
    for (const v of validVideos) {
      if (!v.edit.song) {
        setExportError(`Please select a song for "${v.originalName}".`);
        return;
      }
      items.push({
        videoId: v.id,
        songSource: v.edit.song.source,
        youtubeVideoId: v.edit.song.youtubeVideoId,
        uploadedSongId: v.edit.song.uploadedSongId,
        muteOriginal: v.edit.muteOriginal,
        originalVolume: v.edit.originalVolume,
        songStart: v.edit.songStart,
        songVolume: v.edit.songVolume,
        fadeIn: v.edit.fadeIn,
        fadeOut: v.edit.fadeOut,
        loopSong: v.edit.loopSong,
      });
    }

    setExporting(true);
    try {
      const snapshot = await startBatchProcessing(sessionId, items);
      setBatch(snapshot);
      setStep('download');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to start export batch.');
    } finally {
      setExporting(false);
    }
  };

  const handleClearBatch = async () => {
    const oldSessionId = sessionId;
    setVideos([]);
    setBatch(null);
    setSongTargetVideoId('all');
    setActiveEditorVideoId('');
    setExportError(null);
    setSessionId(createSessionId());
    setStep('upload');
    try {
      await clearBackendSession(oldSessionId);
    } catch {
      // Non-fatal
    }
  };

  return (
    <div className="min-h-screen bg-[#09090f] text-zinc-100">
      <StepHeader
        currentStep={step}
        onStepChange={setStep}
        hasVideos={validVideos.length > 0}
        hasAnySong={validVideos.some((v) => Boolean(v.edit.song))}
        hasBatch={Boolean(batch)}
        hasApiKey={Boolean(apiKey.trim())}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        {step === 'upload' && (
          <UploadStep
            sessionId={sessionId}
            videos={videos}
            setVideos={setVideos}
            onContinue={() => {
              setSongTargetVideoId('all');
              setStep('song');
            }}
          />
        )}

        {step === 'song' && (
          <SongPickerStep
            sessionId={sessionId}
            apiKey={apiKey}
            videos={validVideos}
            targetVideoId={songTargetVideoId}
            onChangeTarget={setSongTargetVideoId}
            onAssignSong={handleAssignSong}
            onOpenSettings={() => setSettingsOpen(true)}
            onContinueToEdit={() => setStep('edit')}
          />
        )}

        {step === 'edit' && (
          <EditorStep
            videos={validVideos}
            activeVideoId={activeEditorVideoId}
            onSelectVideo={setActiveEditorVideoId}
            onUpdateVideoEdit={handleUpdateVideoEdit}
            onApplyToAll={handleApplyToAll}
            onChangeSongForVideo={(vidId) => {
              setSongTargetVideoId(vidId);
              setStep('song');
            }}
            onStartExport={handleStartExport}
            exporting={exporting}
            exportError={exportError}
          />
        )}

        {step === 'download' && batch && (
          <DownloadStep
            batch={batch}
            onBackToEdit={() => setStep('edit')}
            onClearAndStartOver={handleClearBatch}
          />
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        initialKey={apiKey}
        onClose={() => setSettingsOpen(false)}
        onSaveKey={handleSaveApiKey}
      />
    </div>
  );
}
