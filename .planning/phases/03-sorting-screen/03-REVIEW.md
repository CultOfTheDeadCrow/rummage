---
phase: 03-sorting-screen
reviewed: 2026-11-29T00:00:00Z
depth: standard
files_reviewed: 73
files_reviewed_list:
  - app/e2e/a11y.spec.ts
  - app/e2e/big-pile.spec.ts
  - app/e2e/helpers.ts
  - app/e2e/history.spec.ts
  - app/e2e/layout.spec.ts
  - app/e2e/piles.spec.ts
  - app/e2e/sets-list.spec.ts
  - app/e2e/sorting.spec.ts
  - app/e2e/synthetic.ts
  - app/e2e/upgrade.spec.ts
  - app/package.json
  - app/src/app/(tabs)/index.tsx
  - app/src/app/_layout.tsx
  - app/src/app/add.tsx
  - app/src/app/set/[setNum].tsx
  - app/src/catalog/__tests__/catalog.test.ts
  - app/src/catalog/guards.ts
  - app/src/catalog/loadCatalog.ts
  - app/src/components/AppText.tsx
  - app/src/components/BackButton.tsx
  - app/src/components/Banner.tsx
  - app/src/components/FooterBar.tsx
  - app/src/components/Icon.tsx
  - app/src/components/PartImage.tsx
  - app/src/components/PartTile.tsx
  - app/src/components/PileChip.tsx
  - app/src/components/PileHeader.tsx
  - app/src/components/PileRail.tsx
  - app/src/components/PrimaryButton.tsx
  - app/src/components/ProgressRing.tsx
  - app/src/components/RecentChangesSheet.tsx
  - app/src/components/SetCard.tsx
  - app/src/components/SetsList.tsx
  - app/src/components/SortingGrid.tsx
  - app/src/components/SortingHeader.tsx
  - app/src/components/Stepper.tsx
  - app/src/components/SwitchRow.tsx
  - app/src/components/WebGlobalStyles.d.ts
  - app/src/components/WebGlobalStyles.native.tsx
  - app/src/components/WebGlobalStyles.web.tsx
  - app/src/components/__tests__/components.test.tsx
  - app/src/components/__tests__/pileView.test.tsx
  - app/src/components/__tests__/rail.test.tsx
  - app/src/components/__tests__/recentChanges.test.tsx
  - app/src/components/__tests__/stepper.test.tsx
  - app/src/components/focusNode.ts
  - app/src/data/changes.ts
  - app/src/data/contract/cases.ts
  - app/src/data/engines/dexie/DexieEngine.ts
  - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
  - app/src/data/engines/dexie/schema.ts
  - app/src/data/fromSetFile.ts
  - app/src/data/memory/MemoryRepositories.ts
  - app/src/data/repositories.ts
  - app/src/data/types.ts
  - app/src/sorting/__tests__/cardState.test.ts
  - app/src/sorting/__tests__/flatten.test.ts
  - app/src/sorting/__tests__/history.test.ts
  - app/src/sorting/__tests__/piles.test.ts
  - app/src/sorting/__tests__/store.test.ts
  - app/src/sorting/catalogLookup.ts
  - app/src/sorting/createSorting.ts
  - app/src/sorting/devImages.ts
  - app/src/sorting/flatten.ts
  - app/src/sorting/history.ts
  - app/src/sorting/piles.ts
  - app/src/sorting/store.ts
  - app/src/sorting/useReducedMotion.ts
  - app/src/sorting/useSortingSet.ts
  - app/src/sorting/writeQueue.ts
  - app/src/spike/bench.ts
  - app/src/theme/swatch.ts
  - app/src/theme/tokens.ts
findings:
  critical: 1
  warning: 4
  info: 6
  total: 11
  necessity: 0
status: issues_found
---

# Phase 3: Code Review Report

**Reviewed:** 2026-11-29
**Depth:** standard
**Files Reviewed:** 73
**Status:** issues_found

## Summary

Reviewed the sorting store, write queue, Dexie and memory repositories, the pile-view components, the
set screen and the Sets/Add screens, plus the catalog loader. The tap path itself is sound: the shown
count is applied synchronously, writes are chained per part, and the Dexie `applyChange` writes the
part row, set totals, pile totals and history entry in one transaction with clamping. The input
guards for downloaded JSON are strict, and the dev-image SVG only interpolates a sanitised hex colour.

The main concern is in the failure path of the write queue, which is the code that is supposed to
guarantee "never loses a count": one successful write for any key wipes the whole failure list, so a
failed change can be silently dropped, including in the middle of a retry. Beyond that, an unbounded
network wait can block the sorting screen from opening, a placement edge case leaves a part in the
wrong section, and the landscape safe-area inset is subtracted from the grid width but never applied
as padding. Necessity (category 4): no findings. `necessity-review.md` was read; the guards that looked
redundant (the `isLostConnection` retry, the `setFound` fallback recompute) defend real states.

External reviewer evidence and structural (fallow) findings: none were provided.

## Critical Issues

### CR-01: A successful write for any key clears the whole failure list, so failed changes are lost without a retry

**File:** `app/src/sorting/writeQueue.ts:94-97` (also `:120-136`)
**Issue:** On every success the queue does `replaced = false; if (failed.length > 0) setFailures([])`.
The failure list is global to the set, but a success is per key. Sequence: part A's write fails, so A is
reverted on screen and `failed = [A1]`, and the "Couldn't save. Tap to retry." banner shows. The user
then taps part B (or any other part) and B's write succeeds. `failed` is cleared. The banner vanishes and
A's change is gone for good: the screen shows A's old count, and nothing can replay it.

The same happens inside one `retry()`. With failures `[A1, B1]` on different keys, `retry()` re-enqueues
both. If A1 fails again (`recordFailure` starts a fresh list `[A1]`) and B1 then succeeds, the success
branch clears the list, so A1's second failure is erased, with no banner and no data. The docstring
(`"stays until a write succeeds (it then clears)"`) describes this as intended, but the intent
contradicts the core value (a count is never silently lost) and the per-key design above it.
**Fix:** Clear only the failures that this success resolves, for example the entries of the same key
that were already replayed, and keep the rest.
```ts
} else {
  // A success only resolves failures of its own key (they were replayed ahead of it in order).
  if (failed.some((f) => f.key === key)) {
    setFailures(failed.filter((f) => f.key !== key));
  }
  options.onSettled(key, result.found, idle);
  ...
}
```
For `retry()`, track the ids of the items being replayed and remove an item from the list only once its
own replay succeeded, instead of using the `replaced` flag. Add a test: fail A, succeed B, assert the
failure for A is still listed.

## Warnings

### WR-01: A hanging catalog fetch keeps the sorting screen on "loading" forever

**File:** `app/src/sorting/useSortingSet.ts:60-65`, `app/src/catalog/fetchJson.ts:20`, `app/src/catalog/loadCatalog.ts:322-330`
**Issue:** `useSortingSet` waits on `Promise.all([getSet, loadParts, loadCatalog(catalog), readHideFound])`.
When no catalog is cached (for example the catalog fetch failed while the set was added), `loadCatalog`
awaits a network fetch. `fetchJson` calls `fetch(url)` with no timeout and no `AbortSignal`. On weak
Wi-Fi, a captive portal or a stalled connection that never rejects, the promise never settles and the
set never opens, although everything needed to count (the parts) is already on the device. This breaks
the "works fully offline" constraint. `add.tsx:261` has the same shape: `await loadCatalog(catalog)`
holds the Add screen on "Adding…" after the set is already stored.
**Fix:** Do not gate the set on the catalog. Load the parts first and let the catalog arrive later
(`catalogLookup(null)` already has safe fallbacks), or add a timeout to `fetchJson`
(`AbortSignal.timeout(10_000)`, mapped to `CatalogError('offline')`) and race the catalog against a short
deadline in `useSortingSet`.

### WR-02: A part moved by a failed write or a settle is left in the wrong section with no timer running

**File:** `app/src/sorting/store.ts:124-137`, `:291-301` (with `place` at `:145-161`)
**Issue:** `step`, `fill` and `undo` call `restartMoveTimer()` after `show()`. `settle()` and `revert()`
call `show()` without it. If a write fails after the move timer has already flushed (the part was
completed and moved to Found), `revert()` brings the count back below `required`. `place()` adds the key
to `pending` because it is incomplete but placed in Found, yet no timer starts. The part stays in the
Found section showing e.g. "3 / 5, 2 to find" until the user next taps in that pile or switches piles.
**Fix:** Start the timer from `show()` when the key is in the active pile and `pending` is non-empty.
For example, call `if (e.part.familyId === activePile && pending.size > 0) restartMoveTimer()` at the end
of `revert()` and of `settle()` (when it changed the shown count).

### WR-03: The landscape safe-area inset is subtracted from the grid width but never applied as padding

**File:** `app/src/sorting/flatten.ts:27-39`, `app/src/components/SortingGrid.tsx:202`
**Issue:** `contentWidthFor` removes `max(0, inset - 16)` for each side from the usable width, but
`SortingGrid` pads its content with a fixed `paddingHorizontal: space.xxl` (16), and neither the grid
nor `pileView` applies the insets. In landscape on a notched iPhone (left inset about 47) the tiles are
narrower by 62 px but still start at x = 16, so the left column sits under the notch and the extra width
is empty on the right. `SortingHeader` does use `Math.max(space.screenX, insets.left, insets.right)`;
the grid and the footer (`FooterBar.tsx:454`) do not.
**Fix:** Pad the grid and footer by `Math.max(space.xxl, insets.left)` and `Math.max(space.xxl, insets.right)`,
so the computed width and the real padding agree. Add a unit test that pairs `contentWidthFor` with the
padding it assumes.

### WR-04: Store, write queue and actions are created inside `useMemo`

**File:** `app/src/sorting/useSortingSet.ts:107-136`
**Issue:** `createSorting(parts, ...)` allocates the store (timers, listeners) and the write queue as a
side effect of a memo. React treats `useMemo` as a cache it may discard. If the memo is recomputed (a
dependency identity change such as `progress`, or React dropping the cache), a second store is built from
the original `parts` snapshot, whose `found` values are stale, while the first store's writes continue.
The screen then shows old counts and the old queue's failure state is orphaned. Under StrictMode two
stores are built per load. Nothing disposes the discarded store.
**Fix:** Build the sorting object once per loaded set in state, in the load effect, or in
`useRef`/`useState(() => ...)` keyed by `answered`, and dispose the previous one on replacement.

## Info

### IN-01: Undo can be applied repeatedly to the same history entry

**File:** `app/src/components/RecentChangesSheet.tsx:79-107`, `app/src/sorting/history.ts:196-204`
**Issue:** `undoChange` only disables Undo when the clamped result equals the current count. An undone
entry stays in the list (the list is re-read from storage, and the old entry is not marked), so pressing
Undo on "+1 Bolt" twice lowers the count by two. Each press adds a new history row, so nothing is
hidden, but it is easy to over-undo.
**Fix:** Track the entry ids already undone in the sheet's state (or record `undoneBy` in the entry) and
disable those rows.

### IN-02: Unused tokens and a duplicated limit

**File:** `app/src/theme/tokens.ts:124-126`, `app/src/components/RecentChangesSheet.tsx:274`
**Issue:** `sorting.historyLimit`, `sorting.tileRowEstimate` and `sorting.headingRowEstimate` have no
readers (confirmed by grep across `src` and `e2e`). `historyLimit` also duplicates `HISTORY_LIMIT` in
`data/repositories.ts`, and the sheet footer hardcodes "last 10 changes".
**Fix:** Delete the unused tokens, and build the sheet copy from `HISTORY_LIMIT`.

### IN-03: Misleading and ineffective render isolation in the rail

**File:** `app/src/components/PileChip.tsx:264-268`, `app/src/components/PileRail.tsx:227-230`
**Issue:** The PileChip comment says a tap "re-renders this chip and no other", but every chip
subscribes to `totalsVersion`, so each count change re-renders all chips. In addition `PileRail` passes a
fresh inline `onLayout` closure to every `memo`ed `PileChip` on each render, so the memo never skips.
**Fix:** Correct the comment, or subscribe per family. Stabilise `onLayout` with a callback that takes
the family id.

### IN-04: Unbounded retry of `scrollToIndex` after a failure

**File:** `app/src/components/SortingGrid.tsx:140-151`
**Issue:** `onScrollToIndexFailed` retries `scrollToIndex` on the next frame, which can fail again and
re-enter the handler indefinitely. If the rows shrink in between, `info.index` can be out of range and
the rAF callback throws.
**Fix:** Retry once, and clamp `index` to `rows.length - 1` (read from a ref).

### IN-05: History timestamp is taken when the write runs, not when the user tapped

**File:** `app/src/sorting/useSortingSet.ts:116-124`
**Issue:** `new Date().toISOString()` is evaluated inside the apply callback, which runs when the
per-key queue reaches the change. A backlog (or a failure and later retry) stamps the entry with a later
time than the tap, and entries across keys can be ordered differently from the taps.
**Fix:** Capture the time in the action (store it on the `Change` or pass it through `enqueue`).

### IN-06: Fixed sleeps and a brittle jest path mapping

**File:** `app/e2e/big-pile.spec.ts:103`, `app/e2e/layout.spec.ts:76,121`, `app/e2e/piles.spec.ts:123`, `app/package.json:55-57`
**Issue:** The e2e specs use `waitForTimeout` (400 ms, 1,500 ms), which is flaky on slow CI and slows the
suite. The jest `moduleNameMapper` points into `node_modules/lucide-react-native/dist/cjs/icons/`, an
internal layout that a minor release (the range is `^1.83.0`) can move.
**Fix:** Replace sleeps with polled assertions on the observable condition (`expect.poll`). Pin the
lucide version or resolve the path through `require.resolve`.

---

_Reviewed: 2026-11-29_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
