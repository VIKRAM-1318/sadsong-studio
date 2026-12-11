import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { FFMPEG_DIR, FFMPEG_PATH, FFPROBE_PATH, SONG_CACHE_DIR, YOUTUBE_COOKIES_PATH, YTDLP_PATH } from './config.js';

function runProcess(cmd, args, { collectStdoutBuffer = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    const stdoutChunks = [];
    let stdoutText = '';
    let stderrText = '';

    child.stdout.on('data', (chunk) => {
      if (collectStdoutBuffer) {
        stdoutChunks.push(chunk);
      } else {
        stdoutText += chunk.toString('utf8');
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrText += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to start ${path.basename(cmd)}: ${err.message}`));
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`${path.basename(cmd)} exited with code ${code}: ${stderrText.slice(-1500)}`));
        return;
      }
      resolve({
        stdout: collectStdoutBuffer ? Buffer.concat(stdoutChunks) : stdoutText,
        stderr: stderrText,
      });
    });
  });
}

function parseFps(rateStr) {
  if (!rateStr || typeof rateStr !== 'string') return null;
  const parts = rateStr.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (den > 0 && Number.isFinite(num)) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const val = Number(rateStr);
  return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : null;
}

function getStreamRotation(videoStream) {
  const tagRot = Number(videoStream?.tags?.rotate);
  if (Number.isFinite(tagRot) && tagRot !== 0) return tagRot;
  const sideData = videoStream?.side_data_list || [];
  for (const item of sideData) {
    if (typeof item.rotation === 'number' && item.rotation !== 0) {
      return item.rotation;
    }
  }
  return 0;
}

export async function probeMedia(filePath) {
  const { stdout } = await runProcess(FFPROBE_PATH, [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);

  const data = JSON.parse(stdout);
  const streams = Array.isArray(data.streams) ? data.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const formatDuration = Number(data.format?.duration);
  const streamDuration = Number(videoStream?.duration || audioStream?.duration);
  const duration = Number.isFinite(formatDuration) && formatDuration > 0
    ? formatDuration
    : Number.isFinite(streamDuration)
      ? streamDuration
      : 0;

  let width = Number(videoStream?.width) || 0;
  let height = Number(videoStream?.height) || 0;
  const rotation = Math.abs(getStreamRotation(videoStream)) % 180;
  if (rotation === 90 && width && height) {
    [width, height] = [height, width];
  }

  return {
    duration,
    width,
    height,
    fps: parseFps(videoStream?.avg_frame_rate) || parseFps(videoStream?.r_frame_rate),
    hasVideo: Boolean(videoStream),
    hasAudio: Boolean(audioStream),
    videoCodec: videoStream?.codec_name || null,
    audioCodec: audioStream?.codec_name || null,
    size: Number(data.format?.size) || fs.statSync(filePath).size,
  };
}

export async function extractThumbnail(videoPath, outPath, duration = 0) {
  const seekSec = duration > 0.4 ? Math.min(1.5, duration * 0.25) : 0;
  await runProcess(FFMPEG_PATH, [
    '-y',
    '-ss',
    seekSec.toFixed(2),
    '-i',
    videoPath,
    '-vframes',
    '1',
    '-vf',
    'scale=360:-2',
    '-q:v',
    '4',
    outPath,
  ]);
}

export async function computeWaveformPeaks(audioPath, barCount = 220) {
  const info = await probeMedia(audioPath);
  const duration = info.duration || 0;

  const { stdout: pcmBuf } = await runProcess(
    FFMPEG_PATH,
    ['-v', 'error', '-i', audioPath, '-ac', '1', '-ar', '4000', '-f', 's16le', 'pipe:1'],
    { collectStdoutBuffer: true }
  );

  const sampleCount = Math.floor(pcmBuf.length / 2);
  if (sampleCount === 0) {
    return {
      duration,
      peaks: Array.from({ length: barCount }, () => 0.15),
    };
  }

  const samplesPerBar = Math.max(1, Math.floor(sampleCount / barCount));
  const rawPeaks = new Array(barCount).fill(0);
  let maxPeak = 0.0001;

  for (let b = 0; b < barCount; b++) {
    const start = b * samplesPerBar;
    const end = b === barCount - 1 ? sampleCount : Math.min(sampleCount, start + samplesPerBar);
    let sumSq = 0;
    let peak = 0;
    const count = Math.max(1, end - start);
    // Stride large buckets for speed while capturing envelope accurately
    const stride = Math.max(1, Math.floor(count / 64));
    let sampled = 0;
    for (let i = start; i < end; i += stride) {
      const val = Math.abs(pcmBuf.readInt16LE(i * 2)) / 32768;
      sumSq += val * val;
      if (val > peak) peak = val;
      sampled++;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, sampled));
    const blended = peak * 0.55 + rms * 0.45;
    rawPeaks[b] = blended;
    if (blended > maxPeak) maxPeak = blended;
  }

  const peaks = rawPeaks.map((v) => {
    const norm = v / maxPeak;
    return Math.round(Math.max(0.08, Math.min(1, norm)) * 1000) / 1000;
  });

  return { duration, peaks };
}

const pendingYoutubeFetches = new Map();

export function validateYoutubeVideoId(videoId) {
  return typeof videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(videoId);
}

export async function getYoutubeSongAsset(videoId) {
  if (!validateYoutubeVideoId(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }

  const cachedAudio = path.join(SONG_CACHE_DIR, `${videoId}.m4a`);
  const cachedMeta = path.join(SONG_CACHE_DIR, `${videoId}.json`);

  if (fs.existsSync(cachedAudio) && fs.existsSync(cachedMeta)) {
    const meta = JSON.parse(fs.readFileSync(cachedMeta, 'utf8'));
    return { audioPath: cachedAudio, ...meta };
  }

  if (pendingYoutubeFetches.has(videoId)) {
    return pendingYoutubeFetches.get(videoId);
  }

  const promise = (async () => {
    try {
      const outputTemplate = path.join(SONG_CACHE_DIR, `${videoId}.%(ext)s`);
      const args = [
        '--no-playlist',
        '--js-runtimes',
        'deno',
        '--js-runtimes',
        'node',
        '--remote-components',
        'ejs:github',
        '-f',
        'bestaudio[ext=m4a]/bestaudio/best',
        '-x',
        '--audio-format',
        'm4a',
        '--audio-quality',
        '0',
        '-o',
        outputTemplate,
      ];
      if (FFMPEG_DIR) {
        args.push('--ffmpeg-location', FFMPEG_DIR);
      }
      if (YOUTUBE_COOKIES_PATH) {
        args.push('--cookies', YOUTUBE_COOKIES_PATH);
      }
      args.push(`https://www.youtube.com/watch?v=${videoId}`);

      try {
        await runProcess(YTDLP_PATH, args);
      } catch (ytErr) {
        const msg = ytErr instanceof Error ? ytErr.message : String(ytErr);
        console.error(`[yt-dlp error for ${videoId}]`, msg);
        if (/Sign in to confirm you.?re not a bot/i.test(msg)) {
          throw new Error(
            'YouTube blocked this server IP without cookies. Add YOUTUBE_COOKIES_B64 (your exported YouTube cookies.txt in base64) in Railway Variables, or upload an MP3/M4A/WAV file instead.'
          );
        }
        throw ytErr;
      }

      if (!fs.existsSync(cachedAudio)) {
        // Fallback: check if yt-dlp produced another extension
        const files = fs.readdirSync(SONG_CACHE_DIR).filter((f) => f.startsWith(`${videoId}.`) && !f.endsWith('.json'));
        if (files.length === 0) {
          throw new Error('yt-dlp finished without producing an audio file');
        }
        const downloaded = path.join(SONG_CACHE_DIR, files[0]);
        await runProcess(FFMPEG_PATH, ['-y', '-i', downloaded, '-c:a', 'aac', '-b:a', '192k', cachedAudio]);
        if (downloaded !== cachedAudio) {
          fs.rmSync(downloaded, { force: true });
        }
      }

      const waveform = await computeWaveformPeaks(cachedAudio);
      const meta = {
        videoId,
        duration: waveform.duration,
        peaks: waveform.peaks,
      };
      fs.writeFileSync(cachedMeta, JSON.stringify(meta));
      return { audioPath: cachedAudio, ...meta };
    } finally {
      pendingYoutubeFetches.delete(videoId);
    }
  })();

  pendingYoutubeFetches.set(videoId, promise);
  return promise;
}
