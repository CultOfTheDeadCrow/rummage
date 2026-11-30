---
phase: 04-staging-deployment
plan: 07
subsystem: infra
tags: [ghcr, retention, github-actions, gap-closure]
requires:
  - phase: 04-staging-deployment
    provides: deploy/ghcr-retention.sh and the nightly Retention step (04-06)
provides:
  - GHCR retention default keep count of 2 (D-07 amended), four-alias protection unchanged
  - Tests asserting keep-2 for default select and for run (dry-run and apply against a fake gh)
  - Operator docs and D-07 amendment record for keep 2 and apply mode
affects: [nightly-data workflow, docs/operations.md]
tech-stack:
  added: []
  patterns: ["script default is the single source of the keep count; nightly passes no KEEP"]
key-files:
  created: []
  modified:
    - deploy/ghcr-retention.sh
    - deploy/ghcr-retention.test.sh
    - .github/workflows/nightly-data.yml
    - docs/operations.md
    - .planning/phases/04-staging-deployment/04-CONTEXT.md
key-decisions:
  - "STATE.md decision line (for the orchestrator to add directly after the 04-06 Promote line, keeping the 04-06 'left unset (dry-run)' line): `- [Phase 04]: 04-07: DATA_RETENTION_MODE set to apply on 2026-11-30 (user instruction during 04 UAT, confirmed by gh variable list at 17:04:25Z), superseding the 04-06 \"left unset (dry-run)\" entry; D-07 amended to keep the 2 newest data versions plus the four alias tags (G-04-2)`"
requirements-completed: [DEPL-06]
duration: 10min
completed: 2026-11-30
status: complete
commits: 2
plan_head_before: 57b9e13c8c30f930c72aef0551343ca87d43bf39
plan_head_after: ac05e39249f978ce00cfc29b3544d8bba1bb5b56
actuals:
  tokens: 6000
  tasks: 2
  commits: 2
---

# Phase 04 Plan 07: GHCR retention keep 2 Summary

GHCR retention now keeps the 2 newest rummage-data versions (script default `${KEEP-2}`) plus every version tagged production, production-next, production-prev or staging, closing UAT gap G-04-2.

## Tasks

1. Task 1 (commit 65a28b3): tests first (default select cases, run dry-run/apply asserting keep 3 / delete 7 with `env -u KEEP`), red on the old default, then `local keep=${KEEP-2}` plus header/usage notes. PROTECTED list, KEEP validation, jq selection and guard untouched. `bash deploy/ghcr-retention.test.sh` prints `retention tests ok`.
2. Task 2 (commit ac05e39): nightly Retention comment (non-comment lines verified identical to 95dbc82 by diff), docs/operations.md (Rollback, Retention and disk, Retention mode chosen: apply since 2026-11-30, how to pause with dry-run), and the D-07 amendment line in 04-CONTEXT.md under the preserved original D-07 text.

## Deviations from Plan

STATE.md was not edited, by orchestrator instruction (worktree mode): the plan's STATE.md acceptance criteria (`grep -c '04-07: DATA_RETENTION_MODE set to apply on 2026-11-30' .planning/STATE.md` == 1, and the preserved 04-06 line) are deferred to the orchestrator, which adds the decision line quoted under key-decisions. No other deviations.

No `gh` command was run; DATA_RETENTION_MODE is untouched.

## Known Stubs

None.

## Threat Flags

None. T-04-25 mitigated: default-KEEP alias cases, KEEP 1..9 alias loops, guard_protected and the apply run asserting versions/1, 9 and 10 are never deleted.

## Self-Check: PASSED

Commits 65a28b3 and ac05e39 exist; the test file passes; Task 1 and Task 2 grep gates pass (except the two STATE.md checks, deferred).
