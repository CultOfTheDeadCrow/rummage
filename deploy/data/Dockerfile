# Data image: the pipeline output (/data/v1/) served by nginx. The web image never
# contains data, and data deploys are independent of app deploys (D-05).
#
# The build context is an ASSEMBLED directory holding Dockerfile, nginx.conf and v1/
# (the repo's .dockerignore excludes out/, so the repo root cannot be the context):
#   ctx=$(mktemp -d)
#   cp deploy/data/Dockerfile deploy/data/nginx.conf "$ctx"/ && cp -r out/v1 "$ctx"/v1
#   docker build --build-arg DATA_TAG=2026-11-30-0123456789ab -t rummage-data "$ctx"
# deploy/smoke.sh does exactly this against the golden fixture.

FROM docker.io/library/nginx:alpine
# Base images can lag Alpine security fixes by weeks (CVE scan in hetzner-deployment);
# upgrade the installed packages so every rebuild ships what Alpine has already fixed.
RUN apk upgrade --no-cache
ARG DATA_TAG=unknown
ARG DUMPS_SHA256=unknown
ARG DATA_VERSION=unknown
# The title value is what the label-scoped image prune on the VPS filters on.
LABEL org.opencontainers.image.title="rummage-data" \
      org.opencontainers.image.source="https://github.com/CultOfTheDeadCrow/rummage" \
      dev.rummage.dumps-sha256="${DUMPS_SHA256}" \
      dev.rummage.data-version="${DATA_VERSION}"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY v1 /usr/share/nginx/html/data/v1
RUN echo "${DATA_TAG}" > /usr/share/nginx/html/data/build.txt
