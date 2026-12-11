import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { FFMPEG_PATH } from './config.js';
import { probeMedia } from './media.js';

/**
 * Process a single video with FFmpeg:
 * - Preserves original resolution, frame rate, and aspect ratio (no scaling/cropping/padding).
 * - Strips original audio completely when muteOriginal is true (or mixes at 0-20% when false).
 * - Normalizes song loudness (-14 LUFS), applies song start offset, loop (if shorter), 1s fade-in/out, and volume.
 * - Encodes H.264 CRF 18, AAC 192 kbps, +faststart.
 */
export async function processVideoWithSong({
  videoPath,
  songPath,
  outputPath,
  videoDuration,
  hasOriginalAudio,
  songDuration,
  muteOriginal = true,
  originalVolume = 10,
  songStart = 0,
  songVolume = 100,
  fadeIn = false,
  fadeOut = false,
  loopSong = true,
  onProgress,
}) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const safeVideoDuration = Math.min(30, Math.max(0.1, Number(videoDuration) || 0.1));
  const safeSongDuration = Math.max(0.1, Number(songDuration) || 0.1);
  const clampedStart = Math.max(0, Math.min(Number(songStart) || 0, Math.max(0, safeSongDuration - 0.2)));
  const remainingSong = Math.max(0.1, safeSongDuration - clampedStart);

  const songVolLinear = Math.max(0, Math.min(1, (Number(songVolume) ?? 100) / 100));
  const origVolLinear = Math.max(0, Math.min(0.2, (Number(originalVolume) ?? 0) / 100));
  const mixOriginal = !muteOriginal && hasOriginalAudio && origVolLinear > 0;

  const args = ['-y', '-i', videoPath];

  const needsLoop = Boolean(loopSong) && remainingSong < safeVideoDuration;
  if (needsLoop) {
    // Seek to clampedStart, then loop the song via aloop in filter_complex
    args.push('-ss', clampedStart.toFixed(3), '-i', songPath);
  } else {
    args.push('-ss', clampedStart.toFixed(3), '-t', safeVideoDuration.toFixed(3), '-i', songPath);
  }

  const songSteps = [
    'aresample=48000',
    'aformat=sample_fmts=fltp:channel_layouts=stereo',
    'asetpts=PTS-STARTPTS',
  ];

  if (needsLoop) {
    const loopSizeSamples = Math.max(48000, Math.ceil((remainingSong + 0.5) * 48000));
    songSteps.push(`aloop=loop=-1:size=${loopSizeSamples}`);
    songSteps.push(`atrim=duration=${safeVideoDuration.toFixed(3)}`);
    songSteps.push('asetpts=PTS-STARTPTS');
  } else if (remainingSong < safeVideoDuration) {
    // Pad trailing silence so output keeps full video duration
    songSteps.push(`apad=whole_dur=${safeVideoDuration.toFixed(3)}`);
    songSteps.push(`atrim=duration=${safeVideoDuration.toFixed(3)}`);
  } else {
    songSteps.push(`atrim=duration=${safeVideoDuration.toFixed(3)}`);
  }

  // Loudness normalize song before applying user volume slider
  songSteps.push('loudnorm=I=-14:TP=-1.5:LRA=11');
  songSteps.push(`volume=${songVolLinear.toFixed(3)}`);

  if (fadeIn && safeVideoDuration > 0.25) {
    const fadeInDur = Math.min(1, safeVideoDuration / 2);
    songSteps.push(`afade=t=in:st=0:d=${fadeInDur.toFixed(3)}`);
  }

  if (fadeOut && safeVideoDuration > 0.5) {
    const fadeOutDur = Math.min(1, safeVideoDuration / 2);
    const fadeOutStart = Math.max(0, safeVideoDuration - fadeOutDur);
    songSteps.push(`afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDur.toFixed(3)}`);
  }

  let filterComplex = `[1:a]${songSteps.join(',')}[song]`;
  let audioMap = '[song]';

  if (mixOriginal) {
    filterComplex +=
      `;[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,` +
      `atrim=duration=${safeVideoDuration.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `volume=${origVolLinear.toFixed(3)}[orig]` +
      `;[orig][song]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0[aout]`;
    audioMap = '[aout]';
  }

  args.push(
    '-filter_complex',
    filterComplex,
    '-map',
    '0:v:0',
    '-map',
    audioMap,
    '-c:v',
    'libx264',
    '-crf',
    '18',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    '-t',
    safeVideoDuration.toFixed(3),
    '-progress',
    'pipe:1',
    '-nostats',
    outputPath
  );

  await new Promise((resolve, reject) => {
    const child = spawn(FFMPEG_PATH, args, { windowsHide: true });
    let stderrTail = '';
    let stdoutBuf = '';

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        if (line.startsWith('out_time_ms=')) {
          const us = Number(line.slice('out_time_ms='.length));
          if (Number.isFinite(us) && us >= 0) {
            const pct = Math.min(99, Math.max(1, Math.round((us / (safeVideoDuration * 1_000_000)) * 100)));
            onProgress?.(pct);
          }
        } else if (line === 'progress=end') {
          onProgress?.(100);
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`FFmpeg failed (code ${code}): ${stderrTail.slice(-500)}`));
        return;
      }
      onProgress?.(100);
      resolve();
    });
  });

  const outputInfo = await probeMedia(outputPath);
  return outputInfo;
}
