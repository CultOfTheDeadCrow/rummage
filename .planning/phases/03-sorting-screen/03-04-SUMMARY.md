---
phase: 03-sorting-screen
plan: 04
subsystem: ui
tags: [react-native, expo-router, pile-rail, footer, sorting-header, playwright, jest]

requires:
  - phase: 03-sorting-screen
    provides: "store.pileTotals/pileTotal/setTotals, setActivePile, SortingGrid, PileHeader banner slot, ProgressRing decorative mode, railOrder/initialPile/nextPile (plans 03-01 to 03-03)"
provides:
  - "SetsRepository.setCurrentPile(setNum, familyId | null) on the memory and Dexie engines"
  - "PileChip, PileRail (horizontal scroller and 116 px vertical side column), FooterBar with Next end states, SortingHeader, compact BackButton, PileDoneBanner"
  - "The sorting screen opens on the pile last viewed, freezes the rail order on entry and selection, and switches rail place live at 1000 px"
affects: [03-05 history sheet (SortingHeader gets onHistory), 04 shopping list, phase verification]

actuals:
  tokens: 16400
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Screen split into a thin route component (loading, missing, failed, empty) and SortingScreen (ready) whose useState lazy initialiser freezes the rail order"
    - "Live pieces: each chip, the footer, the banner and the header read the store through useSyncExternalStore(subscribeTotals) so a tap re-renders only them"
    - "One tree for both rail layouts (flexDirection flips between row and column) so a rotation never remounts the grid"

key-files:
  created:
    - app/src/components/PileChip.tsx
    - app/src/components/PileRail.tsx
    - app/src/components/FooterBar.tsx
    - app/src/components/SortingHeader.tsx
    - app/src/sorting/__tests__/piles.test.ts
    - app/src/components/__tests__/rail.test.tsx
    - app/e2e/piles.spec.ts
  modified:
    - app/src/data/repositories.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/components/BackButton.tsx
    - app/src/components/PileHeader.tsx
    - app/src/components/SortingGrid.tsx
    - "app/src/app/set/[setNum].tsx"

key-decisions:
  - "FooterBar takes the frozen rail order and a name lookup and calls nextPile itself, so Next and the end states follow live totals; the interface sketch (nextFamilyId, nextName, everythingFound props) would have gone stale after history undo in plan 03-05"
  - "The shown pile is stored by an effect on pile (initial pile included), the single place that implements 'setCurrentPile whenever the shown pile changes'"
  - "Tapping the already selected chip does nothing, so it cannot re-freeze the rail and move a finished pile"
  - "The pile-done banner is a self-subscribing PileDoneBanner element passed into the PileHeader banner slot, so it appears in the frame of the last tap"

patterns-established:
  - "Rail chips measure themselves with onLayout; the rail scrolls the selected chip into view (animated except on first placement and under reduced motion)"
  - "Side column width 116 = 12 + 92 + 11 + 1 px border, so a 92 px chip fits exactly"

requirements-completed: [SORT-01, SORT-02, SORT-03, SORT-07, SORT-08, SORT-10]

coverage:
  - id: D1
    description: "Header with compact Back to sets, set name, live sub line (2 / 1 / 0 left) and overall 48 px ring labelled '<n> percent found'"
    requirement: SORT-01
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/rail.test.tsx#SortingHeader"
        status: pass
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#a finished pile stays on screen and says so; Next ends as Last pile and All piles done"
        status: pass
    human_judgment: false
  - id: D2
    description: "Pile rail of chips (ring, swatch, name, N left or Done, aria-pressed), unfinished first, order frozen on entry and selection"
    requirement: SORT-02
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/piles.test.ts#railOrder"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/rail.test.tsx#PileChip"
        status: pass
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#the rail lists the piles, Next and a chip change the pile, and the set reopens on it"
        status: pass
    human_judgment: false
  - id: D3
    description: "The set opens on the pile last viewed (SetRecord.currentPile, updatedAt untouched), else the family with most parts left, ties by lower sortOrder"
    requirement: SORT-03
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/piles.test.ts#initialPile"
        status: pass
      - kind: integration
        ref: "app/src/data/contract/cases.ts#sets.setCurrentPile (memory and Dexie in Jest)"
        status: pass
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#the rail lists the piles, Next and a chip change the pile, and the set reopens on it"
        status: pass
    human_judgment: false
  - id: D4
    description: "Footer '<N> left in <pile>', shopping-list hint and Next with wrap, Last pile, All piles done, full-width layout when the pile is done; the screen never changes pile on its own"
    requirement: SORT-07
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/rail.test.tsx#FooterBar"
        status: pass
      - kind: unit
        ref: "app/src/sorting/__tests__/piles.test.ts#nextPile"
        status: pass
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#a finished pile stays on screen and says so; Next ends as Last pile and All piles done"
        status: pass
    human_judgment: false
  - id: D5
    description: "Rail is a vertical 116 px side column from 1000 px wide and a horizontal scroller below, switching live, column count recomputed with the rail width"
    requirement: SORT-08
    verification:
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#the rail is a side column from 1000 px wide and a scroller below, switching live"
        status: pass
    human_judgment: false
  - id: D6
    description: "Chip names (Transparent, Yellows and tans, Metallic and special) fit a 92 px chip in at most 2 lines at default and large text; pile-done and rail states read clearly without colour"
    requirement: SORT-02
    verification: []
    human_judgment: true
    rationale: "Large-text wrapping and the visual weight of the done state need a look on an iPhone with Larger Text on; no test measures rendered glyphs (UI-SPEC S2 long-text backstop)"

duration: 52min
completed: 2026-11-29
status: complete
---

# Phase 3 Plan 04: Pile rail, Next footer and remembered pile Summary

**Pile-by-pile sorting: a chip rail (vertical side column from 1000 px), a live "N left in <pile>" footer with Next that wraps and ends as "Last pile" / "All piles done", a pile-done banner that never moves the user, and `setCurrentPile` so a set reopens on the pile last viewed.**

## Performance

- **Duration:** 52 min
- **Started:** 2026-11-29T15:13:00Z
- **Completed:** 2026-11-29T16:05:00Z
- **Tasks:** 3
- **Files modified:** 15 (7 created, 8 modified)

## Accomplishments

- `sets.setCurrentPile` on both engines changes only `currentPile` (updatedAt and counts stay), with three contract cases that run on memory and Dexie.
- `PileChip` and `PileRail` show one chip per family with a decorative 44 px ring around the swatch, `N left` or `Done` text and `aria-pressed`, and scroll the selected chip into view; the vertical orientation is the 116 px iPad side column.
- `FooterBar` reads live totals, uses `nextPile` over the frozen order, and covers all Next states: `Next: <Pile>`, `Last pile` (disabled), `All piles done` (disabled), and the full-width button under "Nothing left in <pile>".
- `SortingHeader` (compact "Back to sets", name, live sub line, overall 48 px ring) and `PileDoneBanner` complete SORT-01 and the pile-done moment (D-15).
- The screen splits into a thin route component and `SortingScreen`, which freezes the rail order on entry and selection, stores the shown pile in the background (failure only logged) and flips rail place live at 1000 px with a pending-move flush.

## Task Commits

1. **Task 1: End-to-end piles (tracer)** - `828a394` (feat)
2. **Task 2: Header, pile-done moment, Next end states, side rail** - `7452537` (feat)
3. **Task 3: Pile order rules, chip/footer/header copy and setCurrentPile contract** - `57cfe59` (test)

**Plan metadata:** committed with this SUMMARY (docs: complete plan)

## Tracer gate

Tracer verified end-to-end — expanding: after Task 1 `typecheck`, `export:test` and `e2e piles.spec.ts sorting.spec.ts` all passed (auto mode off, `human_verify_mode` end-of-phase, `<verify>` automated-only, so the gate re-ran the verify and continued without a checkpoint).

## Files Created/Modified

- `app/src/components/PileChip.tsx` - 92 px chip: decorative ring + swatch, name, `N left`/`Done`, `aria-pressed`, `<Name>, <N> left` label
- `app/src/components/PileRail.tsx` - horizontal and vertical rail with scroll-into-view (animated unless reduced motion; first placement instant)
- `app/src/components/FooterBar.tsx` - title, shopping-list hint, Next button with its states and the stand-out layout
- `app/src/components/SortingHeader.tsx` - compact Back, name block, overall ring; exports `subLineText`
- `app/src/components/BackButton.tsx` - `compact` variant labelled "Back to sets"
- `app/src/components/PileHeader.tsx` - `PileDoneBanner`
- `app/src/components/SortingGrid.tsx` - `scrollResetKey`
- `app/src/app/set/[setNum].tsx` - `SortingScreen`: selected pile, frozen order, rail place, footer, stored current pile
- `app/src/data/repositories.ts`, `engines/dexie/DexieEngine.ts`, `memory/MemoryRepositories.ts`, `contract/cases.ts` - `setCurrentPile` and its contract
- `app/src/sorting/__tests__/piles.test.ts`, `app/src/components/__tests__/rail.test.tsx`, `app/e2e/piles.spec.ts` - tests

## Decisions Made

See `key-decisions` in the frontmatter. In short: FooterBar derives Next live from the frozen order (robust to later history undo), the pile is stored by one effect, re-selecting the current chip is a no-op, and the banner subscribes to totals itself.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] FooterBar props differ from the interface sketch**
- **Found during:** Task 1 (FooterBar design)
- **Issue:** The plan's interface lists `nextFamilyId`, `nextName` and `everythingFound` as props, which the parent would have to recompute from live totals; the plan's own key link says FooterBar calls `nextPile(frozenOrder, current, store.pileTotals())`. A static prop would go stale as soon as totals change (the current pile finishing, or history undo in plan 03-05), and subscribing the whole screen to totals would re-render it on every tap.
- **Fix:** `FooterBar({ store, familyId, pileName, order, nameOf, onNext })` subscribes to the totals and calls `nextPile` itself. `everythingFound` is derived (no next pile and none left here).
- **Files modified:** `app/src/components/FooterBar.tsx`, `app/src/app/set/[setNum].tsx`
- **Verification:** `rail.test.tsx#FooterBar` and `piles.spec.ts`
- **Committed in:** 828a394, 7452537

**2. [Rule 1 - Bug] Task 1 e2e step contradicted the Sets card rule (D-16)**
- **Found during:** Task 1 (first piles.spec.ts run)
- **Issue:** The plan expects the card to read "Sorting blacks · 1 left" after only viewing Blacks, but `cardState` (plan 03-01) returns "Not started" while nothing is found in the set, so the card could never show the pile.
- **Fix:** The test completes the Blues part first (via Next) so something is found, then selects Blacks. `cardState` is unchanged.
- **Files modified:** `app/e2e/piles.spec.ts`
- **Verification:** the spec passes, reopening on Blacks included
- **Committed in:** 828a394

**3. [Rule 1 - Bug] Task 2 e2e "button wider than 58% of the viewport" is impossible at the default viewport**
- **Found during:** Task 2 (writing the pile-done spec)
- **Issue:** The full-width button is capped at `layout.contentMax` (640), and the default Playwright viewport is 1280 wide, so 640 is 50%.
- **Fix:** That test opens the set in a 600 px wide window (also below the 1000 px side-rail width) and compares against 58% of 600.
- **Files modified:** `app/e2e/piles.spec.ts`
- **Committed in:** 7452537

**4. [Process - TDD] Task 3 has no separate RED commit**
- **Found during:** Task 3
- **Issue:** The plan orders implementation (Tasks 1 and 2, and `railOrder`/`initialPile`/`nextPile` from plan 03-01) before the behavior tests, so every new test passed on first run. Only RNTL 14 harness problems (async render, `toBeDisabled` instead of reading props) failed, and those are test bugs, not behaviors. No component or `piles.ts` fix was needed.
- **Fix:** Tests committed as `test(03-04)`; no behavior RED evidence exists to record.
- **Committed in:** 57cfe59

---

**Total deviations:** 4 (3 Rule 1 plan inconsistencies, 1 process note)
**Impact on plan:** No scope change; each one resolved a contradiction inside the plan.

## Issues Encountered

- The worktree had no `node_modules`; `npm ci` from the committed lockfile fixed that (no package added or changed).
- First runs of the e2e suite take about 2.5 minutes (the suite runs the 1,500-row perf guard and the spike benchmark).

## User Setup Required

None - no external service configuration required.

## Known Stubs

None.

## Threat Flags

None - no new endpoints, auth paths, file access or schema changes; `setCurrentPile` writes one existing field of the local set row.

## Next Phase Readiness

- Plan 03-05 can add `onHistory` to `SortingHeader` and a history sheet; `FooterBar` already recomputes Next from live totals, so an undo in another pile is handled.
- Needs a visual check on a device: chip long names at Larger Text (UI-SPEC S2 backstop), the side column on an iPad, and the full-width Next button. All behavior is covered by tests.

## Self-Check: PASSED

- Created files exist: PileChip, PileRail, FooterBar, SortingHeader, piles.test.ts, rail.test.tsx, piles.spec.ts (found on disk).
- Commits 828a394, 7452537 and 57cfe59 are on HEAD.
- Plan verification: `npm run lint`, `npm run typecheck` and `npm test` (374 tests) pass; `export:test` plus the full Playwright suite (42 tests) pass.

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*
