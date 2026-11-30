#!/bin/sh
# Local and CI smoke test: builds the web image and the data image (from the golden
# fixture), runs both and passes deploy/check.sh in container mode. Ends with "smoke ok".
#
# Usage: sh deploy/smoke.sh [--keep] [--data-dir DIR]
#   --keep          leave the containers running afterwards
#   --data-dir DIR  data to put in the data image instead of the golden fixture
#                   (for a local run against the real out/v1)
# Env: ENGINE (default docker), WEB_PORT (default 8181), DATA_PORT (default 8182)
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
    "$ENGINE" rm -f rummage-web-smoke rummage-data-smoke >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

"$ENGINE" rm -f rummage-web-smoke rummage-data-smoke >/dev/null 2>&1 || true

# Web image: the build context is the repo root.
"$ENGINE" build -f deploy/web/Dockerfile --build-arg BUILD_ID=smoke -t rummage-web:smoke .

# Data image: the build context is an assembled directory (the repo's .dockerignore
# excludes out/), holding the Dockerfile, the nginx config and the data as v1/.
cp deploy/data/Dockerfile deploy/data/nginx.conf "$CTX"/
cp -R "$DATA_DIR" "$CTX/v1"
"$ENGINE" build --build-arg DATA_TAG=smoke-data -t rummage-data:smoke "$CTX"

"$ENGINE" run -d --name rummage-web-smoke -p "127.0.0.1:$WEB_PORT:80" rummage-web:smoke >/dev/null
"$ENGINE" run -d --name rummage-data-smoke -p "127.0.0.1:$DATA_PORT:80" rummage-data:smoke >/dev/null

WAIT_INTERVAL=2 sh deploy/check.sh \
  --web "http://127.0.0.1:$WEB_PORT" --data "http://127.0.0.1:$DATA_PORT" \
  --build-id smoke --data-tag smoke-data --wait 30 \
  --web-container rummage-web-smoke --data-container rummage-data-smoke

echo "smoke ok"
