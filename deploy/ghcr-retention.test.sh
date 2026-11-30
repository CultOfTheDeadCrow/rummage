#!/usr/bin/env bash
# Tests for ghcr-retention.sh. No network: `select` reads JSON on stdin, and `run` is
# exercised against a fake `gh` on PATH.
set -u

cd "$(dirname "$0")"

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

# versions N [production-id] [staging-id] [untagged-id ...]
# N package versions, id 1..N, id N newest. Every version carries a tag of its own, apart
# from the untagged ids; production/staging ids carry that alias as well.
versions() {
  local n=$1 prod=${2:-} stage=${3:-}
  shift 3 2>/dev/null || shift $#
  local untagged=" $* "
  local i tags first=1
  printf '['
  for ((i = 1; i <= n; i++)); do
    tags="\"v$i\""
    case "$untagged" in *" $i "*) tags="" ;; esac
    if [ "$i" = "$prod" ]; then tags="${tags:+$tags,}\"production\""; fi
    if [ "$i" = "$stage" ]; then tags="${tags:+$tags,}\"staging\""; fi
    [ $first = 1 ] || printf ','
    first=0
    printf '{"id":%d,"created_at":"2026-01-%02dT00:00:00Z","metadata":{"container":{"tags":[%s]}}}' "$i" "$i" "$tags"
  done
  printf ']'
}

# selects <label> <expected ids, space separated> <KEEP or empty> <json>
selects() {
  local label=$1 expected=$2 keep=$3 json=$4 out
  if [ -n "$keep" ]; then
    out=$(printf '%s' "$json" | KEEP=$keep bash ghcr-retention.sh select | tr '\n' ' ' | sed 's/ $//') || fail "$label: select failed"
  else
    out=$(printf '%s' "$json" | env -u KEEP bash ghcr-retention.sh select | tr '\n' ' ' | sed 's/ $//') || fail "$label: select failed"
  fi
  [ "$out" = "$expected" ] || fail "$label: expected '$expected', got '$out'"
  echo "ok $label"
}

selects "production on the oldest, staging on the newest" "2 3" 7 "$(versions 10 1 10)"
selects "default keep is 2" "2 3 4 5 6 7 8" "" "$(versions 10 1 10)"
selects "production on 9, staging on 10" "1 2 3" 7 "$(versions 10 9 10)"
selects "fewer versions than the keep count" "" 7 "$(versions 5 1 5)"
selects "empty array" "" 7 "[]"
selects "an untagged version inside the newest 7 is kept" "1 2" 7 "$(versions 9 "" "" 5)"

# CR-01: the running production version must survive even when `production` has already moved on
# (a Promote that failed after its dispatch) or has not moved yet. Ids 1..10, id 10 newest.
# tagged N "id:tag ...": N versions, each with its vN tag plus the extra alias tags listed.
tagged() {
  local n=$1 spec=$2 i first=1 tags extra t
  printf '['
  for ((i = 1; i <= n; i++)); do
    tags="\"v$i\""
    for t in $spec; do
      [ "${t%%:*}" = "$i" ] && tags="$tags,\"${t#*:}\""
    done
    [ $first = 1 ] || printf ','
    first=0
    printf '{"id":%d,"created_at":"2026-01-%02dT00:00:00Z","metadata":{"container":{"tags":[%s]}}}' "$i" "$i" "$tags"
  done
  printf ']'
}
# Id 2 is a Promote target whose deploy may be running; id 8 is the production alias.
selects "production-next protects a version being promoted" "1 3" 7 "$(tagged 10 "2:production-next 10:staging 8:production")"
selects "production-prev protects the rollback target" "2 3" 7 "$(tagged 10 "1:production-prev 10:staging")"
selects "all four aliases on the oldest ids" "5 6 7" 3 "$(tagged 10 "1:production 2:production-next 3:production-prev 4:staging")"
# The nightly passes no KEEP, so these default cases are what production runs (G-04-2: keep 2).
selects "default keep is 2: all four aliases kept however old" "5 6 7 8" "" "$(tagged 10 "1:production 2:production-next 3:production-prev 4:staging")"
selects "default keep is 2: aliases inside and outside the newest 2" "2 3 4 5 6 7 8" "" "$(tagged 10 "1:production-prev 9:production 10:staging")"
selects "default keep is 2: two versions, nothing deleted" "" "" "$(versions 2)"

# Created order, not id order, decides what is newest.
shuffled='[{"id":30,"created_at":"2026-01-01T00:00:00Z","metadata":{"container":{"tags":[]}}},
{"id":10,"created_at":"2026-01-03T00:00:00Z","metadata":{"container":{"tags":[]}}},
{"id":20,"created_at":"2026-01-02T00:00:00Z","metadata":{"container":{"tags":[]}}}]'
selects "newest by created_at, not by id" "30 20" 1 "$shuffled"

for bad in 0 -1 abc 1.5 ""; do
  if printf '[]' | KEEP=$bad bash ghcr-retention.sh select >/dev/null 2>&1; then
    # An empty KEEP means unset-like for env, but the script treats an empty string as invalid.
    fail "accepted KEEP='$bad'"
  fi
done
echo "ok invalid KEEP rejected"

for k in 1 2 3 4 5 6 7 8 9; do
  out=$(printf '%s' "$(tagged 10 "1:production-next 2:production-prev 3:production 4:staging")" | KEEP=$k bash ghcr-retention.sh select)
  for id in 1 2 3 4; do
    case $'\n'"$out"$'\n' in
      *$'\n'"$id"$'\n'*) fail "alias id $id selected with KEEP=$k" ;;
    esac
  done
done
echo "ok all alias tags never selected"

for k in 1 2 3 4 5 6 7 8 9; do
  out=$(printf '%s' "$(versions 10 1 10)" | KEEP=$k bash ghcr-retention.sh select)
  case $'\n'"$out"$'\n' in
    *$'\n'1$'\n'*) fail "production id 1 selected with KEEP=$k" ;;
    *$'\n'10$'\n'*) fail "staging id 10 selected with KEEP=$k" ;;
  esac
done
echo "ok production and staging never selected"

# ---- run, against a fake gh -------------------------------------------------
BIN=$(mktemp -d)
LOG="$BIN/gh.log"
trap 'rm -rf "$BIN"' EXIT
VERSIONS_FILE="$BIN/versions.json"
versions 10 1 10 >"$VERSIONS_FILE"

cat >"$BIN/gh" <<'EOF'
#!/usr/bin/env bash
echo "gh $*" >>"$GH_LOG"
case "$*" in
  *"-X DELETE"*) [ "${GH_FAIL_DELETE:-}" = 1 ] && exit 1; exit 0 ;;
  "api /users/"*) echo "${GH_OWNER_TYPE:-User}" ;;
  *"/versions?per_page=100"*)
    [ "${GH_FAIL_LIST:-}" = 1 ] && { echo "HTTP 403" >&2; exit 1; }
    cat "$GH_VERSIONS" ;;
  *) exit 1 ;;
esac
EOF
chmod +x "$BIN/gh"

# The nightly passes only MODE, so every run below drops KEEP from the environment and asserts
# the default keep count of 2.
runs() {
  PATH="$BIN:$PATH" GH_LOG="$LOG" GH_VERSIONS="$VERSIONS_FILE" GH_TOKEN=x "$@"
}

: >"$LOG"
out=$(runs env -u KEEP MODE=dry-run bash ghcr-retention.sh run 2>&1) || fail "dry run failed: $out"
for id in 2 3 4 5 6 7 8; do
  case "$out" in *"would delete $id "*) ;; *) fail "dry run did not list id $id: $out" ;; esac
done
for id in 1 9 10; do
  case "$out" in *"would delete $id "*) fail "dry run listed id $id: $out" ;; esac
done
case "$out" in *"retention dry-run: keep 3, would delete 7"*) ;; *) fail "dry run summary missing: $out" ;; esac
grep -q 'DELETE' "$LOG" && fail "dry run called DELETE"
grep -q '/users/CultOfTheDeadCrow/packages/container/rummage-data/versions' "$LOG" || fail "user path not used"
echo "ok dry run"

: >"$LOG"
out=$(runs env -u MODE -u KEEP bash ghcr-retention.sh run 2>&1) || fail "default mode failed: $out"
grep -q 'DELETE' "$LOG" && fail "default mode deleted something"
echo "ok default mode is dry-run"

: >"$LOG"
out=$(runs env -u KEEP MODE=apply bash ghcr-retention.sh run 2>&1) || fail "apply failed: $out"
[ "$(grep -c 'DELETE' "$LOG")" = 7 ] || fail "apply did not make exactly 7 deletions"
for id in 2 3 4 5 6 7 8; do
  grep -q "DELETE /users/CultOfTheDeadCrow/packages/container/rummage-data/versions/$id\$" "$LOG" || fail "apply did not delete $id"
done
grep -qE 'versions/(1|9|10)$' "$LOG" && fail "apply deleted production, staging or a kept version"
case "$out" in *"retention applied: kept 3, deleted 7"*) ;; *) fail "apply summary missing: $out" ;; esac
echo "ok apply"

: >"$LOG"
GH_OWNER_TYPE=Organization runs env -u KEEP MODE=dry-run OWNER=acme bash ghcr-retention.sh run >/dev/null 2>&1 || fail "org dry run failed"
grep -q 'api --paginate /orgs/acme/packages/container/rummage-data/versions' "$LOG" || fail "org path not used"
echo "ok organisation path"

: >"$LOG"
out=$(runs env -u KEEP MODE=off bash ghcr-retention.sh run 2>&1) || fail "off failed"
[ ! -s "$LOG" ] || fail "off called gh"
case "$out" in *"retention is off"*) ;; *) fail "off did not say so: $out" ;; esac
echo "ok off"

if runs env -u KEEP MODE=bogus bash ghcr-retention.sh run >/dev/null 2>&1; then fail "accepted MODE=bogus"; fi
echo "ok invalid MODE rejected"

out=$(GH_FAIL_LIST=1 runs env -u KEEP MODE=dry-run bash ghcr-retention.sh run 2>&1) || fail "dry run with refused listing must exit 0"
case "$out" in *"::warning::retention: GitHub refused to list package versions"*) ;; *) fail "no warning on refused listing: $out" ;; esac
if GH_FAIL_LIST=1 runs env -u KEEP MODE=apply bash ghcr-retention.sh run >/dev/null 2>&1; then fail "apply with refused listing must fail"; fi
echo "ok refused listing"

: >"$LOG"
if GH_FAIL_DELETE=1 runs env -u KEEP MODE=apply bash ghcr-retention.sh run >/dev/null 2>&1; then fail "apply must fail when a delete fails"; fi
[ "$(grep -c 'DELETE' "$LOG")" = 1 ] || fail "apply must stop at the first failed delete"
echo "ok first failed delete stops apply"

# Defence in depth: a selection that carries production or staging aborts before any deletion.
# shellcheck disable=SC1091
source ./ghcr-retention.sh
if guard_protected "$(versions 10 1 10)" $'2\n1' 2>/dev/null; then fail "guard let production through"; fi
if guard_protected "$(versions 10 1 10)" $'10' 2>/dev/null; then fail "guard let staging through"; fi
if guard_protected "$(tagged 10 "2:production-next")" $'2' 2>/dev/null; then fail "guard let production-next through"; fi
if guard_protected "$(tagged 10 "2:production-prev")" $'2' 2>/dev/null; then fail "guard let production-prev through"; fi
guard_protected "$(versions 10 1 10)" $'2\n3' || fail "guard blocked a clean selection"
echo "ok guard"

echo "retention tests ok"
