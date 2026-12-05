#!/bin/sh
# Checks for a running Rummage web, data and sync host. Same script for a local container
# (deploy/smoke.sh, CI) and for the live hosts through Traefik (--live).
#
# Usage: check.sh [--web URL] [--data URL] [--sync URL] [--live] [--build-id PREFIX]
#                 [--data-tag TAG] [--sync-build-id PREFIX] [--wait SECONDS]
#                 [--web-container NAME] [--data-container NAME] [--sync-container NAME]
#                 [--sync-invite-code CODE]
#
# Prints "PASS {name}" once all assertions of one request hold, "FAIL {name}: {detail}"
# at the first failure (exit 1), and "rummage checks ok" last. Names start with
# "web ", "data ", "sync ", "live " or "canary " so callers can count them.
# Needs curl, sed, grep and awk, plus the container engine ($ENGINE, default docker)
# for the canary log check. Follows the same helper pattern as the earlier storage spike.
#
# The web checks include /sw.js: 200, JavaScript, no-cache, with its update listener and image
# route; --live adds the Traefik headers on it (the verify-staging job runs this with --live).
#
# The sync checks need no real key: they use fresh random keys. Only container mode (not
# --live) creates a document, so a live run never writes to the live database (SYNC-10).
# Container mode also needs --sync-invite-code, the SYNC_INVITE_CODE the container runs with:
# a new key without it must answer 403 invite_required, and one with it is created.
#
# --live also checks the Traefik headers and makes exactly one real /img/ request,
# the only upstream touch to the Rebrickable CDN (D-11).

usage() {
  echo "usage: check.sh [--web URL] [--data URL] [--sync URL] [--live] [--build-id PREFIX]" >&2
  echo "                [--data-tag TAG] [--sync-build-id PREFIX] [--wait SECONDS]" >&2
  echo "                [--web-container NAME] [--data-container NAME] [--sync-container NAME]" >&2
  echo "                [--sync-invite-code CODE]" >&2
  exit 2
}

WEB=""
DATA=""
SYNC=""
LIVE=0
BUILD_ID=""
DATA_TAG=""
SYNC_BUILD_ID=""
WAIT=0
WEB_CONTAINER=""
DATA_CONTAINER=""
SYNC_CONTAINER=""
SYNC_INVITE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --web) [ $# -ge 2 ] || usage; WEB=${2%/}; shift 2 ;;
    --data) [ $# -ge 2 ] || usage; DATA=${2%/}; shift 2 ;;
    --sync) [ $# -ge 2 ] || usage; SYNC=${2%/}; shift 2 ;;
    --live) LIVE=1; shift ;;
    --build-id) [ $# -ge 2 ] || usage; BUILD_ID=$2; shift 2 ;;
    --data-tag) [ $# -ge 2 ] || usage; DATA_TAG=$2; shift 2 ;;
    --sync-build-id) [ $# -ge 2 ] || usage; SYNC_BUILD_ID=$2; shift 2 ;;
    --wait) [ $# -ge 2 ] || usage; WAIT=$2; shift 2 ;;
    --web-container) [ $# -ge 2 ] || usage; WEB_CONTAINER=$2; shift 2 ;;
    --data-container) [ $# -ge 2 ] || usage; DATA_CONTAINER=$2; shift 2 ;;
    --sync-container) [ $# -ge 2 ] || usage; SYNC_CONTAINER=$2; shift 2 ;;
    --sync-invite-code) [ $# -ge 2 ] || usage; SYNC_INVITE=$2; shift 2 ;;
    *) usage ;;
  esac
done
[ -n "$WEB" ] || [ -n "$DATA" ] || [ -n "$SYNC" ] || usage
case "$WAIT" in
  '' | *[!0-9]*) usage ;;
esac

ENGINE=${ENGINE:-docker}
WAIT_INTERVAL=${WAIT_INTERVAL:-10}
# Every request is bounded: during a deploy the host can accept a connection and then stall, and a
# hung curl would outlive the --wait budget. CURL_MAX_TIME is the per-request ceiling (the one
# real /img/ upstream fetch is the slowest); wait_for shrinks it to what is left of --wait.
CURL_CONNECT_TIMEOUT=${CURL_CONNECT_TIMEOUT:-5}
CURL_MAX_TIME=${CURL_MAX_TIME:-30}

TMP=$(mktemp -d) || exit 2
trap 'rm -rf "$TMP"' EXIT

fail() {
  echo "FAIL $1: $2"
  exit 1
}

# fetch <name> <base> <path> [curl args...]: headers in $TMP/h, body in $TMP/b, status in $STATUS.
fetch() {
  _name=$1
  _base=$2
  _path=$3
  shift 3
  STATUS=$(curl -sS --connect-timeout "$CURL_CONNECT_TIMEOUT" --max-time "$CURL_MAX_TIME" -o "$TMP/b" -D "$TMP/h.raw" -w '%{http_code}' "$@" "$_base$_path") ||
    fail "$_name" "curl could not fetch $_base$_path"
  # Last response block only, CR removed, header names lower-cased.
  tr -d '\r' <"$TMP/h.raw" | awk 'BEGIN{RS=""} {b=$0} END{print b}' |
    awk -F': ' 'NR>1 {n=tolower($1); sub(/^[^:]*: */, ""); print n ": " $0}' >"$TMP/h"
}

# header <lower-case-name>: prints the value or nothing.
header() {
  sed -n "s/^$1: *//p" "$TMP/h" | head -n 1
}

# expect_status <name> <code>
expect_status() {
  [ "$STATUS" = "$2" ] || fail "$1" "status $STATUS, expected $2"
}

# expect_header <name> <header> <substring>
expect_header() {
  _v=$(header "$2")
  case "$_v" in
    *"$3"*) ;;
    *) fail "$1" "$2 is '$_v', expected to contain '$3'" ;;
  esac
}

# expect_no_header <name> <header>
expect_no_header() {
  _v=$(header "$2")
  [ -z "$_v" ] || fail "$1" "$2 is '$_v', expected it to be absent"
}

# expect_not_html <name>: the body must not be the app document.
expect_not_html() {
  if grep -qi '<html' "$TMP/b"; then
    fail "$1" "body looks like HTML (the app document leaked into this path)"
  fi
}

# expect_edge <name>: the Traefik headers every live response carries.
expect_edge() {
  expect_header "$1" cross-origin-opener-policy same-origin
  expect_header "$1" cross-origin-embedder-policy require-corp
  expect_header "$1" x-robots-tag noindex
  expect_header "$1" x-content-type-options nosniff
}

pass() { echo "PASS $1"; }

# fresh_key: a valid sync key, 26 Crockford characters whose first is 0-7 (a 128-bit value).
fresh_key() {
  _k1=$(LC_ALL=C tr -dc '0-7' </dev/urandom | head -c 1)
  _k2=$(LC_ALL=C tr -dc '0-9A-HJKMNP-TV-Z' </dev/urandom | head -c 25)
  printf '%s%s' "$_k1" "$_k2"
}

# wait_for <base> <path> <prefix> <exact>: polls until the first line of the body starts
# with (exact=0) or equals (exact=1) the wanted value. Tolerates every curl failure (DNS,
# TLS, refused, 404) until $WAIT seconds have passed.
wait_for() {
  _wbase=$1
  _wpath=$2
  _want=$3
  _exact=$4
  _start=$(date +%s)
  _last=""
  while :; do
    # One attempt may not run past the remaining budget (at least 1 s, at most CURL_MAX_TIME).
    _left=$((WAIT - ($(date +%s) - _start)))
    [ "$_left" -ge 1 ] || _left=1
    [ "$_left" -le "$CURL_MAX_TIME" ] || _left=$CURL_MAX_TIME
    if curl -sS -f --connect-timeout "$CURL_CONNECT_TIMEOUT" --max-time "$_left" -o "$TMP/w" "$_wbase$_wpath" 2>/dev/null; then
      _last=$(head -n 1 "$TMP/w" | tr -d '\r')
      if [ "$_exact" = 1 ]; then
        [ "$_last" = "$_want" ] && return 0
      else
        case "$_last" in "$_want"*) return 0 ;; esac
      fi
    fi
    [ $(($(date +%s) - _start)) -ge "$WAIT" ] && return 1
    sleep "$WAIT_INTERVAL"
  done
}

# wait_sync <base> <build-prefix>: polls the sync health until it answers 200 and, when a
# prefix is given, until its "build" field starts with it. Same budget rules as wait_for.
wait_sync() {
  _sbase=$1
  _sprefix=$2
  _sstart=$(date +%s)
  _last=""
  while :; do
    _sleft=$((WAIT - ($(date +%s) - _sstart)))
    [ "$_sleft" -ge 1 ] || _sleft=1
    [ "$_sleft" -le "$CURL_MAX_TIME" ] || _sleft=$CURL_MAX_TIME
    if curl -sS -f --connect-timeout "$CURL_CONNECT_TIMEOUT" --max-time "$_sleft" -o "$TMP/w" "$_sbase/api/v1/health" 2>/dev/null; then
      _last=$(head -n 1 "$TMP/w" | tr -d '\r')
      _sbuild=$(printf '%s' "$_last" | sed -n 's/.*"build" *: *"\([^"]*\)".*/\1/p')
      case "$_sbuild" in "$_sprefix"*) return 0 ;; esac
    fi
    [ $(($(date +%s) - _sstart)) -ge "$WAIT" ] && return 1
    sleep "$WAIT_INTERVAL"
  done
}

CANARY="CANARY-$$-$(date +%s)"

# canary_check <name> <container> <base> <expected-request-substring> <path>...
# Sends the canary bearer token on each path, then reads the container log: the
# request lines must be there (so a zero below means something) and the token must not.
canary_check() {
  _cname=$1
  _cont=$2
  _cbase=$3
  _expect=$4
  shift 4
  for _p in "$@"; do
    curl -s --connect-timeout "$CURL_CONNECT_TIMEOUT" --max-time "$CURL_MAX_TIME" -o /dev/null -H "Authorization: Bearer $CANARY" "$_cbase$_p" ||
      fail "$_cname" "curl could not fetch $_cbase$_p"
  done
  sleep 1
  ${ENGINE} logs "$_cont" >"$TMP/log" 2>&1 || fail "$_cname" "could not read the logs of $_cont with $ENGINE"
  grep -qF "$_expect" "$TMP/log" || fail "$_cname" "no request line containing '$_expect' in the log of $_cont (is logging on?)"
  _n=$(grep -cF "$CANARY" "$TMP/log")
  [ "$_n" = 0 ] || fail "$_cname" "the Authorization token appears $_n times in the log of $_cont"
  pass "$_cname: log of $_cont holds the request lines and no Authorization token"
}

# ---------------------------------------------------------------------------
# --wait: poll until the deployed build answers.
# ---------------------------------------------------------------------------
if [ "$WAIT" -gt 0 ]; then
  if [ -n "$WEB" ] && [ -n "$BUILD_ID" ]; then
    wait_for "$WEB" /build.txt "$BUILD_ID" 0 ||
      fail "web wait" "last value '$_last'"
  fi
  if [ -n "$DATA" ] && [ -n "$DATA_TAG" ]; then
    wait_for "$DATA" /data/build.txt "$DATA_TAG" 1 ||
      fail "data wait" "last value '$_last'"
  fi
  if [ -n "$SYNC" ]; then
    wait_sync "$SYNC" "$SYNC_BUILD_ID" || fail "sync wait" "last value '$_last'"
  fi
fi

# ---------------------------------------------------------------------------
# Web checks
# ---------------------------------------------------------------------------
if [ -n "$WEB" ]; then
  fetch "web root" "$WEB" /
  expect_status "web root" 200
  expect_header "web root" content-type text/html
  expect_header "web root" cache-control no-cache
  pass "web root: 200 html, no-cache"
  cp "$TMP/b" "$TMP/root.html"

  fetch "web deep link" "$WEB" /sets/deep/link
  expect_status "web deep link" 200
  expect_header "web deep link" content-type text/html
  pass "web deep link /sets/deep/link falls back to the document"

  fetch "web databases route" "$WEB" /databases
  expect_status "web databases route" 200
  expect_header "web databases route" content-type text/html
  pass "web /databases is an app route, not the data prefix"

  fetch "web manifest" "$WEB" /manifest.webmanifest
  expect_status "web manifest" 200
  expect_header "web manifest" content-type application/manifest+json
  expect_header "web manifest" cache-control no-cache
  pass "web manifest: 200, application/manifest+json, no-cache"

  fetch "web build.txt" "$WEB" /build.txt
  expect_status "web build.txt" 200
  expect_header "web build.txt" cache-control no-cache
  if [ -n "$BUILD_ID" ]; then
    case "$(head -n 1 "$TMP/b")" in
      "$BUILD_ID"*) ;;
      *) fail "web build.txt" "first line is '$(head -n 1 "$TMP/b")', expected to start with '$BUILD_ID'" ;;
    esac
  fi
  pass "web build.txt: no-cache${BUILD_ID:+, starts with $BUILD_ID}"

  JS=$(grep -o '/_expo/static/js/web/[^"]*\.js' "$TMP/root.html" | head -n 1)
  [ -n "$JS" ] || fail "web bundle" "no /_expo/static/js/web/*.js URL in the body of /"
  fetch "web bundle" "$WEB" "$JS"
  expect_status "web bundle" 200
  expect_header "web bundle" cache-control immutable
  expect_header "web bundle" cache-control max-age=31536000
  fetch "web bundle" "$WEB" "$JS" -H 'Accept-Encoding: gzip'
  expect_status "web bundle" 200
  expect_header "web bundle" content-encoding gzip
  pass "web bundle $JS: immutable and gzip"

  # Deploy skew: a hashed file that is gone must be a plain 404 that is never cached long.
  fetch "web missing bundle" "$WEB" /_expo/static/js/web/nope-0.js
  expect_status "web missing bundle" 404
  expect_no_header "web missing bundle" cache-control
  pass "web missing hashed bundle: 404 with no cache-control"

  fetch "web icon" "$WEB" /icon-192.png
  expect_status "web icon" 200
  expect_header "web icon" cache-control max-age=86400
  pass "web /icon-192.png: max-age=86400"

  # The service worker (OFFL-02): served no-cache so a bad worker is replaced on the next open.
  fetch "web sw" "$WEB" /sw.js
  expect_status "web sw" 200
  expect_header "web sw" content-type javascript
  expect_header "web sw" cache-control no-cache
  expect_not_html "web sw"
  grep -q 'SKIP_WAITING' "$TMP/b" || fail "web sw" "sw.js has no SKIP_WAITING listener"
  grep -q 'rummage-img-v1' "$TMP/b" || fail "web sw" "sw.js has no image cache route"
  pass "web sw.js: 200 javascript, no-cache, update listener and image route present"

  if [ "$LIVE" = 0 ]; then
    fetch "web data guard" "$WEB" /data/v1/meta.json
    expect_status "web data guard" 404
    expect_not_html "web data guard"
    pass "web /data/v1/meta.json on the web container is a JSON 404"

    # Same for /api/: the sync service owns it through its own Traefik router, so on the live
    # hosts /api/v1/health is the sync service's 200 (the sync checks cover it). Only a direct
    # run against the web container proves that a missing router can never serve the app document.
    fetch "web api guard" "$WEB" /api/v1/health
    expect_status "web api guard" 404
    expect_header "web api guard" content-type application/json
    expect_header "web api guard" cache-control no-store
    expect_not_html "web api guard"
    pass "web api guard: /api/v1/health on the web container is a JSON 404, no-store"
  fi

  fetch "web img POST" "$WEB" /img/parts/elements/6593118.jpg -X POST
  expect_status "web img POST" 403
  pass "web /img/ POST is 403"

  fetch "web img html" "$WEB" /img/x.html
  expect_status "web img html" 404
  pass "web /img/x.html is 404"

  fetch "web img bare" "$WEB" /img/
  expect_status "web img bare" 404
  pass "web bare /img/ is 404"

  if [ "$LIVE" = 1 ]; then
    fetch "live web root" "$WEB" /
    expect_edge "live web root"
    pass "live web /: COOP, COEP, noindex, nosniff"

    fetch "live web 404" "$WEB" /_expo/static/js/web/nope-0.js
    expect_status "live web 404" 404
    expect_edge "live web 404"
    pass "live web 404: COOP, COEP, noindex, nosniff"

    fetch "live web sw" "$WEB" /sw.js
    expect_status "live web sw" 200
    expect_edge "live web sw"
    pass "live web /sw.js: 200, COOP, COEP, noindex, nosniff"

    # The one real upstream request of the run (D-11).
    fetch "live img" "$WEB" /img/parts/elements/6593118.jpg
    expect_status "live img" 200
    expect_header "live img" content-type image/jpeg
    expect_header "live img" content-security-policy sandbox
    expect_header "live img" x-content-type-options nosniff
    _xc=$(header x-cache-status)
    [ -n "$_xc" ] || fail "live img" "no x-cache-status header"
    pass "live /img/parts/elements/6593118.jpg: 200 image/jpeg, x-cache-status $_xc"
  fi

  if [ -n "$WEB_CONTAINER" ]; then
    canary_check "canary web" "$WEB_CONTAINER" "$WEB" "GET / " / /sets/deep/link /img/x.html
  fi
fi

# ---------------------------------------------------------------------------
# Data checks
# ---------------------------------------------------------------------------
if [ -n "$DATA" ]; then
  fetch "data meta" "$DATA" /data/v1/meta.json
  expect_status "data meta" 200
  expect_header "data meta" content-type application/json
  expect_header "data meta" cache-control max-age=300
  if [ "$LIVE" = 1 ]; then expect_edge "data meta"; fi
  pass "data meta.json: 200 json, max-age=300"

  fetch "data families" "$DATA" /data/v1/families.json
  expect_status "data families" 200
  expect_header "data families" cache-control max-age=604800
  pass "data families.json: 200, max-age=604800"

  fetch "data categories" "$DATA" /data/v1/categories.json
  expect_status "data categories" 200
  expect_header "data categories" cache-control max-age=604800
  pass "data categories.json: 200, max-age=604800"

  fetch "data index" "$DATA" /data/v1/sets/index.json
  expect_status "data index" 200
  expect_header "data index" cache-control max-age=604800
  cp "$TMP/b" "$TMP/index.json"
  fetch "data index" "$DATA" /data/v1/sets/index.json -H 'Accept-Encoding: gzip'
  expect_status "data index" 200
  expect_header "data index" content-encoding gzip
  pass "data sets/index.json: 200, max-age=604800, gzip"

  SETNUM=$(grep -o '"setNum" *: *"[^"]*"' "$TMP/index.json" | head -n 1 | sed 's/.*: *"\([^"]*\)"/\1/')
  [ -n "$SETNUM" ] || fail "data set" "no setNum value in sets/index.json"
  fetch "data set" "$DATA" "/data/v1/sets/$SETNUM.json"
  expect_status "data set" 200
  expect_header "data set" cache-control max-age=604800
  pass "data set $SETNUM: 200, max-age=604800"

  fetch "data missing set" "$DATA" /data/v1/sets/NOPE-0.json
  expect_status "data missing set" 404
  expect_not_html "data missing set"
  expect_header "data missing set" cache-control no-cache
  if [ "$LIVE" = 1 ]; then expect_edge "data missing set"; fi
  pass "data missing set: JSON 404, no-cache"

  fetch "data build.txt" "$DATA" /data/build.txt
  expect_status "data build.txt" 200
  expect_header "data build.txt" cache-control no-cache
  if [ -n "$DATA_TAG" ]; then
    [ "$(head -n 1 "$TMP/b" | tr -d '\r')" = "$DATA_TAG" ] ||
      fail "data build.txt" "first line is '$(head -n 1 "$TMP/b")', expected '$DATA_TAG'"
  fi
  pass "data build.txt: no-cache${DATA_TAG:+, equals $DATA_TAG}"

  if [ "$LIVE" = 0 ]; then
    fetch "data root" "$DATA" /
    expect_status "data root" 404
    expect_not_html "data root"
    pass "data / is a JSON 404"
  fi

  if [ -n "$DATA_CONTAINER" ]; then
    canary_check "canary data" "$DATA_CONTAINER" "$DATA" "GET /data/v1/meta.json" /data/v1/meta.json /data/v1/sets/NOPE-0.json
  fi
fi

# ---------------------------------------------------------------------------
# Sync checks
# ---------------------------------------------------------------------------
if [ -n "$SYNC" ]; then
  EMPTY_DOC='{"schemaVersion":1,"sets":{}}'

  fetch "sync health" "$SYNC" /api/v1/health
  expect_status "sync health" 200
  expect_header "sync health" content-type application/json
  expect_header "sync health" cache-control no-store
  grep -q '"status" *: *"ok"' "$TMP/b" || fail "sync health" "body has no \"status\":\"ok\": $(head -c 200 "$TMP/b")"
  if [ -n "$SYNC_BUILD_ID" ]; then
    _sb=$(sed -n 's/.*"build" *: *"\([^"]*\)".*/\1/p' "$TMP/b")
    case "$_sb" in
      "$SYNC_BUILD_ID"*) ;;
      *) fail "sync health" "build is '$_sb', expected to start with '$SYNC_BUILD_ID'" ;;
    esac
  fi
  pass "sync health: 200 json, no-store${SYNC_BUILD_ID:+, build starts with $SYNC_BUILD_ID}"

  fetch "sync no key" "$SYNC" /api/v1/progress -X PUT -H 'Content-Type: application/json' --data "$EMPTY_DOC"
  expect_status "sync no key" 401
  grep -q 'bad_key' "$TMP/b" || fail "sync no key" "body has no bad_key: $(head -c 200 "$TMP/b")"
  pass "sync PUT without Authorization: 401 bad_key"

  _k=$(fresh_key)
  fetch "sync unknown field" "$SYNC" /api/v1/progress -X PUT -H 'Content-Type: application/json' \
    -H "Authorization: Bearer $_k" --data '{"schemaVersion":1,"sets":{},"extra":1}'
  expect_status "sync unknown field" 422
  pass "sync PUT with an unknown field: 422"

  _k=$(fresh_key)
  fetch "sync unknown key" "$SYNC" /api/v1/progress -H "Authorization: Bearer $_k"
  expect_status "sync unknown key" 404
  grep -q 'unknown_key' "$TMP/b" || fail "sync unknown key" "body has no unknown_key: $(head -c 200 "$TMP/b")"
  pass "sync GET with a fresh key: 404 unknown_key"

  # Container mode only: a live run never creates a document in the live database.
  if [ -n "$SYNC_CONTAINER" ] && [ "$LIVE" = 0 ]; then
    [ -n "$SYNC_INVITE" ] || fail "sync create" "container mode needs --sync-invite-code (the container's SYNC_INVITE_CODE)"

    _k=$(fresh_key)
    fetch "sync create without invite" "$SYNC" /api/v1/progress -X PUT -H 'Content-Type: application/json' \
      -H "Authorization: Bearer $_k" --data "$EMPTY_DOC"
    expect_status "sync create without invite" 403
    grep -q 'invite_required' "$TMP/b" || fail "sync create without invite" "body has no invite_required: $(head -c 200 "$TMP/b")"
    pass "sync create without invite: PUT with a fresh key answers 403 invite_required"

    _k=$(fresh_key)
    fetch "sync create" "$SYNC" /api/v1/progress -X PUT -H 'Content-Type: application/json' \
      -H "Authorization: Bearer $_k" -H "X-Invite-Code: $SYNC_INVITE" --data "$EMPTY_DOC"
    expect_status "sync create" 200
    grep -q 'schemaVersion' "$TMP/b" || fail "sync create" "body has no schemaVersion: $(head -c 200 "$TMP/b")"
    pass "sync create: PUT with a fresh key and the invite answers 200 and the document"

    fetch "sync read back" "$SYNC" /api/v1/progress -H "Authorization: Bearer $_k"
    expect_status "sync read back" 200
    pass "sync read back: GET with the same key answers 200"
  fi

  if [ -n "$SYNC_CONTAINER" ]; then
    canary_check "canary sync" "$SYNC_CONTAINER" "$SYNC" /api/v1/progress /api/v1/progress /api/v1/health
  fi
fi

echo "rummage checks ok"
