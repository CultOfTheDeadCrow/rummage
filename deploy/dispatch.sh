#!/usr/bin/env bash
# Dispatch a deploy of one Rummage service to the hetzner-deployment repo.
#
# Usage: dispatch.sh {service} {tag}
#   service  rummage-(web|data|sync)-(staging|production)
#   tag      an image tag: ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$
# Env:
#   INFRA_DISPATCH_TOKEN  required unless DISPATCH_DRY_RUN=1
#   DISPATCH_DRY_RUN=1    print the JSON body and exit 0, no network call
#
# This is the same call the infra repo's reusable build-and-deploy workflow makes
# (a workflow_dispatch of its deploy.yml on main), reused with the spike's
# INFRA_DISPATCH_TOKEN (D-14). The service allow-list is stricter than the infra
# grammar so this shared token can only ever deploy Rummage. A 2xx only means
# "queued": the deploy is asynchronous, so callers must poll the host (check.sh --wait).
#
# The token never appears in argv: it goes into a mode-600 header file that curl reads.
# A rejected value is never echoed, so it cannot inject workflow commands into a log.
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "usage: dispatch.sh {service} {tag}" >&2
  exit 2
fi
service=$1
tag=$2

# Bash's =~ anchors match the whole string, so a value with an embedded newline fails.
if ! [[ $service =~ ^rummage-(web|data|sync)-(staging|production)$ ]]; then
  echo "dispatch: invalid service (allowed: rummage-(web|data|sync)-(staging|production))" >&2
  exit 1
fi
if ! [[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]]; then
  echo "dispatch: invalid tag (allowed: A-Z a-z 0-9 _ . -, max 128 chars, no leading . or -)" >&2
  exit 1
fi

body=$(jq -nc --arg s "$service" --arg t "$tag" '{ref:"main",inputs:{service:$s,tag:$t}}')

if [ "${DISPATCH_DRY_RUN:-}" = 1 ]; then
  printf '%s\n' "$body"
  exit 0
fi

if [ -z "${INFRA_DISPATCH_TOKEN:-}" ]; then
  echo "dispatch: INFRA_DISPATCH_TOKEN is not set" >&2
  exit 1
fi

umask 077
header_file=$(mktemp)
trap 'rm -f "$header_file"' EXIT
printf 'Authorization: token %s\n' "$INFRA_DISPATCH_TOKEN" >"$header_file"

printf '%s' "$body" | curl -sS --fail-with-body -X POST \
  -H @"$header_file" \
  -H "Accept: application/vnd.github+json" \
  --data @- \
  https://api.github.com/repos/CultOfTheDeadCrow/hetzner-deployment/actions/workflows/deploy.yml/dispatches

echo "dispatched $service $tag"
