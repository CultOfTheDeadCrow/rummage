---
phase: 03-sorting-screen
plan: 02
subsystem: sorting-screen
tags: [dexie, indexeddb, react-native-web, flatlist, optimistic-ui, write-queue, jest, playwright]

requires:
  - phase: 03-sorting-screen
    provides: "Dexie schema v2 (change_log store, piles), catalog cache and lookup, pile rules, theme tokens (03-01)"
provides:
  - "progress.applyChange / listChanges on the Dexie and memory engines: one transaction for part, set total, pile total, updatedAt, history entry and prune to 10"
  - "SortingStore (optimistic per-key counts, live set and pile totals) and a per-part serial write queue with revert, failure list, ordered retry and stored-write subscription"
  - "columnsFor / contentWidthFor / compareParts / flatten (first version) and the useSortingSet hook"
  - "SortingGrid (virtualised FlatList, windowSize 7), PartTile, Stepper, PartImage, Banner and the new set screen replacing the placeholder"
  - "Dev-only sample images behind EXPO_PUBLIC_DEV_IMAGES=1, folded away in a normal export"
affects: [03-03, 03-04, 03-05, 03-06]

actuals:
  tokens: 27000
  tasks: 3
  commits: 6
plan_head_before: ec6dca1d227ba1bce4f50494fbf1047acad87fee
plan_head_after: 3463f89f3150a3018db900749f99845ca211af95

tech-stack:
  added: []
  patterns:
    - "External per-key store with useSyncExternalStore: a tap re-renders one tile and the totals subscribers, never the grid"
    - "Per-part promise-chain write queue; a failure reverts the shown count to the last stored one, drops later queued writes for that part and keeps them in an ordered failure list"
    - "Shared applyChange rules (data/changes.ts) used by both engines so they cannot drift"
    - "Build-time dev flag folded by the bundler, proven by grepping a normal and a flagged export"

key-files:
  created:
    - app/src/data/changes.ts
    - app/src/sorting/store.ts
    - app/src/sorting/writeQueue.ts
    - app/src/sorting/createSorting.ts
    - app/src/sorting/flatten.ts
    - app/src/sorting/useSortingSet.ts
    - app/src/sorting/devImages.ts
    - app/src/components/SortingGrid.tsx
    - app/src/components/PartTile.tsx
    - app/src/components/Stepper.tsx
    - app/src/components/PartImage.tsx
    - app/src/components/Banner.tsx
    - app/src/sorting/__tests__/store.test.ts
    - app/src/sorting/__tests__/flatten.test.ts
    - app/src/components/__tests__/stepper.test.tsx
    - app/e2e/helpers.ts
    - app/e2e/sorting.spec.ts
  modified:
    - app/src/app/set/[setNum].tsx
    - app/src/data/types.ts
    - app/src/data/repositories.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/spike/bench.ts
    - app/src/components/Icon.tsx
    - app/e2e/sets-list.spec.ts
    - .planning/phases/03-sorting-screen/03-UI-SPEC.md

key-decisions:
  - "The write queue lives behind createSorting(parts, apply), the one place store, queue and tap actions are wired; the hook and the tests both use it, so the tests exercise the real wiring"
  - "Retry re-applies failed changes through the store (a queue `reapply` option), so the shown count and the queued writes stay consistent; the failure list stays on screen until a write succeeds or a replayed write fails again"
  - "Every write dropped behind a failed one also triggers a revert, so the screen can never keep an optimistic count for a change that was recorded as failed"
  - "applyChange validation and the clamp live in data/changes.ts (assertChange, nextCount) shared by both engines"
  - "The pile heading, rail and Next button are not in this plan: the screen opens on initialPile() and does not remember the pile (plan 03-04)"

patterns-established:
  - "e2e tests that reload after a tap wait for the write with expect.poll over readStoredCount (reads IndexedDB directly) instead of racing the write queue"
  - "Hidden-from-assistive-tech nodes (PartImage) are queried with includeHiddenElements in Jest"

requirements-completed: [SORT-05, SORT-10, SORT-01, SORT-08, SORT-09]

coverage:
  - id: D1
    description: "applyChange / listChanges on both engines: clamped step, fill and undo; one transaction for part, set total, pile total, updatedAt, history entry and prune to 10; null for unknown set or part; RangeError for bad deltas before storage"
    requirement: SORT-05
    verification:
      - kind: unit
        ref: "app/src/data/contract/cases.ts (5 applyChange cases) via memory and Dexie in Jest"
        status: pass
      - kind: e2e
        ref: "app/e2e/spike.spec.ts#dexie passes every repository contract case in a real browser"
        status: pass
    human_judgment: false
  - id: D2
    description: "Optimistic store and per-part serial write queue: ten taps in one tick show 10 at once and are written in order; a failed write reverts, drops later writes, lists them and retries once in order; any success clears the list; other parts keep writing"
    requirement: SORT-05
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/store.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "A set opens on its first pile as tiles; a tap on + updates tile and header sub line at once and is stored; ten unawaited clicks give 10 / 29 in storage and after a reload"
    requirement: SORT-01
    verification:
      - kind: e2e
        ref: "app/e2e/sorting.spec.ts (both cases)"
        status: pass
      - kind: e2e
        ref: "app/e2e/sets-list.spec.ts#tapping a card opens the set screen and Back returns to the Sets tab"
        status: pass
    human_judgment: false
  - id: D4
    description: "Stepper contract: exact UI-SPEC labels, disabled states at 0 and at required, 44 px targets, thousands grouping, fill never resets, web touch-action and user-select, count value text, polite status line"
    requirement: SORT-10
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/stepper.test.tsx#Stepper"
        status: pass
    human_judgment: false
  - id: D5
    description: "Column count formula at the UI-SPEC widths (including the .5 boundary), content width with side rail and insets, flatten chunking and part ordering"
    requirement: SORT-08
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/flatten.test.ts"
        status: pass
    human_judgment: false
  - id: D6
    description: "Virtualised grid: FlatList with windowSize 7 and initialNumToRender 8, tiles subscribed to their own count; tap write stays inside the 32 ms p95 desktop guard with applyChange"
    requirement: SORT-09
    verification:
      - kind: e2e
        ref: "app/e2e/perf-guard.spec.ts#tap p95 stays under 32 ms and the 1,500-row load under 600 ms"
        status: pass
    human_judgment: true
    rationale: "Smooth scrolling of the largest pile and a tap under 16 ms on a mid-range iPhone in Safari need the on-device check planned for the end of the phase (UI-SPEC backstop rows)"
  - id: D7
    description: "Part image placeholder in production (no Image element, no request), dev-only sample images and load-error fallback, never a Rebrickable CDN request"
    requirement: SORT-05
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/stepper.test.tsx#PartImage and #devImageUri"
        status: pass
      - kind: other
        ref: "normal export has no 'rummage-dev-sample'; EXPO_PUBLIC_DEV_IMAGES=1 export has it; grep cdn.rebrickable.com app/src = 0"
        status: pass
    human_judgment: false
  - id: D8
    description: "Visual checks at narrow widths: tile text wrapping with long colour names and part numbers at 320 px, and the save-failure banner wrapping at 320 px without covering a tile"
    verification: []
    human_judgment: true
    rationale: "UI-SPEC S3 long-text and S7 overflow are backstop rows that need a visual check; the save-failure banner itself is covered by the queue unit tests but its on-screen layout was not rendered in a failing state"

duration: 75min
completed: 2026-11-29
status: complete
---

# Phase 3 Plan 02: Sorting screen end-to-end tap Summary

**Opening a set shows one colour pile as a virtualised grid of part tiles whose steppers count at once from an optimistic per-key store, store every step with its history entry in one Dexie transaction through a per-part serial write queue, and never show a count that is not stored (a failed write reverts and offers a retry).**

## Performance

- **Duration:** about 75 min (six Playwright runs of about 2.5 min each are most of it)
- **Started:** 2026-11-29T11:00:00Z (approximate)
- **Completed:** 2026-11-29T12:16:00Z
- **Tasks:** 3 (one tracer, two TDD)
- **Files modified:** 27 (17 created, 10 modified)

## Accomplishments

- `progress.applyChange` and `listChanges` on both engines. One Dexie transaction over `set_parts`, `sets` and `change_log` writes the part count, `partsFound`, the family's pile, `updatedAt`, the history entry and the prune to the newest 10 entries. The clamp and validation are shared in `data/changes.ts`. Five contract cases pass on memory, on Dexie in Jest and on Dexie in real Chromium (`/spike`).
- `SortingStore`: per-key counts with `useSyncExternalStore`-friendly subscriptions, live set and pile totals kept in step without a rescan, `step`/`fill`/`undo` that always read the latest shown value. A plain tap notifies one key and the totals only.
- `createWriteQueue`: one promise chain per part (tap order), revert on failure, later writes of that part dropped into an ordered failure list, one ordered `retry()`, any later success clears the list, `subscribeStored` for the history sheet of plan 03-05.
- The set screen: header with the existing Back, set name, live sub line (`1403-1 · 2 parts still to find`), the pile chosen by `initialPile`, loading, missing, failed and empty states, and the `Couldn't save. Tap to retry.` banner in the layout flow below the grid.
- `SortingGrid` (`FlatList`, `windowSize` 7), memoised `PartTile`, `Stepper` with the UI-SPEC labels and 44 px targets, `PartImage` placeholder, `Banner` with both tones.
- `bench.ts` and therefore `perf-guard.spec.ts` now measure `applyChange` (tap and burst) with the limits unchanged; the guard still passes.
- Dev-only sample images: `EXPO_PUBLIC_DEV_IMAGES=1` gives about one part in three an inline SVG, the rest use their (unserved) `imgUrl` to exercise the error fallback. A normal export contains no sample code (grep of `app/dist` is empty); the flagged export contains it.

## Task Commits

1. **Task 1: End-to-end tap (tracer)** - `f865585` (feat)
2. **Task 2:** `4e958c8` (refactor: `createSorting` wiring and the queue API) - `f28e699` (test, RED) - `54c973b` (feat, GREEN)
3. **Task 3:** `c2a7b9c` (test, RED, with placeholder-only stubs) - `3463f89` (feat, GREEN)

**Plan metadata:** the SUMMARY commit follows (docs: complete plan). STATE.md and ROADMAP.md are not touched; the orchestrator owns them.

## Tracer feedback gate

After Task 1 the tracer `<verify>` (typecheck, `export:test`, sorting, sets-list and upgrade e2e) passed end to end and the full Jest suite was green. It carries only `<automated>` checks and `human_verify_mode` is `end-of-phase`, so expansion continued without a checkpoint.

## TDD notes

- Task 1 is a tracer and implemented the behaviour first, as the plan orders it. In Task 2 the store tests and the `applyChange` contract cases therefore passed on first run (not RED by construction); the four write-queue failure and retry tests were RED and failed on the planned assertions (`failures()` was empty, `retry()` did nothing), then went GREEN in `54c973b`.
- Task 3: RED was 5 failing target tests (`user-select`/`touch-action` style, `accessibilityValue` and `aria-valuetext`, polite status line, the dev-flag image path, the sample SVG) failing on their planned assertions, with `devImages.ts` and `PartImage.tsx` as placeholder-only stubs so the files load. The Stepper, `columnsFor`, `flatten` and `compareParts` cases that describe the tracer's behaviour passed on first run. One RED run also showed two test bugs (hidden nodes in RNTL queries, a wrong expected order for same-part colours), fixed before the RED commit so the committed RED fails only for the intended reasons.
- The `tdd-red-evidence` classifier was not run: this is an `execute` plan with `tdd="true"` tasks and `workflow.tdd_mode` is not enabled; the semantic assessment above is the RED record.

## Files Created/Modified

See `key-files`. Notable: `app/src/data/changes.ts` (shared applyChange rules), `app/src/sorting/createSorting.ts` (wiring), `app/src/sorting/writeQueue.ts` (failure list and retry), `app/src/app/set/[setNum].tsx` (the screen), `app/e2e/helpers.ts` (`addSetFromSearch`, `openSetCard`, `readStoredCount`).

## Decisions Made

See `key-decisions`. In short: one wiring function for store, queue and actions; retry goes back through the store; every dropped write reverts the screen; shared engine rules in one file.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug in the plan's e2e expectation] "reload: still 1 / 1" cannot hold for Racing Leopard**
- **Found during:** Task 1 (sorting.spec.ts, case a)
- **Issue:** After the tap the Yellows and tans pile has nothing left, and no pile is remembered until plan 03-04, so a reload opens the pile with the most parts left (Blues). The completed tile is no longer on screen, although the count was stored (the IndexedDB dump showed the part row, set row and `change_log` entry).
- **Fix:** Case (a) now waits for the stored count with `expect.poll(readStoredCount)`, reloads, and asserts the sub line `1403-1 · 2 parts still to find` plus the stored count. Case (b) keeps the plan's `10 / 29` after reload because Blacks stays the largest pile.
- **Files modified:** `app/e2e/sorting.spec.ts`, `app/e2e/helpers.ts`
- **Committed in:** `f865585`

**2. [Rule 1 - Race in the test] Reload straight after the optimistic count shows races the background write**
- **Found during:** Task 1 (case b failed once the pile no longer shows the count was fixed)
- **Issue:** The count shows at once, so `expect(...).toBeVisible()` passes before the ten writes land; an immediate reload can abort them.
- **Fix:** `readStoredCount(page, setNum, partNum, colorId)` reads the part row directly from IndexedDB and the tests poll it before reloading.
- **Files modified:** `app/e2e/helpers.ts`, `app/e2e/sorting.spec.ts`
- **Committed in:** `f865585`

**3. [Rule 3 - Blocking] Two files beyond the plan's list**
- **Issue:** the applyChange rules would otherwise be copied into both engines, and the tests need the same store/queue/actions wiring the hook uses.
- **Fix:** `app/src/data/changes.ts` (`assertChange`, `nextCount`, `toEntryWithoutId`) and `app/src/sorting/createSorting.ts` (`createSorting`, `SortingActions`). `SortingActions` is exported from `createSorting.ts`, not from `useSortingSet.ts`.
- **Committed in:** `f865585`, `4e958c8`

**4. [Rule 2 - Missing critical] Failure logging and a revert for every dropped write**
- **Found during:** Task 2
- **Issue:** a swallowed write error would leave no trace for debugging, and a tap made after a failure but before the failed writes drained could leave an optimistic count on screen for a change recorded as failed.
- **Fix:** the queue `console.warn`s the error (never the key or data) and calls `onFailed` for each dropped write, so the shown count always returns to the stored one.
- **Committed in:** `54c973b`

**5. [Rule 2 - Missing critical] Empty retry**
- **Issue:** if every failed change no longer changes anything, the failure list would stay with nothing to replay.
- **Fix:** `retry()` clears the list in that case.
- **Committed in:** `54c973b`

---

**Total deviations:** 5 auto-fixed (2 Rule 1, 1 Rule 3, 2 Rule 2)
**Impact on plan:** no scope change. The plan's reload assertion for case (a) is replaced by a stronger storage-level assertion.

## Issues Encountered

- `app/node_modules` was absent in the worktree: `npm --prefix app ci` from the committed lockfile, no package added or changed. The 03-01 Jest `moduleNameMapper` is kept.
- The ESLint rule `expo/no-dynamic-env-var` rejects `process.env[FLAG]`, so the dev-image tests set `process.env.EXPO_PUBLIC_DEV_IMAGES` directly.
- A part image `View` is `aria-hidden` by design, so RNTL queries need `includeHiddenElements`.
- Dead-code folding of the dev flag worked on the first try, so the conditional-`require` fallback of Task 3 step 6 was not needed.

## Verification Results

- `npm --prefix app run lint`, `npm --prefix app run typecheck`, `npm --prefix app test` (286 tests, 11 suites) pass.
- `RUMMAGE_DATA=fixture npm --prefix app run export:test`, then the whole Playwright suite: 37 passed, including `sorting.spec.ts` (2), `sets-list.spec.ts`, `upgrade.spec.ts`, `spike.spec.ts` (the new contract cases in Chromium) and `perf-guard.spec.ts` with its unchanged limits.
- Acceptance greps: `windowSize` in `SortingGrid.tsx` 2, `applyChange` in `repositories.ts` 1 and in `bench.ts` 4, the placeholder sentence 0, "A–Z by name" in the UI-SPEC 0, `Couldn't save. Tap to retry.` in the screen 1, `cdn.rebrickable.com` in `app/src` 0 files.
- Dev-image guard: the normal export has no `rummage-dev-sample`; the `EXPO_PUBLIC_DEV_IMAGES=1` export has it.

## Known Stubs

None. The part-number placeholder in `PartImage` is the intended production behaviour in this phase (D-17).

## Threat Flags

None. No new endpoint, auth path or trust boundary: the only new surface is the dev-flagged inline SVG data URI, which is built from a shape-checked six-digit swatch colour (`swatchColor`) and is absent from production builds.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 03-03 can extend `flatten` through the same `FlattenOptions` (`hideFound`, `pendingIds`, headings and the Found section are rendered by `SortingGrid` already for the row kinds that exist) and add the move timer in the store.
- Plan 03-04 needs `setCurrentPile` (the screen does not remember the pile yet, which is why a finished pile is not shown after a reload) and the pile heading, rail and footer.
- Plan 03-05 can read `progress.listChanges` and subscribe to `queue.subscribeStored` for refreshing the sheet, and uses `store.undo`.
- Human checks pending for the end of the phase: tap under 16 ms and scroll smoothness on the iPhone, long text at 320 px, the failure banner at a narrow width (UI-SPEC backstop rows). `-webkit-touch-callout: none` is not set (react-native-web does not emit it; the UI-SPEC lists it, the plan did not ask for it, and it needs the global web stylesheet of a later plan).
- Product note for the device checks: a page reload or app close within a few milliseconds of a tap can abort the background write; the e2e waits for storage before reloading. Worth confirming on the iPhone that an immediate close does not lose the last tap.

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*

## Self-Check: PASSED

All created files exist and all six task commits are ancestors of HEAD (verified below the write).
