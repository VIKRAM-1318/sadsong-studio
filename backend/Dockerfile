FROM node:20-bookworm-slim

# Install ffmpeg, python3, pip, unzip, deno (primary yt-dlp JS runtime), and latest yt-dlp[default]
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    curl \
    unzip \
    ca-certificates \
  && curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh \
  && pip3 install --no-cache-dir --break-system-packages --pre "yt-dlp[default]" \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY src ./src

ENV NODE_ENV=production
ENV PORT=4000
ENV FFMPEG_PATH=/usr/bin/ffmpeg
ENV FFPROBE_PATH=/usr/bin/ffprobe
ENV YTDLP_PATH=yt-dlp

EXPOSE 4000

CMD ["node", "src/server.js"]
