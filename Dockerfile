# AIAudioDescriber: one container that serves the page and the API.
# Built by AWS CodeBuild (buildspec.yml) for ARM64 and run on ECS Express Mode.

# --- Build: install everything, build the page and server, then drop dev tools ---
FROM public.ecr.aws/docker/library/node:22-bookworm-slim AS build
WORKDIR /app
# The voice model's runtime would otherwise try to fetch a GPU add-on; the app runs on CPU.
ENV npm_config_onnxruntime_node_install_cuda=skip
COPY package.json package-lock.json ./
RUN npm ci
# The dialogue splitter's model (htdemucs, MIT, 166 MB), pinned and checksum-checked.
# Before the code is copied, so the download is cached between builds.
COPY scripts/fetch-dialogue-model.mjs scripts/
RUN node scripts/fetch-dialogue-model.mjs /app/models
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
COPY --chown=node:node --from=build /app/models/htdemucs_fp16weights.onnx ./server/assets/models/
# Prove the dialogue splitter runs on this processor (2 seconds of tone), and
# within memory: the live server has 2 GB, shared with the app. The memory
# settings are the ones the app gives the split (STEM_MALLOC_ENV).
RUN ffmpeg -v error -f lavfi -i "sine=f=440:d=2" /tmp/smoke.wav \
 && MALLOC_ARENA_MAX=1 MALLOC_TRIM_THRESHOLD_=131072 MALLOC_MMAP_THRESHOLD_=131072 DIALOGUE_MAX_MB=1300 \
    node dist/workers/dialogue-stem.js /tmp/smoke.wav /tmp/smoke-d.m4a /tmp/smoke-me.m4a server/assets/models/htdemucs_fp16weights.onnx \
 && rm -f /tmp/smoke*
# Working folders; the real copies of media live in the private S3 bucket.
RUN mkdir -p uploads thumbnails && chown node:node uploads thumbnails
USER node
# Which release this is (home page and /api/version). Last, so the layers above stay cached.
ARG BUILD_NUMBER=""
ARG BUILD_SHA=""
ENV APP_BUILD_NUMBER=$BUILD_NUMBER APP_BUILD_SHA=$BUILD_SHA
EXPOSE 5000
CMD ["node", "dist/index.js"]
