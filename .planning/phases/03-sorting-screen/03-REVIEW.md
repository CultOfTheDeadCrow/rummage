---
phase: 03-sorting-screen
reviewed: 2026-11-29T21:30:00Z
depth: standard
files_reviewed: 21
files_reviewed_list:
  - app/e2e/catalog-stall.spec.ts
  - app/e2e/save-failure.spec.ts
  - app/e2e/stepper-fit.spec.ts
  - app/src/app/set/[setNum].tsx
  - app/src/catalog/__tests__/catalog.test.ts
  - app/src/catalog/fetchJson.ts
  - app/src/catalog/loadCatalog.ts
  - app/src/components/FooterBar.tsx
  - app/src/components/SortingGrid.tsx
  - app/src/components/Stepper.tsx
  - app/src/components/__tests__/gridLayout.test.tsx
  - app/src/components/__tests__/stepper.test.tsx
  - app/src/sorting/__tests__/flatten.test.ts
  - app/src/sorting/__tests__/scrollRetry.test.ts
  - app/src/sorting/__tests__/store.test.ts
  - app/src/sorting/__tests__/useSortingSet.test.tsx
  - app/src/sorting/flatten.ts
  - app/src/sorting/scrollRetry.ts
  - app/src/sorting/store.ts
  - app/src/sorting/useSortingSet.ts
  - app/src/sorting/writeQueue.ts
findings:
  critical: 0
  warning: 2
  info: 4
  total: 6
  necessity: 2
status: issues_found
---

# Phase 3: Code Review Report

**Reviewed:** 2026-11-29T21:30:00Z
**Depth:** standard (incremental re-review of the 03-07..03-10 gap-closure changes)
**Files Reviewed:** 21
**Status:** issues_found

## Summary

I re-reviewed the diff `98da672..HEAD` and traced each previous fix through the code. The full jest suite
(20 suites, 459 tests), `eslint src e2e` and `tsc --noEmit` all pass. The e2e specs were read, not run.

Confirmed fixed, with no regression found:

- **CR-01 (write queue).** `writeQueue.ts` now keeps one `Entry` per failed change. A replay removes only its
  own entry on success and keeps it on failure. A fresh stored write removes only the same key's entries that are
  not being replayed. A second `retry()` skips entries already `replaying`. `failures()` returns a snapshot that
  is replaced only when the list changes, so `useSyncExternalStore` stays stable. I walked through these cases
  and found no loss: a failure followed by drops, a replay that fails again, a new write in flight during
  a replay, and a retry that finds nothing left to do.
- **WR-01 (catalog stall).** `fetchJson` races the download against a deadline and aborts the request on
  timeout. The late rejection of the aborted `download` is handled by `Promise.race`, so there is no unhandled
  rejection. The timer is always cleared in `finally`.
- **WR-02 (pending part with no timer).** `startMoveTimerIfIdle` arms the pause only when none is running,
  so it never postpones one that the user's taps started. `place()` now also clears `leaving` for a key that stops
  waiting.
- **WR-03 (safe-area padding).** `gridSidePadding` is the single source of the padding that is applied in
  the grid, the banner and the footer, and it is the same amount `contentWidthFor` subtracts. `space.xxl` is 16, so
  the arithmetic matches the old hard-coded 16.
- **WR-04 (store built in a memo).** `createSorting` now runs once per load inside the effect, and `base` is a
  pure mapping. `progress` was added to the effect deps. `RepositoriesProvider` hands out a stable object, so
  the extra dependency does not cause reloads.
- **IN-04 (scroll retry).** `createScrollRetry` clamps the index to the row count, retries once per
  `reset()`, and does nothing for an empty list. `reset()` runs before each anchor restore.
- **Stepper (Deviation 6).** The stacked layout keeps 44 px targets, the labels, and the `aria-*` attributes.
  Neither the count nor the status line is ellipsised.

No critical issues. The remaining findings are lifecycle and robustness gaps introduced or left open by the
new code.

## Warnings

### WR-01: A late write result re-arms the move timer on a disposed store

**File:** `app/src/sorting/store.ts:225-229` (called from `settle` at 311-316 and `revert` at 318-323; contract at `store.ts:61`)
**Issue:** `dispose()` is documented as "Cancels the timers", and it is called when the screen unmounts or a
different set loads. The write queue is not disposed with it, so writes still in flight finish afterwards.
`settle`/`revert` now call `startMoveTimerIfIdle`. After `dispose()` clears the timers, `activePile` is still set
and `pending` may still be non-empty (for example after a failed write in the open pile). The guard
`pending.size === 0 || moveTimer !== null || fadeTimer !== null` then passes and `armMoveTimer()` starts a fresh
1,000 ms timer plus a 150 ms fade on a store nobody uses. Before 03-07 nothing could arm a timer from a
background result, so this is new. The effect is a leaked timer that touches a dead store. It also keeps
Jest fake-timer tests from settling cleanly and can hold a worker open.
**Fix:** Give the store a disposed flag that blocks arming, while keeping the "store stays usable" behaviour for
the StrictMode remount:
```ts
let disposed = false;
function startMoveTimerIfIdle(key: string): void {
  if (disposed) return;
  ...
}
// in dispose(): disposed = true; stopLeaving(); clearTimers();
// in setActivePile()/setReducedMotion(): disposed = false
```
Alternatively, stop the queue's callbacks from reaching the store after the visit ends. For example,
`createSorting` could expose a `dispose()` that sets a flag checked in `onSettled`/`onFailed`.

### WR-02: A throw inside the load's success callback leaves the screen on "loading" forever

**File:** `app/src/sorting/useSortingSet.ts:62-101`
**Issue:** `Promise.all(...).then(onFulfilled, onRejected)` passes the failure handler as the second argument
of the same `.then`. A throw inside `onFulfilled` is not routed to `onRejected`. The WR-04 fix moved
`createSorting(...)` (and `setLoaded`) into `onFulfilled`. Before, a throw there happened during render and
reached an error boundary. Now it becomes an unhandled promise rejection and `loaded` is never set, so the
sorting screen shows its loading state permanently with no message. `createSortingStore` does not throw for any
input I could construct, so the trigger is a future bug or malformed stored rows. The failure mode is a silent
permanent spinner, and the handler that was written for exactly this case (`status: 'failed'`) is skipped.
**Fix:** Use a trailing `.catch` so that both stages reach the same handler:
```ts
Promise.all([...])
  .then(([set, parts, cached, hideFound]) => {
    if (cancelled) return;
    const built = set && parts.length > 0 ? createSorting(parts, apply) : null;
    setLoaded({ setNum, set, parts, catalog: cached, hideFound, sorting: built });
  })
  .catch((e: unknown) => { /* the existing 'failed' branch */ });
```

## Info

### IN-01: Duplicate disposal of the same store (necessity)

**File:** `app/src/app/set/[setNum].tsx:126` and `app/src/sorting/useSortingSet.ts:109-113`
**Category:** necessity
**Issue:** After 03-07, `useSortingSet` owns the store's lifetime and disposes it when the load is replaced or the
hook unmounts. The screen still has `useEffect(() => () => store.dispose(), [store])`. The screen is a child of the
hook's consumer, and `store` changes only when the hook builds a new one, so every disposal the screen effect
performs is already performed by the hook effect (a second `dispose()` of a disposed store does nothing). The
duplicate leaves two places that look like the owner.
**Fix:** Remove the screen's effect so that the hook is the single owner. If the screen is meant to be reusable
with any store, say so in a comment and drop the hook's effect instead.

### IN-02: Unreachable `failed` branch for "set and parts present but no sorting" (necessity)

**File:** `app/src/sorting/useSortingSet.ts:141`
**Category:** necessity
**Issue:** `if (!answered.sorting) return { status: 'failed' }` follows the checks `!set` (missing), `parts.length === 0`
(empty) and `answered.error` (failed). The load effect builds `sorting` exactly when `set && parts.length > 0`
(line 72-83), and the error path is the only one that sets `sorting: null` together with `error: true`. At line 141
the state "set present, parts present, sorting null, no error" therefore cannot occur in this module, and the branch
exists only to satisfy the `Loaded.sorting` type. This is a judgment call, not a defect.
**Fix:** Encode the invariant in the type. For example, make `Loaded` a discriminated union
(`{ kind: 'ready'; sorting: Sorting; ... } | { kind: 'empty'|'missing'|'error' }`), so that the branch disappears
and WR-02's `.catch` is the only failure route.

### IN-03: A stalled catalog still holds the screen on "loading" for up to 10 s

**File:** `app/src/catalog/loadCatalog.ts:9-22`, `app/src/sorting/useSortingSet.ts:62-67`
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

---

_Reviewed: 2026-11-29T21:30:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
