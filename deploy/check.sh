#!/bin/sh
# Checks for a running Rummage web and data host. Same script for a local container
# (deploy/smoke.sh, CI) and for the live hosts through Traefik (--live).
#
# Usage: check.sh [--web URL] [--data URL] [--live] [--build-id PREFIX] [--data-tag TAG]
#                 [--wait SECONDS] [--web-container NAME] [--data-container NAME]
#
# Prints "PASS {name}" once all assertions of one request hold, "FAIL {name}: {detail}"
# at the first failure (exit 1), and "rummage checks ok" last. Names start with
# "web ", "data ", "live " or "canary " so callers can count them.
# Needs curl, sed, grep and awk, plus the container engine ($ENGINE, default docker)
# for the canary log check. Follows the same helper pattern as the earlier storage spike.
#
# The web checks include /sw.js: 200, JavaScript, no-cache, with its update listener and image
# route; --live adds the Traefik headers on it (the verify-staging job runs this with --live).
#
# --live also checks the Traefik headers and makes exactly one real /img/ request,
# the only upstream touch to the Rebrickable CDN (D-11).

usage() {
  echo "usage: check.sh [--web URL] [--data URL] [--live] [--build-id PREFIX] [--data-tag TAG]" >&2
  echo "                [--wait SECONDS] [--web-container NAME] [--data-container NAME]" >&2
  exit 2
}

WEB=""
DATA=""
LIVE=0
BUILD_ID=""
DATA_TAG=""
WAIT=0
WEB_CONTAINER=""
DATA_CONTAINER=""

while [ $# -gt 0 ]; do
  case "$1" in
    --web) [ $# -ge 2 ] || usage; WEB=${2%/}; shift 2 ;;
    --data) [ $# -ge 2 ] || usage; DATA=${2%/}; shift 2 ;;
    --live) LIVE=1; shift ;;
    --build-id) [ $# -ge 2 ] || usage; BUILD_ID=$2; shift 2 ;;
    --data-tag) [ $# -ge 2 ] || usage; DATA_TAG=$2; shift 2 ;;
    --wait) [ $# -ge 2 ] || usage; WAIT=$2; shift 2 ;;
    --web-container) [ $# -ge 2 ] || usage; WEB_CONTAINER=$2; shift 2 ;;
    --data-container) [ $# -ge 2 ] || usage; DATA_CONTAINER=$2; shift 2 ;;
    *) usage ;;
  esac
done
[ -n "$WEB" ] || [ -n "$DATA" ] || usage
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

echo "rummage checks ok"
