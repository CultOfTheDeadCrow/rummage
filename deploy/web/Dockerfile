# Web image: the static Expo export served by nginx, plus the /img/ caching proxy.
# Build context is the repo root:
#   docker build -f deploy/web/Dockerfile --build-arg BUILD_ID=sha-abc1234 -t rummage-web .
# The image never contains /data/ files: data ships in its own image (D-05) and
# deploys independently. The same image runs on staging and production (D-02);
# per-environment headers (noindex, COOP, COEP) come from Traefik, not from here.

FROM docker.io/library/node:22-alpine AS build
WORKDIR /src/app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
ARG BUILD_ID=dev
# A plain production export: no test build id and no spike flag.
ENV CI=1 EXPO_PUBLIC_BUILD_ID=$BUILD_ID
# metro.config.js resolves a data directory even for `expo export` (it starts the
# dev server middleware). The export never reads it, so point it at an empty one.
# build-sw.mjs runs last so sw.js precaches the final dist/ (no build.txt, no metadata.json).
RUN mkdir -p /tmp/no-data && RUMMAGE_DATA_DIR=/tmp/no-data npx expo export --platform web \
 && echo "$BUILD_ID" > dist/build.txt \
 && rm -f dist/metadata.json \
 && node scripts/build-sw.mjs

FROM docker.io/library/nginx:alpine
# Base images can lag Alpine security fixes by weeks (CVE scan in hetzner-deployment);
# upgrade the installed packages so every rebuild ships what Alpine has already fixed.
RUN apk upgrade --no-cache
# The source label links the GHCR package to this repository.
LABEL org.opencontainers.image.source="https://github.com/CultOfTheDeadCrow/rummage" \
      org.opencontainers.image.title="rummage-web"
COPY deploy/web/nginx.conf /etc/nginx/conf.d/default.conf
# A fresh named volume mounted here inherits this ownership, so the cache stays writable.
RUN mkdir -p /var/cache/nginx/img && chown nginx:nginx /var/cache/nginx/img
COPY --from=build /src/app/dist /usr/share/nginx/html
