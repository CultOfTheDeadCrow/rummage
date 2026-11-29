---
phase: 03-sorting-screen
plan: 07
subsystem: sorting
tags: [write-queue, failure-list, retry, move-timer, react-hooks, strictmode, playwright, jest]
gap_closure: true

requires:
  - phase: 03-sorting-screen
    provides: write queue, sorting store and useSortingSet from plans 03-02 and 03-03
provides:
  - per-change failure list in the write queue (stored replay removes its own entry, stored write of the same part removes that part's waiting entries, nothing else removes one)
  - idempotent retry (a second press replays nothing twice)
  - move timer started by settle/revert when a part becomes pending and no timer runs
  - sorting object built once per load in the load effect and disposed on replacement or unmount
  - save-failure browser spec with an injected IndexedDB QuotaExceededError
affects: [03-08, 03-09, 03-10, sorting screen, Recent changes sheet]

plan_head_before: af48301c4a6b9ee8ef842f2ceb6387b81969249a
plan_head_after: ce0cf63f4f5ea94033a0b1d5040d916c9460343c

actuals:
  tokens: 35000
  tasks: 3
  commits: 5

tech-stack:
  added: []
  patterns:
    - "Failure list with internal entry ids and a replaying mark; failures() exposes only { key, change } and is replaced once per actual change"
    - "Background write results start a stopped timer but never restart a running one"
    - "Side-effecting construction (createSorting) lives in an effect, memos stay pure"

key-files:
  created:
    - app/e2e/save-failure.spec.ts
    - app/src/sorting/__tests__/useSortingSet.test.tsx
  modified:
    - app/src/sorting/writeQueue.ts
    - app/src/sorting/store.ts
    - app/src/sorting/useSortingSet.ts
    - app/src/sorting/__tests__/store.test.ts
    - .planning/phases/03-sorting-screen/03-UI-SPEC.md

key-decisions:
  - "A failed change leaves the list only when its own replay is stored, or when a later new write of the same part is stored (the user redid it by hand); another part's success never removes it"
  - "A part that becomes pending during a fade joins the flush at the end of that fade without a fade of its own (accepted edge, commented in store.ts)"
  - "The sorting object lives on the loaded state record; progress joins the load effect's dependencies"

patterns-established:
  - "Retry bookkeeping per entry, not per list"
  - "Tests inject a real storage failure in the browser by wrapping IDBObjectStore.put and IDBCursor.update"

requirements-completed: [SORT-05, SORT-06]

duration: 45min
completed: 2026-11-29
status: complete
---

# Phase 3 Plan 07: Failure list and move-timer gap closure Summary

**Write queue failure list resolved per change (another part's success never clears a failed count), idempotent retry, move timer restarted by settle/revert, and one store and queue per loaded set, proven by Jest and a browser spec that injects a real IndexedDB quota error.**

## Performance

- **Duration:** about 45 min
- **Completed:** 2026-11-29
- **Tasks:** 3
- **Files modified:** 7 (2 created)

## Accomplishments

- Verification gap 1 (CR-01) closed: fail A, store B, and A stays listed with its banner on screen; a retry keeps A's second failure when B's replay succeeds.
- Retry replays each failed change once; pressing the banner twice no longer inflates a count (before: 4 writes for 2 failed changes).
- WR-02 closed: a part moved into Found and then pushed below required by a failed write or a differing stored value walks back to its category after the normal 1,000 ms + 150 ms, without another tap; background results never postpone a move the user's taps scheduled; a part that stops waiting stops fading.
- WR-04 closed: createSorting runs once per load in the load effect (StrictMode safe) and the store is disposed on replacement or unmount.
- UI-SPEC retry sentence and S7 error row now describe the per-change rule.

## Task Commits

1. **Task 1: tracer, a failed count survives another part's save** - `8851444` (fix)
2. **Task 2: retry resolves each failed change by its own replay**
   - RED `c3aac12` (test), GREEN `6d08ff0` (fix)
3. **Task 3: move timer after settle/revert, one sorting per load**
   - RED `887edeb` (test), GREEN `ce0cf63` (fix)

**Plan metadata:** committed with this SUMMARY (docs: complete plan)

## TDD Gate Compliance

- Task 2 RED: `retry resolves each failed change by its own replay`. Two tests failed on the planned assertions at HEAD: `a retry keeps another part's failure when a replay fails` (A's entry missing from the list while its replay still ran) and `pressing retry twice replays each failed change once` (4 writes instead of 2). Semantic assessment: both are real assertion failures of the target test, not syntax, import or fixture faults. Four further tests (replay dropped behind a failed replay keeps order, new tap dropped behind a failing replay, empty list, part's second failure) passed at HEAD and are kept as characterization of behavior the rewrite must preserve.
- Task 3 RED: three store tests failed (`a revert that brings a moved part below required starts the move timer`, `a settle ...`, `a part that stops waiting during the fade stops fading`), plus three hook tests: `builds one sorting per loaded set under StrictMode` (createSorting called 2 times, expected 1), `keeps the same store ... across a re-render` (same count assertion), `disposes the store when the screen goes away` (never disposed). `a background settle never postpones a running move timer` and `a set with no parts is empty` passed at HEAD (guards for the new code).
- Tracer (Task 1): `save-failure.spec.ts` run against the HEAD `writeQueue.ts` fails at `expect(banner).toBeVisible()` after the other part's write is stored (the banner was cleared); it passes with the change.
- The `gsd_run check tdd-red-evidence` classifier was not run: `workflow.tdd_mode` is not enabled for this project and the plan is `type: execute`.
- Each TDD task has a `test(03-07)` commit followed by a `fix(03-07)` commit; no REFACTOR commit was needed.

## Files Created/Modified

- `app/src/sorting/writeQueue.ts` - failure entries with id and replaying mark; per-entry resolution; idempotent `retry()`
- `app/src/sorting/store.ts` - `armMoveTimer`, `startMoveTimerIfIdle` (used by settle/revert), `leaving` cleared when a part stops waiting
- `app/src/sorting/useSortingSet.ts` - sorting built in the load effect, disposed by an effect, pure memo
- `app/src/sorting/__tests__/store.test.ts` - per-part, retry and move-timer cases; the old "any later write clears" test replaced
- `app/src/sorting/__tests__/useSortingSet.test.tsx` - StrictMode single build, identity across re-render, dispose on unmount, empty set
- `app/e2e/save-failure.spec.ts` - browser proof with an injected QuotaExceededError for part 3004
- `.planning/phases/03-sorting-screen/03-UI-SPEC.md` - Retry bullet and S7 error row

## Decisions Made

See key-decisions. Task 1 kept the retry flag as the plan says; Task 2 replaced it.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `app/node_modules` was missing in the worktree**
- **Found during:** Task 1 (precondition)
- **Fix:** ran `npm ci` in `app/` from the committed lockfile, as the plan's precondition prescribes. No package added or changed.

**2. [Rule 3 - Blocking] `npm run export:test` needs a data directory**
- **Found during:** Task 1 verification
- **Issue:** `RUMMAGE_DATA` defaults to `real` (`out/v1`, gitignored, absent in the worktree); Metro's middleware threw.
- **Fix:** ran the export as `RUMMAGE_DATA=fixture npm run export:test`, the data set the Playwright server uses. No file change.

**3. [Rule 1 - Bug] Lint error in the new hook test (`react-hooks/globals`)**
- **Found during:** Task 3 RED commit
- **Fix:** the Probe component publishes its state from an effect instead of assigning a module variable during render; `render`/`unmount` are awaited (this RNTL version is async). Committed with the GREEN commit.

**Total deviations:** 3 auto-fixed (2 blocking environment, 1 test-code bug). **Impact:** none on scope.

## Issues Encountered

- The Task 3 verify block lists `export:test` without `RUMMAGE_DATA=fixture`; that command only works with the fixture data in a fresh worktree (see deviation 2).
- React logs "not configured to support act(...)" while the hook loads asynchronously under `waitFor`; harmless noise from the load promise resolving outside act.

## Verification Results

- `npm test` (all of `app`): 18 suites, 425 tests pass
- `eslint .`, `tsc --noEmit`, `prettier --check src e2e`: clean
- Playwright (Chromium): `save-failure`, `sorting`, `piles`, `history` specs: 12 passed
- Acceptance greps: `starts the move timer` appears 2 times in store.test.ts; `dispose` appears 2 times in useSortingSet.ts; `let replaced` 0 in writeQueue.ts; UI-SPEC contains the new sentence once and the old "A later successful write also clears it" 0 times.

## Known Stubs

None.

## Threat Flags

None. T-03-01 and T-03-02 are mitigated by the tests above; no new network, auth or file surface.

## Next Phase Readiness

Plan 03-09 can run its Playwright work after this plan is merged (same port 8100). `app/src/app/set/[setNum].tsx` was not edited; its own dispose effect stays (dispose is safe to call twice). Plan 03-10 records the CR-01, WR-02 and WR-04 dispositions.

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*
