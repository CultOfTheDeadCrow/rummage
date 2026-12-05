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

FROM docker.io/library/rust:1.100-bookworm AS build
WORKDIR /src/server
COPY server/ ./
# rusqlite bundles SQLite, so the C compiler of the build image is needed (and glibc
# matches the distroless cc runtime below).
RUN cargo build --release --locked -p rummage-sync \
 && mkdir -p /out/data/backups \
 && cp target/release/rummage-sync /out/rummage-sync

FROM gcr.io/distroless/cc-debian12:nonroot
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
