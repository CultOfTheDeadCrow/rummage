#!/usr/bin/env bash
# Tests for data-tag.sh on the fixture CSVs. No network.
set -u

cd "$(dirname "$0")"

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

T=$(mktemp -d)
E=$(mktemp -d)
trap 'rm -rf "$T" "$E"' EXIT
cp ../server/pipeline/tests/fixtures/csv/* "$T"/

val() { printf '%s\n' "$1" | sed -n "s/^$2=//p"; }

a=$(sh data-tag.sh "$T") || fail "first run failed"
b=$(sh data-tag.sh "$T") || fail "second run failed"
[ "$a" = "$b" ] || fail "two runs differ"
echo "ok stable"

tag=$(val "$a" tag)
[[ $tag =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{12}$ ]] || fail "tag shape: $tag"
[[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || fail "tag not valid under the infra grammar: $tag"
[ "$(val "$a" data_version)-$(val "$a" hash12)" = "$tag" ] || fail "tag is not data_version-hash12"
[[ $(val "$a" dumps_sha256) =~ ^[0-9a-f]{64}$ ]] || fail "dumps_sha256 shape"
echo "ok shape $tag"

printf '99,Extra,000000,f,0,0,0,0\n' >>"$T/colors.csv"
c=$(sh data-tag.sh "$T") || fail "run after csv change failed"
[ "$(val "$c" hash12)" != "$(val "$a" hash12)" ] || fail "csv change did not change hash12"
[ "$(val "$c" dumps_sha256)" != "$(val "$a" dumps_sha256)" ] || fail "csv change did not change dumps_sha256"
echo "ok csv sensitivity"

cp ../server/pipeline/tests/fixtures/csv/colors.csv "$T/colors.csv"
echo "2026-12-01" >"$T/DATA_VERSION"
d=$(sh data-tag.sh "$T") || fail "run after version change failed"
[ "$(val "$d" hash12)" = "$(val "$a" hash12)" ] || fail "DATA_VERSION change moved hash12"
[ "$(val "$d" tag)" != "$tag" ] || fail "DATA_VERSION change kept the tag"
echo "ok date change keeps hash"

echo "not-a-date" >"$T/DATA_VERSION"
sh data-tag.sh "$T" >/dev/null 2>&1 && fail "accepted a bad DATA_VERSION"
rm "$T/DATA_VERSION"
sh data-tag.sh "$T" >/dev/null 2>&1 && fail "accepted a missing DATA_VERSION"
echo "ok version required"

echo "2026-11-28" >"$E/DATA_VERSION"
sh data-tag.sh "$E" >/dev/null 2>&1 && fail "accepted a folder without CSVs"
echo "ok csvs required"

echo "data-tag tests ok"
