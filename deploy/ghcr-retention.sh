#!/usr/bin/env bash
# Retention for the rummage-data GHCR package (D-07, amended 2026-11-30: 2 newest, was 7): keep every version carrying a protected
# alias tag (PROTECTED below) plus the KEEP newest by creation time, delete the rest.
#
# The aliases (all moved by deploy/data-alias.sh, from Promote and the nightly):
#   staging          what staging serves, moved after staging verifies.
#   production       what production serves, moved only AFTER production serves the tag.
#   production-next  the tag a Promote is about to deploy; set BEFORE the dispatch, so the
#                    version that may be running is protected even when the deploy half-fails.
#   production-prev  what production served before the last successful Promote: the one-step
#                    rollback target (Promote with rollback=true accepts only this digest).
# Between them the version production runs is always protected, so `apply` cannot delete it.
#
# Usage:
#   ghcr-retention.sh select   package-versions JSON array on stdin, ids to delete on
#                              stdout (oldest first, one per line). Env: KEEP (default 2).
#   ghcr-retention.sh run      list, select and (in apply mode) delete through `gh api`.
#                              Env: GH_TOKEN, OWNER (default CultOfTheDeadCrow),
#                              PACKAGE (default rummage-data), KEEP,
#                              MODE: dry-run (default) | apply | off
#
# A deleted data version cannot be rebuilt (Rebrickable offers only the current dumps), so
# deletion stays off until the repo variable DATA_RETENTION_MODE is set to apply. Data images
# are pushed without attestations, so every tagged version is a single manifest and deleting
# by version id cannot orphan another tagged image.
#
# Whether the repo's GITHUB_TOKEN may list and delete versions of a user-owned package is not
# verified. If GitHub refuses, dry-run warns and succeeds; set DATA_RETENTION_MODE=off and
# record a follow-up (user decision Q3). No new token is introduced.

# The alias tags retention never deletes, as a jq array.
PROTECTED='["production","production-next","production-prev","staging"]'

select_ids() {
  local keep=${KEEP-2}
  if ! [[ $keep =~ ^[1-9][0-9]*$ ]]; then
    echo "retention: KEEP must be a positive integer" >&2
    return 2
  fi
  jq -r --argjson keep "$keep" --argjson prot "$PROTECTED" '
    (sort_by(.created_at) | reverse | .[:$keep] | map(.id)) as $newest
    | [ .[]
        | select(
            ((.metadata.container.tags // []) | any(. as $t | $prot | index($t)) | not)
            and (.id as $i | $newest | index($i) | not)
          ) ]
    | sort_by(.created_at)
    | .[].id'
}

# guard_protected <versions-json> <ids, one per line>
# Defence in depth: fails when a selected id carries a protected alias tag.
guard_protected() {
  local json=$1 ids=$2 id hit
  while IFS= read -r id; do
    [ -n "$id" ] || continue
    hit=$(printf '%s' "$json" | jq -r --argjson id "$id" --argjson prot "$PROTECTED" \
      '.[] | select(.id == $id) | (.metadata.container.tags // []) | map(select(. as $t | $prot | index($t))) | .[]')
    if [ -n "$hit" ]; then
      echo "retention: ABORT: version $id carries the $hit tag and was selected for deletion" >&2
      return 1
    fi
  done <<<"$ids"
  return 0
}

run_retention() {
  local owner=${OWNER:-CultOfTheDeadCrow} package=${PACKAGE:-rummage-data} mode=${MODE:-dry-run}
  case "$mode" in
    dry-run | apply) ;;
    off)
      echo "retention is off (DATA_RETENTION_MODE=off)"
      return 0
      ;;
    *)
      echo "retention: invalid MODE (allowed: dry-run, apply, off)" >&2
      return 2
      ;;
  esac

  local owner_type base versions
  if ! owner_type=$(gh api "/users/$owner" --jq .type 2>/dev/null); then
    owner_type=""
  fi
  case "$owner_type" in
    Organization) base="/orgs/$owner" ;;
    *) base="/users/$owner" ;;
  esac
  local path="$base/packages/container/$package"

  if ! versions=$(gh api --paginate "$path/versions?per_page=100" 2>/dev/null | jq -s 'add // []') ||
    [ -z "$versions" ]; then
    if [ "$mode" = dry-run ]; then
      echo "::warning::retention: GitHub refused to list package versions; set DATA_RETENTION_MODE=off and record a follow-up (user decision Q3)"
      return 0
    fi
    echo "retention: could not list package versions" >&2
    return 1
  fi

  local ids
  ids=$(printf '%s' "$versions" | select_ids) || return 1
  guard_protected "$versions" "$ids" || return 1

  local total kept
  total=$(printf '%s' "$versions" | jq length)
  local count=0 id
  while IFS= read -r id; do
    [ -n "$id" ] && count=$((count + 1))
  done <<<"$ids"
  kept=$((total - count))

  if [ "$mode" = dry-run ]; then
    while IFS= read -r id; do
      [ -n "$id" ] || continue
      printf 'would delete %s ' "$id"
      printf '%s' "$versions" | jq -r --argjson id "$id" \
        '.[] | select(.id == $id) | "\((.metadata.container.tags // []) | join(",")) \(.created_at)"'
    done <<<"$ids"
    echo "retention dry-run: keep $kept, would delete $count"
    return 0
  fi

  while IFS= read -r id; do
    [ -n "$id" ] || continue
    if ! gh api -X DELETE "$path/versions/$id" >/dev/null; then
      echo "retention: deleting version $id failed" >&2
      return 1
    fi
    echo "deleted $id"
  done <<<"$ids"
  echo "retention applied: kept $kept, deleted $count"
}

# Sourced by the tests: define the functions only.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  set -euo pipefail
  case "${1:-}" in
    select) select_ids ;;
    run) run_retention ;;
    *)
      echo "usage: ghcr-retention.sh select|run" >&2
      exit 2
      ;;
  esac
fi
