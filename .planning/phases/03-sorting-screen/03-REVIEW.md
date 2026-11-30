---
phase: 03-sorting-screen
reviewed: 2026-11-30T12:00:00Z
depth: standard
files_reviewed: 4
files_reviewed_list:
  - app/src/sorting/store.ts
  - app/src/sorting/useSortingSet.ts
  - app/src/sorting/__tests__/store.test.ts
  - app/src/sorting/__tests__/useSortingSet.test.tsx
findings:
  critical: 0
  warning: 0
  info: 5
  total: 5
  necessity: 2
status: issues_found
---

# Phase 3: Code Review Report

**Reviewed:** 2026-11-30T12:00:00Z
**Depth:** standard (incremental re-review of quick task 261130-cg8, diff `9667f92..HEAD`)
**Files Reviewed:** 4
**Status:** issues_found

## Summary

I reviewed the diff `9667f92..HEAD` for the four files and traced both fixes through the callers. `jest src/sorting`
(7 suites, 165 tests), `eslint src/sorting` and `tsc --noEmit` all pass. The necessity reference
(`necessity-review.md`) was not loaded for this incremental pass. The only necessity findings are IN-01 and IN-02,
carried forward unchanged from the previous review.

**WR-01 (late write result re-arms the move timer on a disposed store): resolved.**

- `startMoveTimerIfIdle` returns at once when `disposed` is set (`store.ts:233-234`), and `dispose()` sets it
  (`store.ts:365`). Both callers of `startMoveTimerIfIdle`, `settle` and `revert`, are covered. These are the only
  background paths that can arm a timer; I found no other.
- The StrictMode remount stays safe. `SortingScreen` (`app/src/app/set/[setNum].tsx:117-126`) runs
  `setReducedMotion` and `setActivePile` in effects declared before the dispose effect. On a StrictMode remount
  React runs all cleanups, then all effects again in order, so both calls clear the flag after the dispose. The
  flag is cleared before the same-pile early return in `setActivePile` (`store.ts:336`), which is the case the
  remount hits. `useSortingSet`'s own dispose effect does not re-run on that remount. It depends on `loadedSorting`
  and its cleanup runs once per load or on unmount, so it does not undo the revive.
- The tap path (`step`, `fill`, `undo`) calling `restartMoveTimer` without a `disposed` check is intentional and
  correct. A tap only comes from a mounted screen, and a mounted screen has already cleared the flag. Gating it
  would only risk dropping a user's move timer, and the count is applied regardless. Counts are never gated:
  `settle` and `revert` still update `stored` and `shown` on a disposed store, so no count is lost.
- The tests cover the regression. "A late settle after dispose" and "a late revert after dispose" both leave `pending`
  non-empty with `moveTimer` null at the time of the late call, so before the fix `armMoveTimer()` would run and
  `jest.getTimerCount()` would be non-zero. They assert no timer, no structure change, and no leaving state. The two
  revive tests (`setReducedMotion`, and `setActivePile` with the same pile) pin the StrictMode contract. Their
  comment says honestly that they also pass before the fix.

**WR-02 (a throw in the load's success callback leaves the screen on "loading" forever): resolved.**

- The chain is now `Promise.all(...).then(success).catch(failure)` (`useSortingSet.ts:64-97`). A rejected read
  and a throw from `createSorting` both reach the single `failed` handler. `readHideFound` has its own catch that
  returns `false`, so it cannot reject into this chain. The `cancelled` guards are kept in both stages, so a
  superseded load sets no state.
- The test "a throw while building the sorting shows failed, not loading forever" injects the throw through
  the `createSorting` spy with `mockImplementationOnce`, waits for `status: 'failed'` and checks the warning
  text. Before the fix the throw was an unhandled rejection with no state change, so the test would fail by
  time-out. The single-use mock is consumed by the one load in the non-strict tree, and it is the last test in the
  file, so it does not leak into others.

No critical issues and no new defects in the changed code. The four carried-forward items are still present in
the current code, and I added one low-severity note about the revive contract (IN-07).

## Info

### IN-01: Duplicate disposal of the same store (necessity)

**File:** `app/src/app/set/[setNum].tsx:126` and `app/src/sorting/useSortingSet.ts:106-109`
**Category:** necessity
**Issue:** After 03-07, `useSortingSet` owns the store's lifetime and disposes it when the load is replaced or the
hook unmounts. The screen still has `useEffect(() => () => store.dispose(), [store])`. The screen is a child of the
hook's consumer, and `store` changes only when the hook builds a new one, so every disposal the screen effect
performs is already performed by the hook effect (a second `dispose()` of a disposed store does nothing). The
duplicate leaves two places that look like the owner.
**Fix:** Remove the screen's effect so that the hook is the single owner. If the screen is meant to be reusable
with any store, say so in a comment and drop the hook's effect instead.

### IN-02: Unreachable `failed` branch for "set and parts present but no sorting" (necessity)

**File:** `app/src/sorting/useSortingSet.ts:137`
**Category:** necessity
**Issue:** `if (!answered.sorting) return { status: 'failed' }` follows the checks `!set` (missing), `parts.length === 0`
(empty) and `answered.error` (failed). The load effect builds `sorting` exactly when `set && parts.length > 0`
(line 69-80), and the error path is the only one that sets `sorting: null` together with `error: true`. At line 137
the state "set present, parts present, sorting null, no error" therefore cannot occur in this module, and the branch
exists only to satisfy the `Loaded.sorting` type. This is a judgment call, not a defect.
**Fix:** Encode the invariant in the type. For example, make `Loaded` a discriminated union
(`{ kind: 'ready'; sorting: Sorting; ... } | { kind: 'empty'|'missing'|'error' }`), so that the branch disappears
and the `.catch` is the only failure route.

### IN-03: A stalled catalog still holds the screen on "loading" for up to 10 s

**File:** `app/src/catalog/loadCatalog.ts:9-22`, `app/src/sorting/useSortingSet.ts:62-64`
**Issue:** The set's parts are already on the device and the catalog supplies only names and ordering (the screen
has a no-catalog fallback). The load still waits on `loadCatalog(catalog)` inside `Promise.all`, so with nothing
cached and a connection that stalls instead of failing, the user sees a spinner for the whole
`CATALOG_TIMEOUT_MS`. Offline (an immediate rejection) is not affected. The e2e allows 15 s for this. WR-01 is
fixed in the sense that the wait is bounded, but not in the sense that a stalled network does not delay counting.
**Fix:** Optional: open the set with `catalog: null` and apply the catalog when it arrives, or lower the deadline
for this call path.

### IN-04: Over-long, badly wrapped doc comment

**File:** `app/src/sorting/useSortingSet.ts:41-45`
**Issue:** The 03-07 edit appended to the JSDoc line so that it runs to about 190 characters and splits a sentence
mid-way (`... screen goes away). \`setNum\` null (an invalid route parameter) is 'missing'. A result for another set number`).
The same happened to the SortingGrid.tsx block comment at lines 81-85. Prettier does not rewrap comments, so
both stay unreadable.
**Fix:** Rewrap the two comments at 100 columns.

### IN-07: Reviving a disposed store is a side effect of two unrelated setters

**File:** `app/src/sorting/store.ts:334-337`, `store.ts:359-362`, contract at `store.ts:61-66`
**Issue:** The fix for WR-01 makes `setActivePile()` and `setReducedMotion()` clear `disposed`. That keeps the
StrictMode remount working, but the "live again" rule is now implicit: it depends on the screen happening to call
one of those two setters on every mount. Revival also does not re-arm the move timer for parts that became
pending while the store was disposed. Today this is unreachable, because the StrictMode remount is synchronous, so
no write result can land between the dispose and the revive, and a real unmount builds a new store on the next
visit. If a later change keeps a store across a longer unmount, parts could sit in `pending` with no timer until the
next tap or pile change. This is a robustness note, not a current defect. (The id IN-07 is used because IN-05 and
IN-06 are already recorded as deferred.)
**Fix:** Optional: expose an explicit `resume()` that clears the flag and re-arms the timer when `pending` is
non-empty, and call it from the screen's mount effect. Otherwise leave the comment at `store.ts:61-66` as the
documented contract.

---

_Reviewed: 2026-11-30T12:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
