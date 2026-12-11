import fs from 'node:fs';
import path from 'node:path';
import { LIMITS, SESSIONS_DIR } from './config.js';
import { getYoutubeSongAsset } from './media.js';
import { processVideoWithSong } from './processor.js';

function sanitizeBaseName(filename) {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  return base.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'video';
}

export class BatchQueue {
  constructor(concurrency = LIMITS.MAX_CONCURRENT_JOBS) {
    this.concurrency = concurrency;
    this.activeCount = 0;
    this.pending = [];
    this.batches = new Map(); // batchId -> batch state
  }

  createBatch(sessionId, items) {
    const batchId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const batch = {
      batchId,
      sessionId,
      createdAt: Date.now(),
      items: items.map((item) => ({
        videoId: item.videoId,
        originalName: item.originalName,
        outputFilename: `${sanitizeBaseName(item.originalName)}-sad-song.mp4`,
        status: 'queued',
        progress: 0,
        error: null,
        outputPath: null,
        outputInfo: null,
        config: item.config,
      })),
    };

    this.batches.set(batchId, batch);

    for (let i = 0; i < batch.items.length; i++) {
      const item = batch.items[i];
      const inputItem = items[i];
      this.pending.push({
        batch,
        item,
        sourceVideo: inputItem._sourceVideo,
        uploadedSong: inputItem._uploadedSong,
      });
    }

    this._pump();
    return this.getBatchSnapshot(batchId);
  }

  getBatchSnapshot(batchId) {
    const batch = this.batches.get(batchId);
    if (!batch) return null;
    const total = batch.items.length;
    const doneCount = batch.items.filter((i) => i.status === 'done').length;
    const failedCount = batch.items.filter((i) => i.status === 'failed').length;
    const processingCount = batch.items.filter((i) => i.status === 'processing').length;
    const queuedCount = batch.items.filter((i) => i.status === 'queued').length;
    const allFinished = total > 0 && doneCount + failedCount === total;

    return {
      batchId: batch.batchId,
      sessionId: batch.sessionId,
      createdAt: batch.createdAt,
      total,
      doneCount,
      failedCount,
      processingCount,
      queuedCount,
      allFinished,
      items: batch.items.map((item) => ({
        videoId: item.videoId,
        originalName: item.originalName,
        outputFilename: item.outputFilename,
        status: item.status,
        progress: item.progress,
        error: item.error,
        outputInfo: item.outputInfo,
      })),
    };
  }

  getOutputItem(batchId, videoId) {
    const batch = this.batches.get(batchId);
    if (!batch) return null;
    return batch.items.find((i) => i.videoId === videoId) || null;
  }

  _pump() {
    while (this.activeCount < this.concurrency && this.pending.length > 0) {
      const job = this.pending.shift();
      this.activeCount++;
      this._runJob(job).finally(() => {
        this.activeCount--;
        this._pump();
      });
    }
  }

  async _runJob({ batch, item, sourceVideo, uploadedSong }) {
    try {
      item.status = 'processing';
      item.progress = 2;

      const cfg = item.config;
      let songPath;
      let songDuration;

      if (cfg.songSource === 'youtube') {
        const ytAsset = await getYoutubeSongAsset(cfg.youtubeVideoId);
        songPath = ytAsset.audioPath;
        songDuration = ytAsset.duration;
      } else if (cfg.songSource === 'upload' && uploadedSong) {
        songPath = uploadedSong.path;
        songDuration = uploadedSong.duration;
      } else {
        throw new Error('No valid song selected for this video.');
      }

      if (!fs.existsSync(songPath)) {
        throw new Error('Selected song audio file is missing on server.');
      }

      item.progress = 10;

      const outDir = path.join(SESSIONS_DIR, batch.sessionId, 'outputs', batch.batchId);
      fs.mkdirSync(outDir, { recursive: true });
      const outPath = path.join(outDir, `${item.videoId}.mp4`);

      const outputInfo = await processVideoWithSong({
        videoPath: sourceVideo.path,
        songPath,
        outputPath: outPath,
        videoDuration: sourceVideo.duration,
        hasOriginalAudio: sourceVideo.hasAudio,
        songDuration,
        muteOriginal: cfg.muteOriginal,
        originalVolume: cfg.originalVolume,
        songStart: cfg.songStart,
        songVolume: cfg.songVolume,
        fadeIn: cfg.fadeIn,
        fadeOut: cfg.fadeOut,
        loopSong: cfg.loopSong,
        onProgress: (pct) => {
          // Map FFmpeg 0..100 into 10..99 so song download phase has room
          item.progress = Math.max(item.progress, Math.min(99, 10 + Math.round(pct * 0.89)));
        },
      });

      item.outputPath = outPath;
      item.outputInfo = outputInfo;
      item.progress = 100;
      item.status = 'done';
    } catch (err) {
      item.status = 'failed';
      item.error = err instanceof Error ? err.message : String(err);
    }
  }
}
