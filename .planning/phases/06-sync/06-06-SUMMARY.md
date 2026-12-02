---
phase: 06-sync
plan: 06
subsystem: sorting-ui
tags: [pile-sort, ui-state, overflow-menu, rail, a11y, dexie, playwright]

requires:
  - phase: 06-sync
    provides: "06-02 set screen and part detail; 06-05 repository files (both change the same files)"
provides:
  - "PileSort ('most-left' | 'fewest-left' | 'catalog' | 'a-z') stored per set in ui_state, read and written through ui.getPileSort / ui.setPileSort on both engines"
  - "railOrder(piles, orderOf, sort?, nameOf?) with PILE_SORTS and PILE_SORT_LABELS; Next pile follows the chosen order"
  - "OverflowMenu item union: item, radio (menuitemradio), heading, divider"
  - "Sort piles section in the sorting header's More actions menu, polite announcement, rail re-reveals the selected chip"
affects: [06-07, 06-08, 06-09]

actuals:
  tokens: 11700
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "The ui_state row holds independent view settings; every setter reads, merges and writes in one transaction (Dexie) or one map entry (memory)"
    - "Rail chip offsets are derived from the chips' sizes and the order, not from stale onLayout positions, because a re-ordered chip moves without resizing"

key-files:
  created: []
  modified:
    - app/src/data/types.ts
    - app/src/data/repositories.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/sorting/piles.ts
    - app/src/sorting/useSortingSet.ts
    - app/src/components/OverflowMenu.tsx
    - app/src/components/SortingHeader.tsx
    - app/src/components/PileRail.tsx
    - app/src/app/set/[setNum].tsx
    - app/src/sorting/__tests__/piles.test.ts
    - app/src/components/__tests__/components.test.tsx
    - app/e2e/piles.spec.ts

key-decisions:
  - "Stored values are the kebab-case ids most-left, fewest-left, catalog, a-z (plan's flagged assumption); an unknown stored value falls back to the catalog order inside railOrder"
  - "Only radio rows return focus to the trigger; action rows (Remove set) open a dialog that takes focus and returns it itself, so a second focus call would fight it"
  - "The failure path is the same as Hide found: chosen value wins for the session, failure is console.warn only"

requirements-completed: [SORT-02, SORT-07]

coverage:
  - id: D18-order
    description: "Four orders (most left, fewest left, catalog default, A to Z by plain comparison), ties by catalog order then family id, finished piles last in the same order"
    requirement: SORT-02
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/piles.test.ts 'railOrder by pile order (D-18)' (8 tests)"
        status: pass
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#the sort menu reads as radios and keeps focus rules (A to Z order, finished pile last under Fewest left first)"
        status: pass
    human_judgment: false
  - id: D18-store
    description: "Per-set local storage in ui_state; Hide found and order never erase each other; set row and updatedAt untouched; removeSet clears both; default catalog"
    requirement: SORT-02
    verification:
      - kind: unit
        ref: "app/src/data/contract/cases.ts (5 pileSort cases, memory and dexie)"
        status: pass
    human_judgment: false
  - id: D18-next
    description: "Next pile follows the chosen order and wraps; the choice is remembered on the next visit"
    requirement: SORT-07
    verification:
      - kind: unit
        ref: "piles.test.ts 'nextPile over each order follows it, wraps and skips finished piles'"
        status: pass
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#Fewest left first orders the rail and Next pile and is remembered for the set"
        status: pass
    human_judgment: false
  - id: Y10-menu
    description: "Menu: Sort piles heading (not pressable), four menuitemradio rows with exactly one aria-checked and a check slot, divider, Remove set; closing returns focus to the trigger; opens focused on the first radio"
    requirement: SORT-02
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/components.test.tsx 'OverflowMenu (Y10)' (3 tests)"
        status: pass
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#the sort menu reads as radios and keeps focus rules"
        status: pass
    human_judgment: false
  - id: Y10-error
    description: "A failed save of the order keeps it for the session, shows no banner and logs"
    requirement: SORT-02
    verification:
      - kind: e2e
        ref: "app/e2e/piles.spec.ts#a failed save keeps the chosen order"
        status: pass
    human_judgment: false
  - id: Y10-announce
    description: "Screen readers hear 'Piles sorted: <option>' (polite live region)"
    requirement: SORT-02
    verification:
      - kind: grep
        ref: "'Piles sorted' present in app/src/app/set/[setNum].tsx; live region not exercised by a screen reader"
        status: pass
    human_judgment: true
    rationale: "A real screen reader (VoiceOver) was not run; the live-region markup is the same technique as Banner"
  - id: Y10-backstop
    description: "Choosing an order re-sorts the rail, keeps the selected chip in view and does not change the selected pile, on the iPhone and the iPad side rail"
    requirement: SORT-02
    verification:
      - kind: e2e
        ref: "selected pile unchanged is asserted in piles.spec.ts; scroll-into-view is NOT asserted (Bionicle has six piles, all visible)"
        status: unrun
    human_judgment: true
    rationale: "Backstop row of the UI-SPEC: needs a device check with a set that has more piles than fit the rail"

duration: not measured
completed: 2026-12-02
status: complete
plan_head_before: 6de02c683960809c9e235577d409d1a278f3c475
plan_head_after: fec286133cb8502f59e73e527e16733406260866
---

# Phase 6 Plan 06: Pile sort options Summary

**The sorting screen's More actions menu now offers Most left first, Fewest left first, Catalog order and A to Z as radios above Remove set; the choice re-sorts the rail at once, keeps the selected pile, drives Next pile, is stored per set in ui_state (never synced) and survives a failed save for the session.**

## Accomplishments

- Data: `PileSort` type; `ui.getPileSort` ('catalog' when nothing is stored) and `ui.setPileSort` in both engines. The ui_state row is now `{ setNum, hideFound?, pileSort? }`; `setHideFound` was rewritten to the same read-merge-write transaction, so neither setting can erase the other (RESEARCH Pitfall 10). No Dexie version bump.
- Ordering: `railOrder` takes a sort mode and a name lookup. All comparisons are plain `<`/`>`; ties fall back to the catalog order then family id; finished piles follow, ordered the same way. `cardState` still calls it with the default, so Sets cards are unchanged.
- Hook and screen: `useSortingSet` reads the order with the set (a failed read starts at 'catalog') and exposes `pileSort` / `setPileSort`; `[setNum].tsx` passes the order to every `railOrder` call, applies a choice at once without changing `nav.pile`, and announces `Piles sorted: <option>` through a 1 px clipped polite live region.
- Menu: `OverflowMenu` items are a union (`item`, `radio`, `heading`, `divider`). Radios have `role` menuitemradio (cast, RN's `Role` type lacks it), `aria-checked`, and an 18 px slot with a check icon. The menu opens focused on the first interactive row and a radio choice returns focus to the trigger.
- Rail: `PileRail` re-reveals the selected chip when the order changes.

## Task Commits

1. Task 1 (tracer): `62caddd` feat - storage, railOrder modes, hook, radio rows, set-screen wiring, e2e "Fewest left first ..."
2. Task 2: `811c777` test - order rules and the five contract cases
3. Task 3: `fec2861` feat - heading, divider, focus, announcement, rail reveal, component and e2e tests

## TDD notes (honest account)

- Task 2 is marked `tdd="true"` but the tracer (Task 1) already implemented `railOrder` modes and both engines, as the plan's task split requires. The Task 2 commit is therefore tests that passed on first run; there was **no RED run** and no separate GREEN commit. To check the tests can fail, I temporarily reverted `setHideFound` in DexieEngine to the old whole-row put: 1 contract case failed (the no-clobbering one), then I restored it and all passed. The a-z, most-left and fewest-left comparators were not mutation-checked.
- The `tdd-red-evidence` classifier was not run (no RED commit exists).

## Verification (actual results)

- `npm --prefix app run typecheck`: clean. `npm --prefix app run lint`: clean. `prettier --check`: clean.
- `npm --prefix app test`: 41 suites, 837 tests passed (333 in `src/sorting` + `src/data`, 125 in `src/components`).
- `RUMMAGE_DATA=fixture npm --prefix app run export:test` then, under the shared flock, `e2e` (chromium project): Task 1 gate `piles.spec.ts` + `sorting.spec.ts` 8 passed; Task 3 gate `piles.spec.ts remove-set.spec.ts a11y.spec.ts layout.spec.ts` 16 passed and 1 failed (see deviation 2), then `piles.spec.ts --repeat-each=2` 12 passed. The full chromium suite and the `pwa` project were not run.
- Acceptance greps: `pileSort` in repositories.ts 1, `Fewest left first` in piles.ts 1, `menuitemradio` in OverflowMenu 2, `Sort piles` in SortingHeader 2, `Piles sorted` in [setNum].tsx 1, `localeCompare` outside comments in piles.ts 0.

## Deviations from Plan

**1. [Rule 3 - Blocking] `PileRail.tsx` modified (not in `files_modified`).** "The selected chip is scrolled into view" after a choice needs the rail to reveal on an order change, and it only revealed on a selection change. Worse, the rail's measured boxes are stale after a re-order (a moved chip is not resized, so no layout event fires). `PileRail` now computes a chip's start from the content padding, the chips' sizes and the new order, and reveals the selected chip when `order` changes. Commit `fec2861`. The scroll itself is not asserted by any test (backstop, see coverage).

**2. [Rule 1 - Bug in my own test] flaky rail read.** The first Task 3 e2e run failed `Fewest left first ... remembered`: after reopening the set the test read the rail once, before it had rendered (empty array). It had passed in the Task 1 run by timing luck. Fixed with `expect.poll`; 2x repeat passed.

**3. [Judgment] focus return only for radio rows.** The plan says choosing any row returns focus to the trigger. For Remove set the confirm dialog takes focus and returns it itself (existing, tested by remove-set.spec.ts), so a second focus call would race it. Radio rows return focus; the action row behaves as before.

**4. [Process] Shared scratchpad log collision.** A sibling worktree wrote to the same log file name I had chosen in the shared scratchpad, so one e2e run's output was unreadable; I killed that run and re-ran with a unique log name. No code impact.

## Known Stubs

None.

## Threat Flags

None. No new network surface; the pile order is local view state and is not part of the sync document.

## Self-Check: PASSED

- All 14 listed files exist and are modified in commits `62caddd`, `811c777`, `fec2861` (ancestors of HEAD).
- STATE.md and ROADMAP.md were not touched (orchestrator owns them).
