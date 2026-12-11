# SadSong Studio

Instagram Reels video editor that mutes original video audio, lets you pick Telugu, Tamil, or Hindi sad songs (via YouTube Data API v3 + `yt-dlp` or your own MP3/M4A/WAV), edit the song waveform Instagram-style, and export full-quality MP4s.

## API Key Privacy

- **No API keys are stored in this repository.**
- Each user pastes their own **YouTube Data API v3** key in **Settings** (`localStorage` in browser only).
- Search requests go directly from the user's browser to `https://www.googleapis.com/youtube/v3/...`.
- When deploying publicly, restrict your Google Cloud API key to:
  1. **Application restrictions → Websites**: add your deployed frontend URL (e.g. `https://your-app.vercel.app/*`).
  2. **API restrictions**: restrict to **YouTube Data API v3** only.

## Running Locally

```bash
npm run dev
```

- Frontend (Next.js): `http://localhost:3000`
- Backend (Express + FFmpeg + yt-dlp): `http://localhost:4000`

## Push to GitHub

```bash
git remote add origin https://github.com/<your-username>/sadsong-studio.git
git branch -M main
git push -u origin main
```

## Deploy Live (Free Hosting)

### 1. Deploy Backend on Render (Docker: Node + FFmpeg + yt-dlp)
1. Go to [Render](https://render.com) → **New +** → **Blueprint** (or **Web Service**) and connect your GitHub repo.
2. Render automatically reads `render.yaml` (or choose **Docker** with Root Directory `backend`).
3. Set environment variable `FRONTEND_ORIGIN` to your Vercel URL (once created, or `*` during initial testing).
4. Copy your deployed backend URL (e.g. `https://sadsong-studio-backend.onrender.com`).

### 2. Deploy Frontend on Vercel (Next.js)
1. Go to [Vercel](https://vercel.com) → **Add New Project** → import your GitHub repo.
2. Set **Root Directory** to `frontend`.
3. Add environment variable:
   - `NEXT_PUBLIC_API_URL` = `https://sadsong-studio-backend.onrender.com` (your Render backend URL)
4. Click **Deploy**, then update `FRONTEND_ORIGIN` on Render to your final `https://...vercel.app` URL.
