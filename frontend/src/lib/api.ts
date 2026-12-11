import type { BatchSnapshot, SongAsset } from '@/types/studio';

export const API_BASE =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) || 'http://localhost:4000';

export function resolveApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }
  return `${API_BASE}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

export function formatTime(seconds: number, showTenths = false): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (showTenths) {
    const whole = Math.floor(secs);
    const tenths = Math.floor((secs - whole) * 10);
    return `${mins}:${String(whole).padStart(2, '0')}.${tenths}`;
  }
  return `${mins}:${String(Math.floor(secs)).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface BackendUploadedVideo {
  id: string;
  originalName: string;
  size: number;
  duration?: number;
  width?: number;
  height?: number;
  fps?: number | null;
  hasAudio?: boolean;
  rejected: boolean;
  reason?: string;
  thumbnailUrl?: string | null;
  streamUrl?: string;
}

export async function uploadVideosToSession(
  sessionId: string,
  files: File[]
): Promise<BackendUploadedVideo[]> {
  const form = new FormData();
  for (const f of files) {
    form.append('videos', f);
  }
  const res = await fetch(`${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}/videos`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to upload videos');
  }
  return data.videos || [];
}

export async function deleteVideoFromSession(sessionId: string, videoId: string): Promise<void> {
  await fetch(
    `${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}/videos/${encodeURIComponent(videoId)}`,
    { method: 'DELETE' }
  );
}

export async function prepareYoutubeSong(
  videoId: string,
  meta: { title: string; channelTitle: string; thumbnailUrl: string }
): Promise<SongAsset> {
  const res = await fetch(`${API_BASE}/api/songs/youtube`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to fetch audio from YouTube');
  }
  return {
    key: `yt:${videoId}`,
    source: 'youtube',
    youtubeVideoId: videoId,
    title: meta.title,
    channelOrSubtitle: meta.channelTitle,
    thumbnailUrl: meta.thumbnailUrl,
    duration: data.duration,
    peaks: data.peaks,
    audioUrl: resolveApiUrl(data.audioUrl),
  };
}

export async function uploadOwnSong(sessionId: string, file: File): Promise<SongAsset> {
  const form = new FormData();
  form.append('audio', file);
  const res = await fetch(`${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}/songs/upload`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to upload audio file');
  }
  return {
    key: `up:${data.songId}`,
    source: 'upload',
    uploadedSongId: data.songId,
    title: data.title,
    channelOrSubtitle: 'Uploaded audio',
    duration: data.duration,
    peaks: data.peaks,
    audioUrl: resolveApiUrl(data.audioUrl),
  };
}

export interface ProcessItemPayload {
  videoId: string;
  songSource: 'youtube' | 'upload';
  youtubeVideoId?: string;
  uploadedSongId?: string;
  muteOriginal: boolean;
  originalVolume: number;
  songStart: number;
  songVolume: number;
  fadeIn: boolean;
  fadeOut: boolean;
  loopSong: boolean;
}

export async function startBatchProcessing(
  sessionId: string,
  items: ProcessItemPayload[]
): Promise<BatchSnapshot> {
  const res = await fetch(`${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to start processing');
  }
  return data;
}

export async function fetchBatchStatus(batchId: string): Promise<BatchSnapshot> {
  const res = await fetch(`${API_BASE}/api/batches/${encodeURIComponent(batchId)}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to fetch batch status');
  }
  return data;
}

export function getDownloadVideoUrl(batchId: string, videoId: string, preview = false): string {
  return `${API_BASE}/api/batches/${encodeURIComponent(batchId)}/videos/${encodeURIComponent(videoId)}/download${
    preview ? '?preview=1' : ''
  }`;
}

export function getDownloadAllZipUrl(batchId: string): string {
  return `${API_BASE}/api/batches/${encodeURIComponent(batchId)}/download-all`;
}

export async function clearBackendSession(sessionId: string): Promise<void> {
  await fetch(`${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}
