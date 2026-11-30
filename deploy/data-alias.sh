#!/usr/bin/env bash
# The production aliases of the rummage-data GHCR package, moved only by the Promote workflow.
# Retention (deploy/ghcr-retention.sh) never deletes a version that carries one of them, so the
# aliases must follow what production really runs, not what a Promote intended.
#
# Usage:
#   data-alias.sh mark-next TAG       rummage-data:production-next -> TAG. Run BEFORE the dispatch:
#                                     the version that may be about to run is protected even when
#                                     the deploy half-fails.
#   data-alias.sh promote TAG         Run AFTER production serves TAG (build.txt matches):
#                                     production-prev -> the version production served until now
#                                     (skipped when it already is TAG), then production -> TAG.
#   data-alias.sh rollback-check TAG  Exits 0 only when TAG is the same image (digest) as
#                                     production-prev: the one-step rollback target, i.e. a version
#                                     production served before the last successful Promote. Nothing
#                                     else may be rolled back to through Promote.
#
# Env: IMAGE (default ghcr.io/cultofthedeadcrow/rummage-data). Needs docker (buildx), jq and a
# registry login. Every alias is the same digest under a second tag, no new image (D-07).

set -euo pipefail

IMAGE=${IMAGE:-ghcr.io/cultofthedeadcrow/rummage-data}

usage() {
  echo "usage: data-alias.sh mark-next|promote|rollback-check {date}-{hash12}" >&2
  exit 2
}

[ $# -eq 2 ] || usage
cmd=$1
tag=$2
if ! [[ $tag =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{12}$ ]]; then
  echo "data-alias: not a YYYY-MM-DD-{12 hex} data tag" >&2
  exit 2
fi

# digest <tag>: the manifest digest of $IMAGE:<tag>, empty when the tag does not exist.
digest() {
  docker buildx imagetools inspect "$IMAGE:$1" --format '{{json .Manifest}}' 2>/dev/null |
    jq -r '.digest // empty' 2>/dev/null || true
}

# alias_to <alias> <source tag>
alias_to() {
  docker buildx imagetools create --prefer-index=false -t "$IMAGE:$1" "$IMAGE:$2"
}

new=$(digest "$tag")
if [ -z "$new" ]; then
  echo "data-alias: $IMAGE:$tag does not exist" >&2
  exit 1
fi

case "$cmd" in
  mark-next)
    alias_to production-next "$tag"
    echo "production-next -> $tag"
    ;;
  promote)
    cur=$(digest production)
    if [ -n "$cur" ] && [ "$cur" != "$new" ]; then
      alias_to production-prev production
      echo "production-prev -> what production served until now ($cur)"
    fi
    alias_to production "$tag"
    echo "production -> $tag"
    ;;
  rollback-check)
    prev=$(digest production-prev)
    if [ -z "$prev" ]; then
      echo "data-alias: there is no production-prev, so there is nothing to roll back to" >&2
      exit 1
    fi
    if [ "$prev" != "$new" ]; then
      echo "data-alias: $tag is not the previous production data (production-prev)" >&2
      exit 1
    fi
    echo "$tag is the previous production data"
    ;;
  *) usage ;;
esac
