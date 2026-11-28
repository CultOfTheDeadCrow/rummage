# Storage spike image (Phase 2, throwaway; Phase 4 replaces it).
# Build context is the repo root:
#   podman build -f deploy/spike/Dockerfile -t rummage-spike .
# Local run against the golden fixture:
#   --build-arg DATA_DIR=server/pipeline/tests/fixtures/expected

FROM docker.io/library/node:22-alpine AS build
WORKDIR /src/app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
ARG BUILD_ID=dev
ENV CI=1 EXPO_PUBLIC_BUILD_ID=$BUILD_ID EXPO_PUBLIC_SPIKE=1
# metro.config.js resolves a data directory even for `expo export` (it starts the
# dev server middleware). The export never reads it, and the image gets its data
# from DATA_DIR below, so point it at an empty directory.
RUN mkdir -p /tmp/no-data && RUMMAGE_DATA_DIR=/tmp/no-data npx expo export --platform web

FROM docker.io/library/nginx:alpine
COPY deploy/spike/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/spike/headers.conf /etc/nginx/headers.conf
COPY --from=build /src/app/dist /usr/share/nginx/html
ARG DATA_DIR=deploy/spike/data/v1
COPY ${DATA_DIR} /usr/share/nginx/html/data/v1
