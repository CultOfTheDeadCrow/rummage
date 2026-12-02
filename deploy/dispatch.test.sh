#!/usr/bin/env bash
# Tests for dispatch.sh. No network: a dry run prints the body, and the no-token case
# must exit before any request.
set -u

cd "$(dirname "$0")"

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

# accepts <service> <tag> <expected-json>
accepts() {
  local out
  out=$(DISPATCH_DRY_RUN=1 bash dispatch.sh "$1" "$2") || fail "rejected valid input $1 $2"
  [ "$(printf '%s' "$out" | jq -c .)" = "$(printf '%s' "$3" | jq -c .)" ] ||
    fail "wrong body for $1 $2: $out"
  echo "ok accepts $1"
}

# rejects <label> <service> <tag>
rejects() {
  local out
  if out=$(DISPATCH_DRY_RUN=1 bash dispatch.sh "$2" "$3" 2>&1); then
    fail "accepted $1"
  fi
  case "$out" in
    *"$2"* | *"$3"*) [ -z "$2$3" ] || fail "rejection of $1 echoed the value" ;;
  esac
  echo "ok rejects $1"
}

accepts rummage-data-staging 2026-11-30-0123456789ab \
  '{"event_type":"deploy","client_payload":{"service":"rummage-data-staging","tag":"2026-11-30-0123456789ab"}}'
accepts rummage-web-production sha-5b60c48 \
  '{"event_type":"deploy","client_payload":{"service":"rummage-web-production","tag":"sha-5b60c48"}}'

accepts rummage-sync-staging sha-5b60c48 \
  '{"event_type":"deploy","client_payload":{"service":"rummage-sync-staging","tag":"sha-5b60c48"}}'
accepts rummage-sync-production sha-5b60c48 \
  '{"event_type":"deploy","client_payload":{"service":"rummage-sync-production","tag":"sha-5b60c48"}}'

rejects "service rummage-sync" rummage-sync sha-abc1234
rejects "service rummage-sync-dev" rummage-sync-dev sha-abc1234
rejects "service rummage-syncs-staging" rummage-syncs-staging sha-abc1234
rejects "service rummage-spike" rummage-spike sha-abc1234
rejects "service frontend" frontend sha-abc1234
rejects "service with a suffix" 'rummage-web-staging;x' sha-abc1234

rejects "tag -bad" rummage-web-staging -bad
rejects "tag with a space" rummage-web-staging 'a b'
rejects "tag with a newline" rummage-web-staging $'abc\ndef'
long=$(printf 'a%.0s' $(seq 1 129))
rejects "129 character tag" rummage-web-staging "$long"

# No dry run and no token: must fail before any network call.
if out=$(INFRA_DISPATCH_TOKEN= bash dispatch.sh rummage-web-staging sha-abc1234 2>&1); then
  fail "a call without a token succeeded"
fi
case "$out" in
  *INFRA_DISPATCH_TOKEN*) ;;
  *) fail "the missing-token message does not name INFRA_DISPATCH_TOKEN: $out" ;;
esac
echo "ok no token"

echo "dispatch tests ok"
