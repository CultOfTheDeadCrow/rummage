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
  STATUS=$(curl -sS -o "$TMP/b" -D "$TMP/h.raw" -w '%{http_code}' "$@" "$_base$_path") ||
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
    if curl -sS -f -o "$TMP/w" "$_wbase$_wpath" 2>/dev/null; then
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
    curl -s -o /dev/null -H "Authorization: Bearer $CANARY" "$_cbase$_p" ||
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
  # DATA-WAIT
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

    # The one real upstream request of the run (D-11).
    fetch "live img" "$WEB" /img/parts/elements/6593118.jpg
    expect_status "live img" 200
    expect_header "live img" content-type image/jpeg
    _xc=$(header x-cache-status)
    [ -n "$_xc" ] || fail "live img" "no x-cache-status header"
    pass "live /img/parts/elements/6593118.jpg: 200 image/jpeg, x-cache-status $_xc"
  fi

  if [ -n "$WEB_CONTAINER" ]; then
    canary_check "canary web" "$WEB_CONTAINER" "$WEB" "GET / " / /sets/deep/link /img/x.html
  fi
fi

# DATA-CHECKS

echo "rummage checks ok"
