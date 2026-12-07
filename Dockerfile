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
# Files are copied in already owned by the app's user. (A "chown -R" afterwards
# copied every file a second time: a bigger image, slower to push and to start.)
RUN chown node:node /app
COPY --chown=node:node --from=build /app/package.json ./
COPY --chown=node:node --from=build /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/dist ./dist
COPY --chown=node:node migrations ./migrations
# Demo projects' subtitles (text only; the clips are in the private bucket).
COPY --chown=node:node demos ./demos
# The speech detector's model (Silero VAD, MIT, 2 MB) for caption drift checks.
COPY --chown=node:node server/assets ./server/assets
# Working folders; the real copies of media live in the private S3 bucket.
RUN mkdir -p uploads thumbnails && chown node:node uploads thumbnails
USER node
# Which release this is (home page and /api/version). Last, so the layers above stay cached.
ARG BUILD_NUMBER=""
ARG BUILD_SHA=""
ENV APP_BUILD_NUMBER=$BUILD_NUMBER APP_BUILD_SHA=$BUILD_SHA
EXPOSE 5000
CMD ["node", "dist/index.js"]
