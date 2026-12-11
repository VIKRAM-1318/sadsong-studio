# SUPER INTELLIGENCE PROMPT — SadSong Studio (Video Editor Website)

Copy everything below and paste it into any AI website builder (Muse, v0, Lovable, Bolt, Cursor, ChatGPT, etc.) to build the website.

---

## ROLE
You are a senior full-stack developer and video-processing engineer. Build a complete, working video editor website. No placeholder UI, no fake buttons — every feature below must actually work end to end.

## WHAT TO BUILD
A website called **SadSong Studio** that edits short videos for Instagram Reels:
1. User uploads videos.
2. The site mutes / removes the video's original song.
3. User picks a sad song (Telugu, Tamil or Hindi) and adds it to the video.
4. User edits the song Instagram-style (pick the exact part, trim, volume).
5. User downloads the finished video in full quality.

## HARD LIMITS
- Max video length: **30 seconds** per video (reject longer videos with a clear message).
- Max batch: **60 videos** in one session.
- Accepted formats: MP4, MOV (video); MP3, M4A, WAV (own audio upload).
- Max file size per video: 100 MB.
- No login required. No watermark on output. Free to use.

## 1. VIDEO UPLOAD
- Drag-and-drop + file picker, multi-select up to 60 videos.
- Show a grid of uploaded videos with thumbnail, name, duration and file size.
- Reject files over 30 seconds or 100 MB immediately, with the reason shown on that card.
- Allow removing any video from the batch before processing.

## 2. REMOVE ORIGINAL SONG
- Each video has a toggle: **Mute original audio (ON by default)**.
- Optional: keep original audio at low volume (slider 0–20%) mixed under the song.
- Processing must strip the original audio track completely when muted.

## 3. SAD SONG LIBRARY — API KEY (READ THIS FIRST)
- The user provides **ONE API key: a YouTube Data API v3 key** (from Google Cloud Console — free tier, 10,000 units/day).
- Add a Settings page where the user pastes the key once; store it in the browser (localStorage), never hardcode it, never send it to any server except YouTube's own API.
- Use the key ONLY to search YouTube for songs: query terms like "Telugu sad songs", "Tamil sad songs", "Hindi sad songs", plus the user's own search text.
- Show results with song title, channel, duration and thumbnail. Language tabs: Telugu / Tamil / Hindi / All.
- Include ready-made preset lists: "Trending Telugu Sad", "Trending Tamil Sad", "Trending Hindi Sad", "90s Sad Hits".
- Audio is fetched server-side with yt-dlp (audio-only, best quality). No other API key is needed for audio.
- Also allow "Upload my own song" (MP3/M4A) as a fallback if the API key is missing or a search returns nothing.
- Show a small note: songs are for the user's personal Reels; respect copyright.

## 4. INSTAGRAM-STYLE SONG EDITOR (MOST IMPORTANT — MAKE THIS FEEL LIKE INSTAGRAM)
For each video, the editor must have:
- **Waveform** of the song with a draggable playhead.
- **Pick the exact part**: drag on the waveform to choose the song's start point (the hook), shown in seconds (e.g. starts at 0:42). Tapping the waveform seeks and previews that part.
- **Trim**: the song plays only for the video's duration (max 30 sec), starting from the chosen point.
- **Volume slider** for the song (0–100%).
- **Fade in / fade out** toggles (1 second each).
- **Loop** if the song is shorter than the video.
- **Preview**: play/pause the video WITH the new song before exporting, with the exact start time visible.
- **Apply to all**: one button to apply the same song + start point to all 60 videos.
- **Different song per video**: each video card can have its own song and start point.

## 5. PROCESSING (FFmpeg — DO THIS EXACTLY)
- Mute original audio track, then mix the chosen song starting at the chosen offset.
- Normalise song loudness so all outputs sound equally loud.
- Keep the video's ORIGINAL resolution, frame rate and aspect ratio (e.g. 1080×1920, 30fps). Never downscale, never crop, never add black bars.
- Encode: H.264, CRF 18, AAC audio 192 kbps, faststart enabled (so it plays instantly on Instagram).
- Process the batch in a queue with a progress bar per video (Queued → Processing → Done / Failed with reason).
- Server-side FFmpeg (Node + fluent-ffmpeg, or Python FastAPI + FFmpeg) is preferred over in-browser processing, because 60 videos would crash a browser tab.

## 6. DOWNLOAD
- **Download** button on each finished video (MP4, original filename + "-sad-song").
- **Download All** button that gives one ZIP of all finished videos.
- Preview the finished video in the browser before downloading.
- Keep finished videos available for download until the user closes the tab or clears the batch.

## 7. DESIGN
- Dark, modern, mobile-first design. Works perfectly on a phone (most users upload Reels from mobile).
- Language of the UI: simple English. Song titles stay in their original language.
- Steps shown clearly at the top: 1 Upload → 2 Pick Song → 3 Edit → 4 Download.

## 8. TECH STACK (YOUR CHOICE, BUT PREFER THIS)
- Frontend: Next.js + React + Tailwind CSS.
- Backend: Node.js (Express) or Python (FastAPI) — one server that runs FFmpeg and yt-dlp.
- Job queue for the 60-video batch so the server never runs all jobs at once (max 3 in parallel).
- Deployable on a free host (Render / Railway / Vercel + a small server for FFmpeg).

## ACCEPTANCE CHECKLIST (TEST ALL OF THESE BEFORE SAYING DONE)
1. Upload 3 videos (one 15 sec, one 30 sec, one 45 sec) — the 45 sec one is rejected.
2. Mute original audio, add a Telugu sad song starting at 0:42 — preview plays the song from 0:42, original song is silent.
3. Apply a different Hindi sad song to the second video only.
4. Export all — every output is the same resolution as its input, under 30 sec, with the song audible and the original song gone.
5. Download All gives a ZIP with all finished videos.
6. Works with only the YouTube API key pasted in Settings — no other key asked for.

---

## API KEY THE USER MUST PROVIDE
- **YouTube Data API v3 key** — free from Google Cloud Console (APIs & Services → Enable YouTube Data API v3 → Create API key). Free quota: 10,000 units/day (one song search = 100 units, so ~100 searches/day).
- No Spotify key, no Apple Music key, no paid key needed.
