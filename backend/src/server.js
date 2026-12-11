import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import archiver from 'archiver';
import {
  FFMPEG_PATH,
  FFPROBE_PATH,
  FRONTEND_ORIGIN,
  LIMITS,
  PORT,
  SESSIONS_DIR,
  YTDLP_PATH,
} from './config.js';
import {
  computeWaveformPeaks,
  extractThumbnail,
  getYoutubeSongAsset,
  probeMedia,
  validateYoutubeVideoId,
} from './media.js';
import { BatchQueue } from './queue.js';

const app = express();
app.use(
  cors({
    origin: FRONTEND_ORIGIN === '*' ? true : FRONTEND_ORIGIN,
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  })
);
app.use(express.json({ limit: '5mb' }));

// In-memory session registry: sessionId -> { videos: Map, songs: Map }
const sessions = new Map();
const batchQueue = new BatchQueue(LIMITS.MAX_CONCURRENT_JOBS);

function getSession(sessionId) {
  const safeId = String(sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  if (!sessions.has(safeId)) {
    const dir = path.join(SESSIONS_DIR, safeId);
    fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'songs'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'thumbs'), { recursive: true });
    sessions.set(safeId, {
      id: safeId,
      dir,
      videos: new Map(),
      songs: new Map(),
    });
  }
  return sessions.get(safeId);
}

// Multer storage for video uploads
const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const session = getSession(req.params.sessionId);
      if (!session) return cb(new Error('Invalid sessionId'), '');
      cb(null, path.join(session.dir, 'uploads'));
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.mp4';
      cb(null, `vid_${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: {
    fileSize: LIMITS.MAX_VIDEO_SIZE_BYTES + 1024 * 1024, // allow Multer to receive slightly over 100MB so we can return a clean per-card rejection or reject gracefully
    files: LIMITS.MAX_BATCH_VIDEOS,
  },
});

// Multer storage for user's own song uploads
const audioUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const session = getSession(req.params.sessionId);
      if (!session) return cb(new Error('Invalid sessionId'), '');
      cb(null, path.join(session.dir, 'songs'));
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.mp3';
      cb(null, `song_${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: {
    fileSize: LIMITS.MAX_AUDIO_SIZE_BYTES,
    files: 1,
  },
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    ffmpeg: FFMPEG_PATH,
    ffprobe: FFPROBE_PATH,
    ytdlp: YTDLP_PATH,
    limits: {
      maxVideoDurationSec: LIMITS.MAX_VIDEO_DURATION_SEC,
      maxVideoSizeBytes: LIMITS.MAX_VIDEO_SIZE_BYTES,
      maxBatchVideos: LIMITS.MAX_BATCH_VIDEOS,
      maxConcurrentJobs: LIMITS.MAX_CONCURRENT_JOBS,
    },
  });
});

// Upload a single video (or multiple) and validate strictly
app.post('/api/sessions/:sessionId/videos', (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) {
    return res.status(400).json({ error: 'Invalid session ID' });
  }

  videoUpload.array('videos', LIMITS.MAX_BATCH_VIDEOS)(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    const results = [];

    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const videoId = `v_${crypto.randomUUID().slice(0, 12)}`;

      // Check batch limit
      if (session.videos.size >= LIMITS.MAX_BATCH_VIDEOS) {
        fs.rmSync(file.path, { force: true });
        results.push({
          id: videoId,
          originalName: file.originalname,
          size: file.size,
          rejected: true,
          reason: `Batch limit reached (max ${LIMITS.MAX_BATCH_VIDEOS} videos).`,
        });
        continue;
      }

      // Check extension
      if (!LIMITS.ALLOWED_VIDEO_EXTS.has(ext)) {
        fs.rmSync(file.path, { force: true });
        results.push({
          id: videoId,
          originalName: file.originalname,
          size: file.size,
          rejected: true,
          reason: 'Unsupported format. Only MP4 and MOV videos are accepted.',
        });
        continue;
      }

      // Check file size
      if (file.size > LIMITS.MAX_VIDEO_SIZE_BYTES) {
        fs.rmSync(file.path, { force: true });
        results.push({
          id: videoId,
          originalName: file.originalname,
          size: file.size,
          rejected: true,
          reason: `File size ${(file.size / (1024 * 1024)).toFixed(1)} MB exceeds the 100 MB limit.`,
        });
        continue;
      }

      try {
        const info = await probeMedia(file.path);
        if (!info.hasVideo || info.duration <= 0) {
          fs.rmSync(file.path, { force: true });
          results.push({
            id: videoId,
            originalName: file.originalname,
            size: file.size,
            rejected: true,
            reason: 'Could not read video stream from file.',
          });
          continue;
        }

        if (info.duration > LIMITS.MAX_VIDEO_DURATION_SEC) {
          fs.rmSync(file.path, { force: true });
          results.push({
            id: videoId,
            originalName: file.originalname,
            size: file.size,
            duration: info.duration,
            width: info.width,
            height: info.height,
            fps: info.fps,
            rejected: true,
            reason: `Video is ${info.duration.toFixed(1)}s long (max 30s allowed).`,
          });
          continue;
        }

        const thumbPath = path.join(session.dir, 'thumbs', `${videoId}.jpg`);
        try {
          await extractThumbnail(file.path, thumbPath, info.duration);
        } catch {
          // Thumbnail failure is non-fatal
        }

        const record = {
          id: videoId,
          originalName: file.originalname,
          path: file.path,
          thumbPath: fs.existsSync(thumbPath) ? thumbPath : null,
          size: file.size,
          duration: info.duration,
          width: info.width,
          height: info.height,
          fps: info.fps,
          hasAudio: info.hasAudio,
        };
        session.videos.set(videoId, record);

        results.push({
          id: videoId,
          originalName: record.originalName,
          size: record.size,
          duration: record.duration,
          width: record.width,
          height: record.height,
          fps: record.fps,
          hasAudio: record.hasAudio,
          rejected: false,
          thumbnailUrl: record.thumbPath ? `/api/sessions/${session.id}/videos/${videoId}/thumb` : null,
          streamUrl: `/api/sessions/${session.id}/videos/${videoId}/stream`,
        });
      } catch (probeErr) {
        fs.rmSync(file.path, { force: true });
        results.push({
          id: videoId,
          originalName: file.originalname,
          size: file.size,
          rejected: true,
          reason: `Failed to inspect video: ${probeErr.message}`,
        });
      }
    }

    res.json({ videos: results });
  });
});

app.get('/api/sessions/:sessionId/videos/:videoId/thumb', (req, res) => {
  const session = getSession(req.params.sessionId);
  const video = session?.videos.get(req.params.videoId);
  if (!video || !video.thumbPath || !fs.existsSync(video.thumbPath)) {
    return res.status(404).end();
  }
  res.sendFile(video.thumbPath);
});

app.get('/api/sessions/:sessionId/videos/:videoId/stream', (req, res) => {
  const session = getSession(req.params.sessionId);
  const video = session?.videos.get(req.params.videoId);
  if (!video || !fs.existsSync(video.path)) {
    return res.status(404).json({ error: 'Video not found' });
  }
  res.sendFile(video.path);
});

app.delete('/api/sessions/:sessionId/videos/:videoId', (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  const video = session.videos.get(req.params.videoId);
  if (video) {
    fs.rmSync(video.path, { force: true });
    if (video.thumbPath) fs.rmSync(video.thumbPath, { force: true });
    session.videos.delete(req.params.videoId);
  }
  res.json({ ok: true });
});

// Fetch YouTube song audio via yt-dlp + compute waveform peaks
app.post('/api/songs/youtube', async (req, res) => {
  const { videoId } = req.body || {};
  if (!validateYoutubeVideoId(videoId)) {
    return res.status(400).json({ error: 'Invalid YouTube video ID.' });
  }

  try {
    const asset = await getYoutubeSongAsset(videoId);
    res.json({
      source: 'youtube',
      videoId,
      duration: asset.duration,
      peaks: asset.peaks,
      audioUrl: `/api/songs/youtube/${videoId}/audio`,
    });
  } catch (err) {
    res.status(500).json({
      error: `Could not fetch audio from YouTube: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

app.get('/api/songs/youtube/:videoId/audio', async (req, res) => {
  const { videoId } = req.params;
  if (!validateYoutubeVideoId(videoId)) {
    return res.status(400).json({ error: 'Invalid YouTube video ID' });
  }
  try {
    const asset = await getYoutubeSongAsset(videoId);
    res.sendFile(asset.audioPath);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Audio not found' });
  }
});

// Upload user's own song (MP3 / M4A / WAV)
app.post('/api/sessions/:sessionId/songs/upload', (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) return res.status(400).json({ error: 'Invalid session ID' });

  audioUpload.single('audio')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No audio file uploaded' });
    }

    const ext = path.extname(file.originalname).toLowerCase();
    if (!LIMITS.ALLOWED_AUDIO_EXTS.has(ext)) {
      fs.rmSync(file.path, { force: true });
      return res.status(400).json({ error: 'Only MP3, M4A, and WAV audio files are accepted.' });
    }

    try {
      const waveform = await computeWaveformPeaks(file.path);
      if (!waveform.duration || waveform.duration <= 0) {
        fs.rmSync(file.path, { force: true });
        return res.status(400).json({ error: 'Audio file appears empty or corrupted.' });
      }
      const songId = `s_${crypto.randomUUID().slice(0, 12)}`;
      session.songs.set(songId, {
        id: songId,
        originalName: file.originalname,
        path: file.path,
        duration: waveform.duration,
        peaks: waveform.peaks,
      });

      res.json({
        source: 'upload',
        songId,
        title: path.basename(file.originalname, ext),
        duration: waveform.duration,
        peaks: waveform.peaks,
        audioUrl: `/api/sessions/${session.id}/songs/${songId}/audio`,
      });
    } catch (waveErr) {
      fs.rmSync(file.path, { force: true });
      res.status(400).json({ error: `Failed to decode audio: ${waveErr.message}` });
    }
  });
});

app.get('/api/sessions/:sessionId/songs/:songId/audio', (req, res) => {
  const session = getSession(req.params.sessionId);
  const song = session?.songs.get(req.params.songId);
  if (!song || !fs.existsSync(song.path)) {
    return res.status(404).json({ error: 'Song not found' });
  }
  res.sendFile(song.path);
});

// Start a processing batch
app.post('/api/sessions/:sessionId/process', (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) return res.status(400).json({ error: 'Invalid session ID' });

  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No videos provided for processing.' });
  }
  if (items.length > LIMITS.MAX_BATCH_VIDEOS) {
    return res.status(400).json({ error: `Max ${LIMITS.MAX_BATCH_VIDEOS} videos per batch.` });
  }

  const prepared = [];
  for (const entry of items) {
    const sourceVideo = session.videos.get(entry.videoId);
    if (!sourceVideo) {
      return res.status(404).json({ error: `Video ${entry.videoId} not found in session.` });
    }

    let uploadedSong = null;
    if (entry.songSource === 'youtube') {
      if (!validateYoutubeVideoId(entry.youtubeVideoId)) {
        return res.status(400).json({ error: `Invalid YouTube song selected for ${sourceVideo.originalName}.` });
      }
    } else if (entry.songSource === 'upload') {
      uploadedSong = session.songs.get(entry.uploadedSongId);
      if (!uploadedSong) {
        return res.status(400).json({ error: `Uploaded song missing for ${sourceVideo.originalName}.` });
      }
    } else {
      return res.status(400).json({ error: `Please select a song for ${sourceVideo.originalName}.` });
    }

    prepared.push({
      videoId: sourceVideo.id,
      originalName: sourceVideo.originalName,
      _sourceVideo: sourceVideo,
      _uploadedSong: uploadedSong,
      config: {
        songSource: entry.songSource,
        youtubeVideoId: entry.youtubeVideoId || null,
        uploadedSongId: entry.uploadedSongId || null,
        muteOriginal: entry.muteOriginal !== false,
        originalVolume: Math.max(0, Math.min(20, Number(entry.originalVolume ?? 0))),
        songStart: Math.max(0, Number(entry.songStart ?? 0)),
        songVolume: Math.max(0, Math.min(100, Number(entry.songVolume ?? 100))),
        fadeIn: Boolean(entry.fadeIn),
        fadeOut: Boolean(entry.fadeOut),
        loopSong: entry.loopSong !== false,
      },
    });
  }

  const snapshot = batchQueue.createBatch(session.id, prepared);
  res.json(snapshot);
});

app.get('/api/batches/:batchId', (req, res) => {
  const snapshot = batchQueue.getBatchSnapshot(req.params.batchId);
  if (!snapshot) return res.status(404).json({ error: 'Batch not found' });
  res.json(snapshot);
});

// Stream or download finished video
app.get('/api/batches/:batchId/videos/:videoId/download', (req, res) => {
  const item = batchQueue.getOutputItem(req.params.batchId, req.params.videoId);
  if (!item || item.status !== 'done' || !item.outputPath || !fs.existsSync(item.outputPath)) {
    return res.status(404).json({ error: 'Processed video not found' });
  }
  if (req.query.preview === '1') {
    return res.sendFile(item.outputPath);
  }
  res.download(item.outputPath, item.outputFilename);
});

// Download all finished videos in a single ZIP
app.get('/api/batches/:batchId/download-all', (req, res) => {
  const snapshot = batchQueue.getBatchSnapshot(req.params.batchId);
  if (!snapshot) return res.status(404).json({ error: 'Batch not found' });

  const doneItems = snapshot.items
    .map((meta) => batchQueue.getOutputItem(req.params.batchId, meta.videoId))
    .filter((item) => item && item.status === 'done' && item.outputPath && fs.existsSync(item.outputPath));

  if (doneItems.length === 0) {
    return res.status(400).json({ error: 'No finished videos available to zip.' });
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="sadsong-studio-reels.zip"`);

  const archive = archiver('zip', { zlib: { level: 1 } }); // MP4 is already compressed; store fast
  archive.on('error', (err) => {
    if (!res.headersSent) res.status(500).json({ error: err.message });
    else res.end();
  });
  archive.pipe(res);

  // Deduplicate filenames inside the ZIP if multiple inputs shared a name
  const usedNames = new Map();
  for (const item of doneItems) {
    let name = item.outputFilename;
    const count = usedNames.get(name) || 0;
    usedNames.set(name, count + 1);
    if (count > 0) {
      const ext = path.extname(name);
      const base = path.basename(name, ext);
      name = `${base}-${count + 1}${ext}`;
    }
    archive.file(item.outputPath, { name });
  }

  archive.finalize();
});

// Clear session files
app.delete('/api/sessions/:sessionId', (req, res) => {
  const safeId = String(req.params.sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const session = sessions.get(safeId);
  if (session) {
    fs.rmSync(session.dir, { recursive: true, force: true });
    sessions.delete(safeId);
  } else {
    const dir = path.join(SESSIONS_DIR, safeId);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`SadSong Studio backend listening on http://localhost:${PORT}`);
  console.log(`FFmpeg: ${FFMPEG_PATH}`);
  console.log(`FFprobe: ${FFPROBE_PATH}`);
});
