#!/bin/sh
# Local and CI smoke test: builds the web image, the data image (from the golden fixture)
# and the sync image, runs all three (the sync one on a fresh named volume) and passes
# deploy/check.sh in container mode. Ends with "smoke ok".
#
# Usage: sh deploy/smoke.sh [--keep] [--data-dir DIR]
#   --keep          leave the containers running afterwards
#   --data-dir DIR  data to put in the data image instead of the golden fixture
#                   (for a local run against the real out/v1)
# Env: ENGINE (default docker), WEB_PORT (default 8181), DATA_PORT (default 8182),
#      SYNC_PORT (default 8183)
set -eu

KEEP=0
DATA_DIR=server/pipeline/tests/fixtures/expected
while [ $# -gt 0 ]; do
  case "$1" in
    --keep) KEEP=1; shift ;;
    --data-dir)
      [ $# -ge 2 ] || { echo "usage: smoke.sh [--keep] [--data-dir DIR]" >&2; exit 2; }
      DATA_DIR=$2
      shift 2
      ;;
    *) echo "usage: smoke.sh [--keep] [--data-dir DIR]" >&2; exit 2 ;;
  esac
done

cd "$(dirname "$0")/.."
ROOT=$(pwd)
ENGINE=${ENGINE:-docker}
WEB_PORT=${WEB_PORT:-8181}
DATA_PORT=${DATA_PORT:-8182}
SYNC_PORT=${SYNC_PORT:-8183}
export ENGINE

# A relative --data-dir is relative to the repo root, where this script runs.
case "$DATA_DIR" in
  /*) ;;
  *) DATA_DIR=$ROOT/$DATA_DIR ;;
esac
[ -d "$DATA_DIR" ] || { echo "smoke: data directory $DATA_DIR not found" >&2; exit 2; }

CTX=$(mktemp -d)
cleanup() {
  rm -rf "$CTX"
  if [ "$KEEP" = 0 ]; then
    "$ENGINE" rm -f rummage-web-smoke rummage-data-smoke rummage-sync-smoke >/dev/null 2>&1 || true
    "$ENGINE" volume rm rummage-sync-smoke-data >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

"$ENGINE" rm -f rummage-web-smoke rummage-data-smoke rummage-sync-smoke >/dev/null 2>&1 || true
"$ENGINE" volume rm rummage-sync-smoke-data >/dev/null 2>&1 || true

# Web image: the build context is the repo root.
"$ENGINE" build -f deploy/web/Dockerfile --build-arg BUILD_ID=smoke -t rummage-web:smoke .

# Data image: the build context is an assembled directory (the repo's .dockerignore
# excludes out/), holding the Dockerfile, the nginx config and the data as v1/.
cp deploy/data/Dockerfile deploy/data/nginx.conf "$CTX"/
cp -R "$DATA_DIR" "$CTX/v1"
"$ENGINE" build --build-arg DATA_TAG=smoke-data -t rummage-data:smoke "$CTX"

# Sync image: the build context is the repo root. The volume is fresh, so the run also
# proves the image's /data ownership lets the nonroot user write to it.
"$ENGINE" build -f deploy/sync/Dockerfile --build-arg BUILD_ID=smoke -t rummage-sync:smoke .

"$ENGINE" run -d --name rummage-web-smoke -p "127.0.0.1:$WEB_PORT:80" rummage-web:smoke >/dev/null
"$ENGINE" run -d --name rummage-data-smoke -p "127.0.0.1:$DATA_PORT:80" rummage-data:smoke >/dev/null
"$ENGINE" volume create rummage-sync-smoke-data >/dev/null
"$ENGINE" run -d --name rummage-sync-smoke -v rummage-sync-smoke-data:/data \
  -e SYNC_INVITE_CODE=smoke-invite-code \
  -p "127.0.0.1:$SYNC_PORT:8080" rummage-sync:smoke >/dev/null

WAIT_INTERVAL=2 sh deploy/check.sh \
  --web "http://127.0.0.1:$WEB_PORT" --data "http://127.0.0.1:$DATA_PORT" \
  --build-id smoke --data-tag smoke-data --wait 30 \
  --web-container rummage-web-smoke --data-container rummage-data-smoke \
  --sync "http://127.0.0.1:$SYNC_PORT" --sync-container rummage-sync-smoke --sync-build-id smoke \
  --sync-invite-code smoke-invite-code

# The operator backup command runs inside the distroless container and writes a dated
# snapshot into /data/backups on the volume (SYNC-11).
BACKUP_OUT=$("$ENGINE" exec rummage-sync-smoke /usr/local/bin/rummage-sync backup) ||
  { echo "FAIL sync backup: rummage-sync backup exited non-zero"; exit 1; }
printf '%s\n' "$BACKUP_OUT" | grep -Eq '^/data/backups/progress-[0-9]{4}-[0-9]{2}-[0-9]{2}\.sqlite$' ||
  { echo "FAIL sync backup: unexpected output '$BACKUP_OUT'"; exit 1; }
echo "PASS sync backup: $BACKUP_OUT"

CLEANUP_OUT=$("$ENGINE" exec rummage-sync-smoke /usr/local/bin/rummage-sync cleanup) ||
  { echo "FAIL sync cleanup: rummage-sync cleanup exited non-zero"; exit 1; }
case "$CLEANUP_OUT" in
  '' | *[!0-9]*) echo "FAIL sync cleanup: unexpected output '$CLEANUP_OUT'"; exit 1 ;;
esac
echo "PASS sync cleanup: deleted $CLEANUP_OUT"

echo "smoke ok"
