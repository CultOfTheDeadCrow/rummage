#!/bin/sh
# Header checks for a running spike host.
# Usage: check-headers.sh <base-url> [extra-path ...]
# Prints PASS or FAIL per check, stops at the first FAIL, ends with "spike headers ok".
# Needs only curl. Reused against the local container and the public host.

if [ $# -lt 1 ]; then
  echo "usage: check-headers.sh <base-url> [extra-path ...]" >&2
  exit 2
fi
BASE=${1%/}
shift

TMP=$(mktemp -d) || exit 2
trap 'rm -rf "$TMP"' EXIT

fail() {
  echo "FAIL $1: $2"
  exit 1
}

# fetch <name> <path> [curl args...]: headers in $TMP/h, body in $TMP/b, status in $STATUS.
fetch() {
  _name=$1
  _path=$2
  shift 2
  STATUS=$(curl -sS -o "$TMP/b" -D "$TMP/h.raw" -w '%{http_code}' "$@" "$BASE$_path") ||
    fail "$_name" "curl could not fetch $BASE$_path"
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

# expect_coi <name>: COOP same-origin and COEP require-corp.
expect_coi() {
  expect_header "$1" cross-origin-opener-policy same-origin
  expect_header "$1" cross-origin-embedder-policy require-corp
}

pass() { echo "PASS $1"; }

# --- / ---
fetch "root" /
expect_status "root" 200
expect_header "root" content-type text/html
expect_header "root" cache-control no-cache
expect_coi "root"
expect_header "root" x-robots-tag noindex
pass "root: 200 html, no-cache, COOP, COEP, noindex"
cp "$TMP/b" "$TMP/root.html"

# --- deep link ---
fetch "deep link" /spike
expect_status "deep link" 200
expect_header "deep link" content-type text/html
pass "deep link /spike falls back to the document"

# --- coi off ---
fetch "coi off" "/?coi=off"
expect_status "coi off" 200
expect_no_header "coi off" cross-origin-opener-policy
expect_no_header "coi off" cross-origin-embedder-policy
pass "/?coi=off has no COOP and no COEP"

# --- data ---
fetch "data meta" /data/v1/meta.json
expect_status "data meta" 200
expect_header "data meta" content-type application/json
expect_header "data meta" cross-origin-embedder-policy require-corp
expect_header "data meta" cache-control max-age=3600
pass "/data/v1/meta.json: 200 json, COEP, max-age=3600"

fetch "data 404" /data/v1/sets/no-such-set-1.json
expect_status "data 404" 404
if grep -qi '<html' "$TMP/b"; then
  fail "data 404" "body looks like HTML (SPA fallback leaked into /data/v1/)"
fi
expect_header "data 404" cross-origin-embedder-policy require-corp
pass "missing data file is 404 and not index.html"

fetch "data gzip" /data/v1/sets/index.json -H 'Accept-Encoding: gzip'
expect_status "data gzip" 200
expect_header "data gzip" content-encoding gzip
pass "/data/v1/sets/index.json is gzip encoded"

# --- manifest ---
fetch "manifest" /manifest.webmanifest
expect_status "manifest" 200
expect_header "manifest" content-type application/manifest+json
expect_header "manifest" cache-control no-cache
pass "manifest: 200, application/manifest+json, no-cache"

# --- first hashed bundle in the document ---
JS=$(grep -o '/_expo/static/js/web/[^"]*\.js' "$TMP/root.html" | head -n 1)
[ -n "$JS" ] || fail "bundle" "no /_expo/static/js/web/*.js URL in the body of /"
fetch "bundle" "$JS"
expect_status "bundle" 200
expect_header "bundle" cache-control immutable
expect_header "bundle" cross-origin-embedder-policy require-corp
pass "bundle $JS: 200, immutable, COEP"

# --- extra paths ---
for P in "$@"; do
  fetch "extra $P" "$P"
  expect_status "extra $P" 200
  expect_header "extra $P" cross-origin-embedder-policy require-corp
  case "$P" in
    *.wasm) expect_header "extra $P" content-type application/wasm ;;
  esac
  pass "extra $P: 200, COEP"
done

echo "spike headers ok"
