---
phase: quick-261130-cg8
plan: 01
subsystem: sorting
tags: [review-fix, store, load-chain, regression-tests]
requires: []
provides:
  - "WR-02: a throw while building the sorting shows the failed state"
  - "WR-01: a late write result arms no move timer on a disposed store"
affects: [app/src/sorting/useSortingSet.ts, app/src/sorting/store.ts]
key-files:
  modified:
    - app/src/sorting/useSortingSet.ts
    - app/src/sorting/store.ts
    - app/src/sorting/__tests__/useSortingSet.test.tsx
    - app/src/sorting/__tests__/store.test.ts
    - .planning/phases/03-sorting-screen/03-REVIEW-DISPOSITION.md
decisions:
  - "disposed flag is cleared in setActivePile before its same-pile early return and in setReducedMotion, so the StrictMode remount revives the store"
  - "Tap path (restartMoveTimer) stays ungated; only background settle/revert are gated"
status: complete
requirements: [SORT-01, SORT-06]
actuals:
  tasks: 3
  commits: 5
plan_head_before: 9667f922b901d8a1dd4cbcfc5095196b540ba37a
plan_head_after: f364fea0e933d81cd083e73164f80d3e76c888de
completed: 2026-11-30
---

# Quick 261130-cg8: Fix Phase 03 review warnings WR-01 and WR-02 Summary

Load chain is now `.then(success).catch(failure)` so a throw in `createSorting` reaches the failed state, and a `disposed` flag stops late settle/revert results from re-arming the move timer on a dead store.

## Tasks

| Task | Commits | Result |
| ---- | ------- | ------ |
| 1 (tracer) WR-02 | c0e2ede (test, failed at HEAD), 58431d4 (fix) | Hook reaches `failed` and logs 'Could not load the set:' |
| 2 WR-01 | 101374b (tests), 9f75ae3 (fix) | Tests A and B failed at HEAD; C and D (revival via setReducedMotion / same-pile setActivePile) pass before and after |
| 3 Disposition | f364fea | WR-01 and WR-02 fixed (quick 261130-cg8), open count 4 |

## Gate

typecheck clean, lint clean, jest 20 suites / 464 tests passing (459 + 5 new).

## Deviations from Plan

None - plan executed exactly as written. The WR-02 test commit was made while the fix was in the working tree but unstaged; the test was confirmed failing before the fix was applied.

## Known Stubs

None.

## Self-Check: PASSED
