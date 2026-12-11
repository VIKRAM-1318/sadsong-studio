export type StudioStep = 'upload' | 'song' | 'edit' | 'download';

export type LanguageTab = 'Telugu' | 'Tamil' | 'Hindi' | 'All';

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSec: number;
}

export interface SongAsset {
  key: string; // "yt:<videoId>" or "up:<songId>"
  source: 'youtube' | 'upload';
  youtubeVideoId?: string;
  uploadedSongId?: string;
  title: string;
  channelOrSubtitle: string;
  thumbnailUrl?: string;
  duration: number;
  peaks: number[];
  audioUrl: string; // absolute or relative to API_BASE
}

export interface VideoEditConfig {
  song: SongAsset | null;
  songStart: number; // seconds
  songVolume: number; // 0..100
  fadeIn: boolean;
  fadeOut: boolean;
  loopSong: boolean;
  muteOriginal: boolean; // true by default
  originalVolume: number; // 0..20
}

export interface UploadedVideoItem {
  id: string;
  originalName: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  fps: number | null;
  hasAudio: boolean;
  rejected: boolean;
  reason?: string;
  thumbnailUrl: string | null;
  streamUrl?: string;
  edit: VideoEditConfig;
}

export interface BatchItemStatus {
  videoId: string;
  originalName: string;
  outputFilename: string;
  status: 'queued' | 'processing' | 'done' | 'failed';
  progress: number;
  error: string | null;
  outputInfo: {
    duration: number;
    width: number;
    height: number;
    fps: number | null;
    size: number;
    hasAudio: boolean;
  } | null;
}

export interface BatchSnapshot {
  batchId: string;
  sessionId: string;
  createdAt: number;
  total: number;
  doneCount: number;
  failedCount: number;
  processingCount: number;
  queuedCount: number;
  allFinished: boolean;
  items: BatchItemStatus[];
}
