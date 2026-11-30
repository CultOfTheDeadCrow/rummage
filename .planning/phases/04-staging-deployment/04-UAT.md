---
status: complete
phase: 04-staging-deployment
source: [04-VERIFICATION.md]
started: 2026-11-30T17:10:00Z
updated: 2026-11-30T19:25:49.465Z
---

## Current Test

[testing complete]

## Tests

### 1. Create the four Uptime Kuma monitors from hetzner-deployment docs/MONITORING.md
expected: Kuma shows all four monitors up (staging and production web root, and /data/v1/meta.json with keyword dataVersion), Discord notification ticked; DEPL-04 is then complete
result: skipped
reason: "Deferred follow-up: defer"

### 2. Decide DATA_RETENTION_MODE
expected: Either dry-run stays by choice (variable unset), or `gh variable set DATA_RETENTION_MODE --body apply` starts pruning GHCR data versions beyond the 7 newest plus the production, production-next, production-prev and staging aliases
result: issue
reported: "i think we should keep max 2"
severity: minor

### 3. Remove the spike leftovers
expected: `dig +short rummage-spike.infinite-sidequests.dev` returns nothing; the rummage-spike GHCR package is deleted; Safari website data and the old home-screen icon for the spike origin are gone on iPhone and iPad
result: skipped
reason: "Deferred follow-up: dns entries will be deleted"

### 4. Observe a nightly "nothing to publish" skip
expected: A nightly run on an unchanged night logs "staging already serves ... nothing to publish" and builds nothing (not seen at go-live because Rebrickable's CDN alternated between two dump generations)
result: pass

### 5. Push main (04-07 commits are local only) and watch the first apply-mode nightly after the push
expected: origin/main is at e74d395 or later; the Retention step logs 'retention applied: kept N, deleted M' with N covering the 2 newest plus the four aliases, and production and staging still serve their tags afterwards (check.sh --live on both)
result: pass
note: "Pushed 067b32d; manual nightly run 46494280547 (MODE apply) logged 'retention applied: kept 2, deleted 3' with no guard abort; check.sh --live ok on staging and production afterwards"

## Summary

total: 5
passed: 2
issues: 1
pending: 0
skipped: 2
blocked: 0

## Deferred Follow-Ups

- test: 1
  idea: "defer"
  deferred_at: 2026-11-30
- test: 3
  idea: "dns entries will be deleted"
  deferred_at: 2026-11-30

## Gaps

- gap_id: G-04-2
  truth: "GHCR retention keeps the 2 newest rummage-data versions (not 7) plus every version tagged production, production-next, production-prev or staging (DATA_RETENTION_MODE already set to apply on 2026-11-30)"
  status: resolved
  resolved_by: 04-07-PLAN.md
  resolved_at: 2026-11-30
  reason: "User reported: i think we should keep max 2"
  severity: minor
  test: 2
  root_cause: "The keep count is a hard-coded default, not a setting: deploy/ghcr-retention.sh uses ${KEEP-7} and the nightly Retention step passes no KEEP, so it always keeps 7. Decision D-07 (04-CONTEXT.md) and the docs encode 7."
  artifacts:
    - path: "deploy/ghcr-retention.sh"
      issue: "default KEEP=7 (line 35) and header comments say default 7"
    - path: "deploy/ghcr-retention.test.sh"
      issue: "default-KEEP cases (env -u KEEP) assert keep-7 behaviour"
    - path: ".github/workflows/nightly-data.yml"
      issue: "Retention step comment says 7 newest"
    - path: "docs/operations.md"
      issue: "Retention and disk section and rollback note say 7 newest"
  missing:
    - "Change the default KEEP to 2 in ghcr-retention.sh and its comments"
    - "Update the tests that rely on the default so they assert keep-2 (alias protection still holds)"
    - "Update the nightly comment and docs/operations.md to 2; record D-07 amended (2 newest plus aliases) and that DATA_RETENTION_MODE=apply was set 2026-11-30"
  debug_session: ""
