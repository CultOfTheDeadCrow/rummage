#!/bin/sh
# Local and CI smoke test: builds the web image, runs it and passes deploy/check.sh
# in container mode. Ends with "smoke ok".
#
# Usage: sh deploy/smoke.sh [--keep]
#   --keep   leave the containers running afterwards
# Env: ENGINE (default docker), WEB_PORT (default 8181)
set -eu

KEEP=0
while [ $# -gt 0 ]; do
  case "$1" in
    --keep) KEEP=1; shift ;;
    *) echo "usage: smoke.sh [--keep]" >&2; exit 2 ;;
  esac
done

cd "$(dirname "$0")/.."
ENGINE=${ENGINE:-docker}
WEB_PORT=${WEB_PORT:-8181}
export ENGINE

cleanup() {
  if [ "$KEEP" = 0 ]; then
    "$ENGINE" rm -f rummage-web-smoke >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

"$ENGINE" rm -f rummage-web-smoke >/dev/null 2>&1 || true

"$ENGINE" build -f deploy/web/Dockerfile --build-arg BUILD_ID=smoke -t rummage-web:smoke .
"$ENGINE" run -d --name rummage-web-smoke -p "127.0.0.1:$WEB_PORT:80" rummage-web:smoke >/dev/null

WAIT_INTERVAL=2 sh deploy/check.sh \
  --web "http://127.0.0.1:$WEB_PORT" \
  --build-id smoke --wait 30 \
  --web-container rummage-web-smoke

echo "smoke ok"
