# AIAudioDescriber: one container that serves the page and the API.
# Built by AWS CodeBuild (buildspec.yml) for ARM64 and run on ECS Express Mode.

# --- Build: install everything, build the page and server, then drop dev tools ---
FROM public.ecr.aws/docker/library/node:22-bookworm-slim AS build
WORKDIR /app
# The voice model's runtime would otherwise try to fetch a GPU add-on; the app runs on CPU.
ENV npm_config_onnxruntime_node_install_cuda=skip
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
# Bake the Kokoro voice model into the image (and prove it speaks).
RUN node scripts/warm-voice-model.mjs

# --- Run: Node, ffmpeg, the built app, production packages only ---
FROM public.ecr.aws/docker/library/node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    PORT=5000 \
    TTS_CACHE_DIR=/tmp/aiad-tts-cache
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
# Demo projects' subtitles (text only; the clips are in the private bucket).
COPY demos ./demos
COPY eng.traineddata ./
# Working folders; the real copies of media live in the private S3 bucket.
RUN mkdir -p uploads thumbnails && chown -R node:node /app
USER node
EXPOSE 5000
CMD ["node", "dist/index.js"]
