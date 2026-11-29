---
phase: 03-sorting-screen
plan: 08
subsystem: ui
tags: [react-native, flatlist, safe-area, layout, scroll]

requires:
  - phase: 03-sorting-screen
    provides: SortingGrid with column-change anchor (03-06), FooterBar, contentWidthFor
provides:
  - gridSidePadding(insets) shared by the width arithmetic, the grid, the failure banner and the footer
  - createScrollRetry, a bounded and clamped retry for a failed scrollToIndex
affects: [03-10 whole-suite regression, 03-REVIEW WR-03 and IN-04 dispositions]

actuals:
  tokens: 5600
  tasks: 2
  commits: 3
plan_head_before: af48301c4a6b9ee8ef842f2ceb6387b81969249a
plan_head_after: 7cc84d0e0eca62467e798c40cefa910be4d3de87

tech-stack:
  added: []
  patterns:
    - "One padding rule per side, max(16, inset), is the single source for both the padding and the width arithmetic"
    - "Pure helper with injected functions (createScrollRetry) so scroll rules test without React"

key-files:
  created:
    - app/src/sorting/scrollRetry.ts
    - app/src/sorting/__tests__/scrollRetry.test.ts
    - app/src/components/__tests__/gridLayout.test.tsx
  modified:
    - app/src/sorting/flatten.ts
    - app/src/sorting/__tests__/flatten.test.ts
    - app/src/components/SortingGrid.tsx
    - app/src/components/FooterBar.tsx
    - app/src/app/set/[setNum].tsx

key-decisions:
  - "gridSidePadding returns max(space.xxl, inset) per side and contentWidthFor subtracts exactly that, so tiles fill the space between the paddings"
  - "The retry helper is created in an effect (not during render) because the react-hooks/refs lint rule rejects ref-reading closures passed to a function during render"

requirements-completed: [SORT-08]

duration: 25min
completed: 2026-11-29
status: complete

coverage:
  - id: D1
    description: "Pile view, save-failure banner and footer are padded by max(16, inset) per side, and contentWidthFor subtracts the same amount"
    requirement: SORT-08
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/flatten.test.ts#gridSidePadding"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/gridLayout.test.tsx#FooterBar side padding"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/gridLayout.test.tsx#SortingGrid side padding"
        status: pass
    human_judgment: true
    rationale: "Landscape on a notched iPhone is only visible on a device; the unit tests pin the numbers, not the look"
  - id: D2
    description: "A failed anchor scrollToIndex retries once per restore with an index clamped to the current rows"
    requirement: SORT-08
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/scrollRetry.test.ts#createScrollRetry"
        status: pass
    human_judgment: false
---

# Phase 03 Plan 08: Safe-area padding and bounded scroll retry Summary

**One `gridSidePadding(insets)` value (max(16, inset) per side) now drives the pile view, the save-failure banner, the footer and the column arithmetic, and a failed anchor scroll retries once with a clamped index via `createScrollRetry`.**

## Performance

- **Duration:** about 25 min
- **Started:** 2026-11-29T17:45:00Z
- **Completed:** 2026-11-29T18:09:00Z
- **Tasks:** 2
- **Files modified:** 8 (3 created, 5 modified)

## Accomplishments

- WR-03: in landscape on a notched iPhone the tiles, pile header, failure banner and footer start right of the left inset and end left of the right inset. With insets of 16 or less nothing changes (2 columns at 390, 4 at 820, 6 at 1180 with the rail).
- IN-04: `onScrollToIndexFailed` goes through `createScrollRetry`: jump to the estimated offset of the clamped index, retry once on the next frame (clamped again against the rows at that moment), never twice per anchor restore, never with no rows.
- The invariant `contentWidthFor + left pad + right pad + rail = window width` is tested for ten window widths and four inset pairs.

## Task Commits

1. **Task 1 (tracer): grid sits inside the safe area** - `9a90c88` (feat)
2. **Task 2 RED: failing tests for the retry and the padding** - `8ab8034` (test)
3. **Task 2 GREEN: bounded and clamped scroll retry** - `7cc84d0` (feat)

**Plan metadata:** committed after this file (docs: complete plan)

## Files Created/Modified

- `app/src/sorting/flatten.ts` - `gridSidePadding`; `contentWidthFor` rebuilt on it (same values for every input)
- `app/src/sorting/scrollRetry.ts` - pure bounded retry
- `app/src/components/SortingGrid.tsx` - required `padLeft`/`padRight` props; retry wired in, re-armed before each anchor restore
- `app/src/components/FooterBar.tsx` - side padding from `gridSidePadding(insets)`; root `testID="footer-bar"`
- `app/src/app/set/[setNum].tsx` - one `pad` value to the grid and the `SaveFailureBanner`
- `app/src/sorting/__tests__/flatten.test.ts`, `scrollRetry.test.ts`, `app/src/components/__tests__/gridLayout.test.tsx` - tests

## Decisions Made

- The retry is created in a mount effect and called through a stable callback, because `react-hooks/refs` rejects passing ref-reading closures to a function during render (a lazy `useState` initialiser failed lint). The effect is declared before the anchor-restore effect, so it exists when `reset()` is called.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Installed app dependencies in the worktree**
- **Found during:** Task 1 precondition (`app/node_modules` absent in the fresh worktree)
- **Fix:** `npm --prefix app ci` from the committed lockfile, as the plan's precondition says. No package or lockfile change.

**2. [Rule 1 - Bug] Test helper did not await RNTL 14's async `render`**
- **Found during:** Task 2 RED run
- **Fix:** made `renderIn` async and awaited it. Fixed before the RED commit.

**3. [Rule 3 - Blocking] Lint rejected the planned lazy `useState` initialiser**
- **Found during:** Task 2 GREEN
- **Fix:** created the retry in an effect behind a stable callback (see Decisions Made).

**Total deviations:** 3 auto-fixed. **Impact:** none on scope or behaviour.

## TDD Gate Compliance

- **RED:** `8ab8034`. Against a no-op `createScrollRetry` stub, 5 of the 7 `scrollRetry` tests failed on their planned assertions (for example `toHaveBeenCalledWith(0)` with zero calls); the other 2 pass trivially against a no-op (nothing is called when there are no rows). Semantic assessment: the target tests ran and failed on the intended assertions, not on import or syntax errors. `gsd_run check tdd-red-evidence` was not run: `workflow.tdd_mode` is off and Jest's console output is not one of its supported report formats.
- **The `gridLayout` render tests were green at their first run**, by design: they pin the padding Task 1 (the tracer) had already delivered, so they have no RED state.
- **GREEN:** `7cc84d0`. The full Jest suite passes (19 suites, 432 tests).
- **REFACTOR:** none.

## Issues Encountered

None.

## Known Stubs

None.

## Verification

- `npm --prefix app test`: 19 suites, 432 tests pass
- `npm --prefix app run typecheck` and `npm --prefix app run lint`: clean
- Acceptance greps: `gridSidePadding` appears in `flatten.ts`, `[setNum].tsx` and `FooterBar.tsx`; `padLeft` in `SortingGrid.tsx`; `paddingHorizontal` is gone from `SortingGrid.tsx`; `createScrollRetry` in `SortingGrid.tsx`; `footer-bar` once in `FooterBar.tsx`; `scrollRetry.ts` exists
- Not run here (by plan): Playwright layout, piles and a11y specs, which plan 03-10's whole-suite pass covers; the iPad rotation / split-view check stays an end-of-phase device check (UI-SPEC S2).

## Next Phase Readiness

Ready for 03-10: WR-03 and IN-04 are fixed and need their dispositions recorded in the review file.

## Self-Check: PASSED

- Files exist: `app/src/sorting/scrollRetry.ts`, `app/src/sorting/__tests__/scrollRetry.test.ts`, `app/src/components/__tests__/gridLayout.test.tsx`
- Commits `9a90c88`, `8ab8034`, `7cc84d0` are ancestors of HEAD

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*
