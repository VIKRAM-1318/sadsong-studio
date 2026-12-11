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

### Option A: Deploy Both Services on Railway
1. Push this repo to GitHub.
2. In [Railway](https://railway.com), create a **New Project → Deploy from GitHub repo**.
3. **Backend Service**:
   - Set **Root Directory** to `backend` (Railway uses [backend/Dockerfile](backend/Dockerfile) + [backend/railway.toml](backend/railway.toml) with FFmpeg and `yt-dlp`).
   - Add variable `FRONTEND_ORIGIN` = `*` (update to your frontend domain once deployed), and generate a public domain under **Settings → Networking**.
   - **YouTube on Cloud IPs**: YouTube often shows `"Sign in to confirm you're not a bot"` on datacenter IPs (like Railway). If that happens, either export your YouTube `cookies.txt` (base64-encoded) into `YOUTUBE_COOKIES_B64` on the backend service, run locally (`npm run dev`), or use **Upload my own song** (MP3/M4A/WAV).
4. **Frontend Service**:
   - Click **+ Create → GitHub Repo** in the same Railway project, set **Root Directory** to `frontend` ([frontend/railway.toml](frontend/railway.toml)).
   - Add variable `NEXT_PUBLIC_API_URL` = your backend public Railway URL (e.g. `https://sadsong-backend.up.railway.app`).
   - Generate a public domain under **Settings → Networking**, then update `FRONTEND_ORIGIN` on the backend service to match it.

### Option B: Backend on Render + Frontend on Vercel
1. Go to [Render](https://render.com) → **New +** → **Blueprint** and connect your GitHub repo (`render.yaml` deploys `backend/` via Docker).
2. Go to [Vercel](https://vercel.com) → **Add New Project** → import your GitHub repo with **Root Directory** set to `frontend`, and set `NEXT_PUBLIC_API_URL` to your Render backend URL.
3. Update `FRONTEND_ORIGIN` on Render to your final `https://...vercel.app` URL.
