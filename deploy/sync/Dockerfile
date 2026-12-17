# Sync image: the rummage-sync Rust service (one SQLite file, Axum) on distroless.
# Build context is the repo root:
#   docker build -f deploy/sync/Dockerfile --build-arg BUILD_ID=sha-abc1234 -t rummage-sync .
# The image holds no secret and no key: the sync key only ever arrives in a request's
# Authorization header, and SYNC_INVITE_CODE (the family invite a new key needs) is a
# run-time secret from the infra repo's environment, never set here. SYNC_MAX_KEYS and
# SYNC_MAX_TOTAL_BYTES have defaults in code. It runs as the distroless nonroot user (uid 65532), so /data and
# /data/backups are created here and handed to that user: a fresh named volume mounted at
# /data inherits this ownership and stays writable. /data/backups holds only the dated
# VACUUM INTO snapshots; the infra repo's restic run copies that directory off-site.
#
# Both base images are pinned by digest (the multi-arch index), with the tag kept in the
# reference for reading, so a rebuild cannot pick up a different base without a change here.
# To update one, pull the new tag, copy its index digest into this file and rebuild:
#   docker buildx imagetools inspect docker.io/library/rust:1.100-bookworm
#   docker buildx imagetools inspect gcr.io/distroless/cc-debian12:nonroot

FROM docker.io/library/rust:1.100-bookworm@sha256:e8e9a26557403bec5a37ba8b0c3f57ec0992f984ade7dee820071ab418a86b85 AS build
WORKDIR /src/server
COPY server/ ./
# rusqlite bundles SQLite, so the C compiler of the build image is needed (and glibc
# matches the distroless cc runtime below).
RUN cargo build --release --locked -p rummage-sync \
 && mkdir -p /out/data/backups \
 && cp target/release/rummage-sync /out/rummage-sync

FROM gcr.io/distroless/cc-debian12:nonroot@sha256:9dac0a79194e45a7da0158a9c6da57b217585af0786db3845d1f0ec1a0dd182f
# The source label links the GHCR package to this repository.
LABEL org.opencontainers.image.source="https://github.com/CultOfTheDeadCrow/rummage" \
      org.opencontainers.image.title="rummage-sync"
COPY --from=build /out/rummage-sync /usr/local/bin/rummage-sync
COPY --from=build --chown=65532:65532 /out/data /data
ARG BUILD_ID=dev
ENV SYNC_BUILD_ID=$BUILD_ID \
    SYNC_DB_PATH=/data/progress.sqlite \
    SYNC_BACKUP_DIR=/data/backups \
    SYNC_BIND=0.0.0.0:8080 \
    RUST_LOG=info
EXPOSE 8080
USER nonroot
ENTRYPOINT ["/usr/local/bin/rummage-sync"]
