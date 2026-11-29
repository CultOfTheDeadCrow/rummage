---
phase: 03-sorting-screen
plan: 09
subsystem: catalog
tags: [fetch, abort-controller, timeout, offline, playwright, jest-fake-timers]

requires:
  - phase: 03-sorting-screen
    provides: "useSortingSet's Promise.all load and the no-catalog fallback lookup (catalogLookup(null))"
provides:
  - "fetchJson(url, { timeoutMs }) with a deadline over the response and the body"
  - "CATALOG_TIMEOUT_MS (10 s) used by fetchCatalog for families.json and categories.json"
  - "Browser proof that the sorting screen and Add set get past a catalog download that never answers"
affects: [03-10 (records the WR-01 disposition), sorting screen, add set]

actuals:
  tokens: 9000
  tasks: 2
  commits: 2
plan_head_before: 9df67b040c035897d3ed1b70aa9012f1e744ba5a
plan_head_after: 49ac1d58e6c28a3b43034790ffdd1daa8a8bd697

tech-stack:
  added: []
  patterns:
    - "Optional deadline on a download: AbortController plus Promise.race against a timer cleared in finally; a stall maps to the existing 'offline' CatalogError kind"
    - "Stalled-network e2e: page.route handler that never fulfils, with polled assertions only"

key-files:
  created:
    - app/e2e/catalog-stall.spec.ts
  modified:
    - app/src/catalog/fetchJson.ts
    - app/src/catalog/loadCatalog.ts
    - app/src/catalog/__tests__/catalog.test.ts

key-decisions:
  - "10 s deadline on the two small catalog downloads only; the set index and set file downloads keep no deadline"
  - "A stall is an 'offline' CatalogError, so nothing timed out is ever cached and the next loadCatalog call fetches again"

requirements-completed: [SORT-01]

duration: 50min
completed: 2026-11-29
status: complete

coverage:
  - id: D1
    description: "A set stored on the device opens its sorting screen within the 10 s catalog deadline when the catalog download never answers, using the no-catalog fallback"
    requirement: SORT-01
    verification:
      - kind: e2e
        ref: "app/e2e/catalog-stall.spec.ts#a stored set opens while the catalog never answers"
        status: pass
    human_judgment: false
  - id: D2
    description: "Add set closes within the deadline when the catalog download never answers"
    requirement: SORT-01
    verification:
      - kind: e2e
        ref: "app/e2e/catalog-stall.spec.ts#Add set finishes while the catalog never answers"
        status: pass
    human_judgment: false
  - id: D3
    description: "fetchJson deadline edges: pending at 49 ms, offline at 50 ms, signal aborted, stalled body, no leftover timer, no-options call unchanged"
    verification:
      - kind: unit
        ref: "app/src/catalog/__tests__/catalog.test.ts#the catalog download deadline"
        status: pass
    human_judgment: false
  - id: D4
    description: "loadCatalog gives null at the deadline and stores nothing, refetches next call, uses an answer at deadline-1, and bounds the background refresh of a cached catalog"
    requirement: SORT-01
    verification:
      - kind: unit
        ref: "app/src/catalog/__tests__/catalog.test.ts#the catalog download deadline"
        status: pass
    human_judgment: false
---

# Phase 3 Plan 09: Catalog download deadline Summary

**A 10 s AbortController-backed deadline on the families and categories downloads, so a stalled network can no longer hold the sorting screen or Add set on their loading state (review WR-01).**

## Performance

- **Duration:** about 50 min (most of it Playwright and Expo export runs)
- **Tasks:** 2
- **Files modified:** 4 (1 created)

## Accomplishments

- `fetchJson(url, options?)` takes an optional `timeoutMs`. The deadline covers response and body; at the deadline the request is aborted and the call rejects with an `'offline'` CatalogError. The timer is cleared in `finally`. Without options, fetch is still called with the URL only (the `fetchSetFile` assertion is unchanged).
- `CATALOG_TIMEOUT_MS = 10_000` is exported from `loadCatalog.ts` and passed by `fetchCatalog` for both downloads, so the first-load path and the once-per-session background refresh of a cached catalog are both bounded. The set index and set file downloads are untouched.
- The sorting screen now opens with the existing no-catalog fallback within the deadline (the browser test takes about 12.9 s end to end, 10 s of it the deadline), and Add set closes.
- Unit tests pin the edges with fake timers (49 ms pending, 50 ms offline, abort signal, stalled body, no timer left, no-options call, loadCatalog null then refetch, answer at deadline minus 1 ms, bounded background refresh).

## Task Commits

1. **Task 1: deadline on the catalog downloads, proven with families.json held open in the browser** - `fb95385` (fix)
2. **Task 2: the deadline's edges in unit tests, and Add set finishes while the catalog never answers** - `49ac1d5` (test)

**Plan metadata:** the commit holding this file (docs: complete plan)

## Mutation checks (recorded as the plan asks)

- With the deadline removed from the `families.json` call in `fetchCatalog` (and the bundle re-exported), `a stored set opens while the catalog never answers` fails on the sub-line assertion after 15 s, and `Add set finishes while the catalog never answers` fails on the URL assertion after 15 s. Both pass with the deadline restored.
- With the fetchJson timer changed to `timeoutMs + 1`, 4 unit tests fail. Reverted.

## Files Created/Modified

- `app/src/catalog/fetchJson.ts` - `FetchJsonOptions`, deadline via AbortController and Promise.race, `download()` helper holding the old body
- `app/src/catalog/loadCatalog.ts` - `CATALOG_TIMEOUT_MS`, both catalog downloads use it, doc comments updated
- `app/src/catalog/__tests__/catalog.test.ts` - new `the catalog download deadline` block; one existing test now runs on fake timers
- `app/e2e/catalog-stall.spec.ts` - two browser tests holding `families.json` unanswered

## Decisions Made

- Deadline on the catalog downloads only, not a restructured load (as the plan chose). Reversible: one constant and an optional parameter.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Add set e2e test did not prove Add had finished**
- **Found during:** Task 2
- **Issue:** The plan's assertion (the card button visible within 15 s) passed in 1.8 s, before the deadline, because the Sets tab sits under the Add modal and the card shows through once the set is stored. It would also have passed at HEAD.
- **Fix:** The test now waits for the URL to return to the Sets tab and for the search field to be hidden, then checks the card. With the deadline removed this fails on the URL assertion; with it, it passes in about 12 s.
- **Files modified:** `app/e2e/catalog-stall.spec.ts`
- **Committed in:** `49ac1d5`

**2. [Rule 1 - Bug] Existing test left a real 10 s timer running**
- **Found during:** Task 2
- **Issue:** `a cached catalog is returned without waiting on the network` holds a never-answering background refresh, which now owns a real deadline timer: Jest reported it did not exit and a `console.warn` landed after the test finished.
- **Fix:** That test now uses fake timers and runs the deadline out, restoring real timers in `finally`. Its assertion is unchanged. The full Jest run (456 tests) is clean.
- **Files modified:** `app/src/catalog/__tests__/catalog.test.ts`
- **Committed in:** `49ac1d5`

---

**Total deviations:** 2 auto-fixed (2 bugs, both in tests)
**Impact on plan:** Both made the tests prove what the plan intended. No scope change.

## TDD Gate Compliance

Task 2 is marked `tdd="true"`, but its implementation already existed from Task 1 (the plan puts the tracer's implementation first), so there was no separate RED commit for the unit behaviors. Instead of a failing-first run, each new test was checked by mutation: moving the timer to `timeoutMs + 1` made 4 of them fail, and removing the deadline from `fetchCatalog` made both e2e tests fail. The Task 1 tracer itself has a fix commit and its e2e test failed without the fix. This is a gate deviation, flagged rather than hidden.

## Issues Encountered

- In a fresh worktree `app/node_modules` was absent (`npm --prefix app ci` from the lockfile, no package change) and `export:test` needed `RUMMAGE_DATA=fixture`, as the wave-1 notes said.
- A sed-based mutation revert once left a missing space that ESLint's prettier rule caught; fixed with prettier before the Task 1 commit.

## Known Stubs

None.

## Threat Flags

None. T-03-05 (denial of service) and T-03-06 (a timed-out or partial download is never cached; the shape guards still run) are mitigated as planned.

## Next Phase Readiness

- WR-01 is fixed; plan 03-10 records its disposition.
- Verification run: `npm --prefix app run lint`, `typecheck`, full Jest (456 passed), and Playwright `catalog-stall`, `add-set` and `sorting` specs all pass.

## Self-Check: PASSED

- `app/e2e/catalog-stall.spec.ts`, `app/src/catalog/fetchJson.ts`, `app/src/catalog/loadCatalog.ts`, `app/src/catalog/__tests__/catalog.test.ts` exist.
- Commits `fb95385` and `49ac1d5` are on the branch (2 commits since `9df67b0`).
- Acceptance greps: `timeoutMs` in fetchJson.ts (more than 1), `CATALOG_TIMEOUT_MS` in loadCatalog.ts (more than 2) and in catalog.test.ts, the spec file present, the Add set test name appears once.

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*
