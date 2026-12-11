import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, '..');
export const STORAGE_ROOT = path.join(BACKEND_ROOT, 'storage');
export const SESSIONS_DIR = path.join(STORAGE_ROOT, 'sessions');
export const SONG_CACHE_DIR = path.join(STORAGE_ROOT, 'song-cache');

fs.mkdirSync(SESSIONS_DIR, { recursive: true });
fs.mkdirSync(SONG_CACHE_DIR, { recursive: true });

function canExecute(bin) {
  try {
    execFileSync(bin, ['-version'], { stdio: 'ignore', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

function resolveBinary(envKey, systemName, staticPath) {
  if (process.env[envKey] && fs.existsSync(process.env[envKey])) {
    return process.env[envKey];
  }
  if (canExecute(systemName)) {
    return systemName;
  }
  if (staticPath && fs.existsSync(staticPath)) {
    return staticPath;
  }
  return systemName;
}

export const FFMPEG_PATH = resolveBinary('FFMPEG_PATH', 'ffmpeg', ffmpegStatic);
export const FFPROBE_PATH = resolveBinary('FFPROBE_PATH', 'ffprobe', ffprobeStatic?.path);
export const YTDLP_PATH = process.env.YTDLP_PATH || 'yt-dlp';

// If yt-dlp needs ffmpeg for audio extraction, give it a directory containing ffmpeg
export const FFMPEG_DIR = path.isAbsolute(FFMPEG_PATH) ? path.dirname(FFMPEG_PATH) : null;

export const LIMITS = {
  MAX_VIDEO_DURATION_SEC: 30,
  MAX_VIDEO_SIZE_BYTES: 100 * 1024 * 1024, // 100 MB
  MAX_BATCH_VIDEOS: 60,
  MAX_CONCURRENT_JOBS: 3,
  MAX_AUDIO_SIZE_BYTES: 50 * 1024 * 1024, // 50 MB
  ALLOWED_VIDEO_EXTS: new Set(['.mp4', '.mov']),
  ALLOWED_AUDIO_EXTS: new Set(['.mp3', '.m4a', '.wav']),
};

export const PORT = Number(process.env.PORT || 4000);
export const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || '*';

// Optional YouTube cookies for datacenter hosts (e.g. Railway) where YouTube requires auth
export const YOUTUBE_COOKIES_PATH = (() => {
  const targetPath = path.join(STORAGE_ROOT, 'yt-cookies.txt');
  const raw = process.env.YOUTUBE_COOKIES || '';
  const b64 = process.env.YOUTUBE_COOKIES_B64 || '';
  if (b64.trim()) {
    fs.writeFileSync(targetPath, Buffer.from(b64.trim(), 'base64').toString('utf8'));
    return targetPath;
  }
  if (raw.trim()) {
    fs.writeFileSync(targetPath, raw);
    return targetPath;
  }
  if (process.env.YOUTUBE_COOKIES_PATH && fs.existsSync(process.env.YOUTUBE_COOKIES_PATH)) {
    return process.env.YOUTUBE_COOKIES_PATH;
  }
  return null;
})();
