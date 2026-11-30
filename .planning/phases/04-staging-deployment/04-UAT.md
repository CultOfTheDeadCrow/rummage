---
status: complete
phase: 04-staging-deployment
source: [04-VERIFICATION.md]
started: 2026-11-30T17:10:00Z
updated: 2026-11-30T17:22:36.222Z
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

## Summary

total: 4
passed: 1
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
  status: failed
  reason: "User reported: i think we should keep max 2"
  severity: minor
  test: 2
  artifacts: []  # Filled by diagnosis
  missing: []    # Filled by diagnosis
