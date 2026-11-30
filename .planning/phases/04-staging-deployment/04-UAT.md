---
status: testing
phase: 04-staging-deployment
source: [04-VERIFICATION.md]
started: 2026-11-30T17:10:00Z
updated: 2026-11-30T17:10:00Z
---

## Current Test

number: 1
name: Create the four Uptime Kuma monitors
expected: |
  Kuma shows all four Rummage monitors up (staging and production: web root, and /data/v1/meta.json
  with keyword dataVersion), each with the Discord notification ticked. DEPL-04 and ROADMAP Phase 4
  success criterion 1 ("an Uptime Kuma monitor on the public URL") are then fully met.
awaiting: user response

## Tests

### 1. Create the four Uptime Kuma monitors from hetzner-deployment docs/MONITORING.md
expected: Kuma shows all four monitors up (staging and production web root, and /data/v1/meta.json with keyword dataVersion), Discord notification ticked; DEPL-04 is then complete
result: [pending]

### 2. Decide DATA_RETENTION_MODE
expected: Either dry-run stays by choice (variable unset), or `gh variable set DATA_RETENTION_MODE --body apply` starts pruning GHCR data versions beyond the 7 newest plus the production, production-next, production-prev and staging aliases
result: [pending]

### 3. Remove the spike leftovers
expected: `dig +short rummage-spike.infinite-sidequests.dev` returns nothing; the rummage-spike GHCR package is deleted; Safari website data and the old home-screen icon for the spike origin are gone on iPhone and iPad
result: [pending]

### 4. Observe a nightly "nothing to publish" skip
expected: A nightly run on an unchanged night logs "staging already serves ... nothing to publish" and builds nothing (not seen at go-live because Rebrickable's CDN alternated between two dump generations)
result: [pending]

## Summary

total: 4
passed: 0
issues: 0
pending: 4
skipped: 0
blocked: 0

## Gaps
