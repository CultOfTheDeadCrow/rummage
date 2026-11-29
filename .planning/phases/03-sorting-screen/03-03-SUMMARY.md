---
phase: 03-sorting-screen
plan: 03
subsystem: sorting-screen
tags: [react-native-web, flatlist, placement-model, hide-found, reduced-motion, dexie, jest, playwright]

requires:
  - phase: 03-sorting-screen
    provides: "SortingStore, write queue, SortingGrid, PartTile, useSortingSet, flatten (first version), catalogLookup, theme tokens (03-01, 03-02)"
provides:
  - "ui.getHideFound / setHideFound on the Dexie and memory engines (existing ui_state table, no schema change); the flag never touches the set row or its updatedAt"
  - "Full flatten: category headings by curated sortOrder, a final 'Found (N)' section, hideFound and pendingIds, stable row keys"
  - "Store placement model: pending set, one 1,000 ms move timer restarted by every tap in the active pile, 150 ms leaving fade, flush, structure version"
  - "PileHeader (pile heading, live summary, Hide found switch), SwitchRow (role switch, aria-checked), heading rows at level 3, tile fade, useReducedMotion"
affects: [03-04, 03-05, 03-06]

actuals:
  tokens: 14000
  tasks: 3
  commits: 4
plan_head_before: 3b4ba5a30364da363c4c2ffe4a868107d6901459
plan_head_after: 23dd11de5bd354bbae2793c3e15c16a23e9fad42

tech-stack:
  added: []
  patterns:
    - "Placement model: a part's drawn section changes only at a flush; flatten puts an item in Found when complete !== pendingIds.has(key), so nothing moves under the finger in either direction"
    - "The grid re-flattens on the store's structure version, never on a plain tap"
    - "Optimistic UI preference: the screen value wins for the session, storage happens in the background and a failure is only logged"

key-files:
  created:
    - app/src/components/PileHeader.tsx
    - app/src/components/SwitchRow.tsx
    - app/src/sorting/useReducedMotion.ts
    - app/src/components/__tests__/pileView.test.tsx
  modified:
    - app/src/data/repositories.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/sorting/flatten.ts
    - app/src/sorting/store.ts
    - app/src/sorting/useSortingSet.ts
    - app/src/components/SortingGrid.tsx
    - app/src/components/PartTile.tsx
    - app/src/app/set/[setNum].tsx
    - app/src/sorting/__tests__/flatten.test.ts
    - app/src/sorting/__tests__/store.test.ts
    - app/e2e/sorting.spec.ts
    - app/e2e/helpers.ts

key-decisions:
  - "The Hide found flag and its setter are layered on top of the memoised store in useSortingSet, so toggling the switch never rebuilds the store, queue or actions"
  - "A column-count change flushes pending moves from an effect (one corrective render), a Hide found toggle flushes in its event handler before the value changes"
  - "setActivePile and dispose run in an effect, not in render: they notify subscribers, which React forbids during render"
  - "The first category heading has no top padding (UI-SPEC), including directly below the pile header"
  - "The summary reads 'All <M> parts found' verbatim from the UI-SPEC, also for M = 1"

patterns-established:
  - "A leaving tile is a store state (isLeaving) that notifies only that key; PartTile animates opacity only while it is true and resets to 1 otherwise"
  - "Animated values are created with useState(() => new Animated.Value(...)) where the initial value depends on a prop (the react-hooks/refs lint rule rejects useRef for that)"

requirements-completed: [SORT-04, SORT-06, SORT-09, SORT-10]

coverage:
  - id: D1
    description: "Pile view starts with the pile heading (family name verbatim, level 2), the summary '<N> to find · <M> found' or 'All <M> parts found', and a Hide found switch; the header scrolls with the grid"
    requirement: SORT-04
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/pileView.test.tsx#PileHeader"
        status: pass
      - kind: e2e
        ref: "app/e2e/sorting.spec.ts#the Blacks pile of 4535-1 starts with the category heading of its lowest sort order"
        status: pass
    human_judgment: false
  - id: D2
    description: "Open parts grouped under category headings in curated category order, then size (null last), name, natural part number, colour name, colour id; completed parts in one final 'Found (N)' section; hideFound removes the section; no heading for a category with nothing open; stable row keys"
    requirement: SORT-06
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/flatten.test.ts#flatten headings and rows, #flatten Found section, #flatten keys"
        status: pass
    human_judgment: false
  - id: D3
    description: "Pause-then-move: a completed part stays and shows 'All found' for 1,000 ms after the last tap in the pile, fades 150 ms and moves in one flush; a - within the pause keeps it; a Found tile taken below required moves back only at the next flush; pile change, Hide found toggle and column change apply the move at once; reduced motion moves without the fade"
    requirement: SORT-06
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/store.test.ts#placement and the move timer (14 cases, fake timers)"
        status: pass
      - kind: e2e
        ref: "app/e2e/sorting.spec.ts#a completed part waits, moves into Found (1), and Hide found hides it and is remembered"
        status: pass
    human_judgment: false
  - id: D4
    description: "Hide found stored per set in ui_state, read with the set, never changing updatedAt; remembered across a reload"
    requirement: SORT-06
    verification:
      - kind: unit
        ref: "app/src/data/contract/cases.ts (3 ui cases) via memory and Dexie in Jest"
        status: pass
      - kind: e2e
        ref: "app/e2e/spike.spec.ts#dexie passes every repository contract case in a real browser"
        status: pass
      - kind: e2e
        ref: "app/e2e/sorting.spec.ts (switch aria-checked true, ui_state read from IndexedDB, still checked after reload)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Accessible states: SwitchRow role switch with aria-checked, heading levels 2 and 3, a complete tile always at full opacity (the fade is motion during a move only), reduced-motion hook"
    requirement: SORT-10
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/pileView.test.tsx#SwitchRow, #PartTile motion, #useReducedMotion"
        status: pass
    human_judgment: false
  - id: D6
    description: "Rows are recomputed only on a move, the column count, the switch or the pile, so a plain tap re-renders one tile and the totals; the tap write stays inside the performance guard"
    requirement: SORT-09
    verification:
      - kind: e2e
        ref: "app/e2e/perf-guard.spec.ts#tap p95 stays under 32 ms and the 1,500-row load under 600 ms"
        status: pass
    human_judgment: true
    rationale: "Smooth scrolling and tap latency of the largest pile on a mid-range iPhone in Safari need the on-device check planned for the end of the phase; the animation, tile movement and a switch knob slide are also visual"

duration: 70min
completed: 2026-11-29
status: complete
---

# Phase 3 Plan 03: Pile view with Found section and Hide found Summary

**The pile view now groups open parts under category headings, holds a completed part in place for 1,000 ms after the last tap and then moves it (fading 150 ms, none under reduced motion) into a final "Found (N)" section, and a per-set "Hide found" switch stored in ui_state hides that section and survives a reload.**

## Performance

- **Duration:** about 70 min (three full Playwright runs of about 2.5 min each are most of it)
- **Tasks:** 3 (one tracer, two TDD), 4 commits
- **Files modified:** 18 (4 created, 14 modified)

## Accomplishments

- `ui.getHideFound/setHideFound` on both engines over the existing `ui_state` table (no schema change). The flag is a display preference: the set row and its `updatedAt` are untouched, which the new contract cases assert on memory, on Dexie in Jest and on Dexie in real Chromium.
- `flatten` produces category headings (`h-<categoryId>`, none for an unknown category or a category with nothing open), the `Found (N)` section (same order, no category headings, absent under Hide found) and the trailing spacer. An item is in Found when `complete !== pendingIds.has(key)`.
- The store's placement model: each key has a placed section that only changes at a flush. A single timer restarts on every step, fill or undo in the active pile while anything is pending, fires after `sorting.completeMoveDelayMs`, marks the pending keys as leaving, flushes after `sorting.fadeMs` and bumps `structureVersion`. Keys outside the active pile are placed at once. A tap during the fade brings the leaving tiles back and restarts the pause.
- The set screen computes rows only on structure version, column count, Hide found or pile; `pendingIds = store.pendingKeys()`. A plain tap never re-flattens.
- `PileHeader` (family name as a level 2 heading, live "N to find · M found" from the pile total, the switch), `SwitchRow` (role switch, `aria-checked`, 44 high, 44 x 26 track, 150 ms knob slide, jump under reduced motion), level 3 heading rows in the grid, a tile fade that exists only while the store says the tile is leaving, and `useReducedMotion`.

## Task Commits

1. **Task 1: End-to-end pile view (tracer)** - `8db6af0` (feat)
2. **Task 2: flatten and Hide found contract tests** - `581a951` (test)
3. **Task 3:** `24e91aa` (test, RED) - `23dd11d` (feat, GREEN)

**Plan metadata:** the SUMMARY commit follows (docs: complete plan). STATE.md and ROADMAP.md are not touched; the orchestrator owns them.

## Tracer feedback gate

After Task 1 the tracer `<verify>` (typecheck, `export:test`, `e2e/sorting.spec.ts`: 4 passed) ran green end to end and the full Jest suite was green. It carries only `<automated>` checks and `human_verify_mode` is `end-of-phase`, so expansion continued without a checkpoint.

## TDD notes

- Task 1 is a tracer and implemented the whole placement model, timer, fade state and flush first, as the plan orders it. In Task 2 and for the store cases of Task 3 the tests therefore passed on first run (not RED by construction). To show the flatten tests are real, the pending rule in `flatten.ts` was temporarily changed to ignore `pendingIds`: 2 tests failed, then the change was reverted.
- Task 3 RED (`24e91aa`): two target tests failed on their planned assertions, with `useReducedMotion` a placeholder that returns false so the file loads: the tile did not fade (opacity stayed 1 after the pause) and the hook did not follow `AccessibilityInfo` (`findByText('reduced')` not found). Eight other new cases passed because the tracer already covered them. One RED run also showed a test bug (`aria-checked` is not a prop of the host element in the native test renderer; the test now uses the `checked` role query), fixed before the RED commit.
- GREEN (`23dd11d`) made both pass. The tile-fade test was rewritten in that commit: Jest runs the native Animated driver as a mock, so an opacity read cannot move; the test now asserts that `Animated.timing` is not called before 1,000 ms, is called once with `toValue: 0, duration: 150` at 1,000 ms, and that opacity is 1 again after the move. Same behaviour, observable assertion.
- The `tdd-red-evidence` classifier was not run: this is an `execute` plan with `tdd="true"` tasks and `workflow.tdd_mode` is not enabled; the semantic assessment above is the RED record.

## Decisions Made

See `key-decisions`. The remaining two points of the plan's flagged assumptions held as written: the timer restarts on any tap in the active pile while a move is pending, and un-completing a part in Found also waits for the flush.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Test mechanism] Tile fade cannot be observed through opacity in Jest**
- **Found during:** Task 3 (GREEN)
- **Issue:** with the native driver mocked, `Animated.timing` never updates the rendered style, so the RED test's opacity assertion could not pass with a correct implementation.
- **Fix:** the test spies on `Animated.timing` (see TDD notes). Production code unchanged.
- **Files modified:** `app/src/components/__tests__/pileView.test.tsx`
- **Committed in:** `23dd11d`

**2. [Rule 3 - Blocking] react-hooks/refs lint error on the switch knob value**
- **Found during:** Task 3 (lint)
- **Issue:** `useRef(new Animated.Value(value ? ...))` reads a prop during render and the project's lint rule rejects it.
- **Fix:** `useState(() => new Animated.Value(...))`.
- **Files modified:** `app/src/components/SwitchRow.tsx`
- **Committed in:** `23dd11d`

**3. [Rule 2 - Missing critical] A failed Hide found read must not close the set**
- **Found during:** Task 1
- **Issue:** the plan reads the flag together with the set, so a failed read of a mere display preference would have turned the whole screen into the "Couldn't read this set" state.
- **Fix:** the read has its own catch: it warns and starts the switch off; the set still opens.
- **Files modified:** `app/src/sorting/useSortingSet.ts`
- **Committed in:** `8db6af0`

---

**Total deviations:** 3 auto-fixed (1 Rule 1, 1 Rule 2, 1 Rule 3)
**Impact on plan:** no scope change. Other plan wording differences: the `[setNum].tsx` active-pile call, the column-count flush and `dispose` run in effects (a one-render lag for the column case); the e2e "tile still hidden after reload" check shows the switch still checked and no Found heading, because the screen still opens on the largest pile rather than Yellows and tans until plan 03-04 remembers the pile, so the stored `ui_state` row is also read straight from IndexedDB.

## Issues Encountered

- `app/node_modules` was absent in the worktree: `npm --prefix app ci` from the committed lockfile, no package added or changed.
- `RUMMAGE_DATA=fixture` on `export:test` has no effect (the fixture is served by Playwright's web server); the export itself is unchanged.
- `Animated` with the native driver is a mock in Jest; see deviation 1.

## Verification Results

- `npm --prefix app run lint`, `npm --prefix app run typecheck` and `npm --prefix app test` (333 tests, 13 suites) pass.
- `RUMMAGE_DATA=fixture npm --prefix app run export:test`, then the whole Playwright suite: 39 passed, including the four `sorting.spec.ts` cases (two new), `sets-list.spec.ts`, `upgrade.spec.ts`, `spike.spec.ts` (the new ui contract cases in Chromium) and `perf-guard.spec.ts` with unchanged limits.
- Acceptance greps: `setHideFound` in `repositories.ts` 2, `aria-checked` in `SwitchRow.tsx` 1, `pendingIds` in `flatten.test.ts` 6, `useNativeDriver` in `PartTile.tsx` 1, `isReduceMotionEnabled` in `useReducedMotion.ts` 1.

## Known Stubs

None.

## Threat Flags

None. No new endpoint, auth path or trust boundary: the only new storage is a boolean per set number in the existing local `ui_state` table, written from a switch.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 03-04 can pass the pile-done banner through `PileHeader`'s `banner` slot, change the pile through `store.setActivePile` (it flushes the old pile first) and add the pile rail and Next button; the screen still opens on `initialPile()` and does not remember the pile.
- Plan 03-05's undo from the history sheet goes through `store.undo`; a key outside the active pile is placed at once, so no timer is involved.
- Human checks pending for the end of the phase: the move and fade feel on the iPhone (no tile jumps under a finger while tapping), switch knob slide, scroll smoothness and tap latency of the largest pile, the heading rows wrapping at 320 px (UI-SPEC backstop rows).
- Known limit: in React strict mode (development only) the effect cleanup calls `store.dispose()` and the re-run does not restart a timer for an already pending move; the move then waits for the next tap or flush. It cannot happen at mount because nothing is pending yet.

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*

## Self-Check: PASSED

All created files exist and all four task commits are ancestors of HEAD (verified below the write).
