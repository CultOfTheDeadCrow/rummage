---
phase: 03-sorting-screen
plan: 10
subsystem: ui
tags: [react-native-web, stepper, playwright, layout, accessibility]

requires:
  - phase: 03-sorting-screen
    provides: "03-07 failure bookkeeping and effect-built sorting object, 03-08 grid padding and scroll retry, 03-09 catalog deadline"
provides:
  - "Stacked Stepper: full-width count button over a row with - at the left edge and + at the right edge (testIDs stepper-count, stepper-status)"
  - "e2e/stepper-fit.spec.ts: no-clipping and 44 px checks at 320 and 390 px with 350 and 1,500 quantities"
  - "UI-SPEC Deviation 6 and the Stepper, Component Inventory, S4 long-text and phone layout text that goes with it"
  - "03-REVIEW-DISPOSITION.md with no open finding (6 fixed, 5 deferred with reasons)"
affects: [03-verify-work, end-of-phase device check, phase-04]

actuals:
  tokens: 7810
  tasks: 3
  commits: 4

plan_head_before: a9af2e2560cce31383f4b0d9dcf57802a82cbbe7
plan_head_after: 4e5170e64a375109a8a3855db9d726f9ded3e51f

tech-stack:
  added: []
  patterns:
    - "Stack a control group whose middle cell cannot fit its text: the text gets the whole row, the fixed-size buttons keep their size and edge positions"
    - "Fit specs measure the DOM (scrollWidth vs clientWidth, a Range over the text, rectangle containment, line tops) with polled assertions, never fixed sleeps"

key-files:
  created:
    - app/e2e/stepper-fit.spec.ts
  modified:
    - app/src/components/Stepper.tsx
    - app/src/components/__tests__/stepper.test.tsx
    - .planning/phases/03-sorting-screen/03-UI-SPEC.md
    - .planning/phases/03-sorting-screen/03-REVIEW-DISPOSITION.md

key-decisions:
  - "Always-stacked stepper on every width (not width-switched), recorded as UI-SPEC Deviation 6; reversible, presentation only"
  - "- and + keep 44x44 and their edge positions, so the accent area of + does not grow"

patterns-established:
  - "Tracer first: the e2e spec was written and run against the one-row stepper (with only testIDs added) to see it fail before the layout changed"

requirements-completed: [SORT-05, SORT-10]

coverage:
  - id: D1
    description: "Every part tile shows its full 'found / required' count and status line, unclipped, at 320 and 390 px with 3- and 4-digit quantities"
    requirement: SORT-05
    verification:
      - kind: e2e
        ref: "app/e2e/stepper-fit.spec.ts#every count and status reads in full at 320 px, with 3- and 4-digit quantities"
        status: pass
      - kind: e2e
        ref: "app/e2e/stepper-fit.spec.ts#every count and status reads in full at 390 px, with 3- and 4-digit quantities"
        status: pass
    human_judgment: false
  - id: D2
    description: "The stepper is stacked: count button first and full width, - and + on a space-between row below it; the count and status carry no line limit; the count button grows with its text"
    requirement: SORT-05
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/stepper.test.tsx#stacks the count above a row with - and +"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/stepper.test.tsx#never ellipsises the count or the status"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/stepper.test.tsx#the count button grows with its text: minimum 44 by 44, no fixed height or width"
        status: pass
    human_judgment: false
  - id: D3
    description: "Controls stay at least 44x44 with unchanged labels, disabled rules and touch-action; colour names stay in text"
    requirement: SORT-10
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/stepper.test.tsx (the 16 existing Stepper tests, unchanged)"
        status: pass
      - kind: e2e
        ref: "app/e2e/stepper-fit.spec.ts (44 px and no-overlap checks), app/e2e/a11y.spec.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every review finding has a recorded disposition (CR-01, WR-01 to WR-04, IN-04 fixed; IN-01, IN-02, IN-03, IN-05, IN-06 deferred with a reason)"
    verification:
      - kind: other
        ref: "grep -c 'disposition: open' 03-REVIEW-DISPOSITION.md prints 0; fixed 6; deferred 5"
        status: pass
    human_judgment: false
  - id: D5
    description: "The whole CI order passes over all gap fixes (lint, typecheck, Jest 459, export, Playwright 57 including save-failure, catalog-stall and stepper-fit)"
    verification:
      - kind: integration
        ref: "npm --prefix app run lint && typecheck && test && export:test && e2e"
        status: pass
    human_judgment: false
  - id: D6
    description: "On a real iPhone and with Larger Text the stacked steppers read in full, - and + are easy to hit, rapid taps never zoom, names wrap within the tile at 320 px"
    verification: []
    human_judgment: true
    rationale: "Real Safari text rendering, Larger Text and touch comfort cannot be judged in desktop Chromium; part of the end-of-phase device check (03-06 Task 3 list plus this plan's human-check)"

duration: 35min
completed: 2026-11-29
status: complete
---

# Phase 3 Plan 10: Stacked stepper and review dispositions Summary

**The stepper now stacks a full-width count button over a - / + row, so "350 / 350" and "1,500 / 1,500" read in full on 320 and 390 px phones (proven in Chromium with a 350- and 1,500-quantity test set), and all 11 review findings have a recorded disposition.**

## Performance

- **Duration:** about 35 min
- **Completed:** 2026-11-29T20:52Z
- **Tasks:** 3
- **Files modified:** 5 (one created)

## Accomplishments

- Verification gap 2 closed: the count and the status line have the tile's whole inner width, carry no line limit, and wrap inside a growing button instead of clipping. - and + keep 44x44 and sit at the left and right edges of the row below.
- `e2e/stepper-fit.spec.ts` builds its own FIT-1 set (real 4535-1 Black rows 3004 x 350, 3062b x 1,500, 2921 x 12, since no fixture has a 3-digit quantity) and checks, at 320x640 and 390x844: no `scrollWidth > clientWidth`, text Range no wider than its node, node inside its tile, one line for 3-digit counts at both widths and for the 4-digit count at 390 px, all three controls at least 44x44 and not overlapping, before and after a fill. A full-page screenshot per width is attached to the report.
- Three unit tests pin the layout (count before - and +, shared `space-between` row, no line limit, minimum-size count button); they fail on the one-row stepper and pass on the stacked one.
- UI-SPEC: Deviation 6, the Component Inventory row, the Stepper section, the S4 long-text row (no longer "flexible middle column") and the phone layout note.
- 03-REVIEW-DISPOSITION.md: 6 fixed (CR-01, WR-02, WR-04 in 03-07; WR-03, IN-04 in 03-08; WR-01 in 03-09), 5 deferred with a reason each, `open: 0`.
- Whole CI order passes: ESLint clean, `tsc --noEmit` clean, Jest 20 suites / 459 tests, `export:test`, Playwright 57/57 (includes save-failure, catalog-stall, stepper-fit, layout, big-pile, perf-guard).

## Task Commits

1. **Task 1 (tracer): stacked stepper, proven at 320 and 390 px** - `4db2ab3` (feat)
2. **Task 2: unit tests and UI-SPEC Deviation 6** - `c7079b2` (test), `142320b` (docs)
3. **Task 3: review dispositions after the full CI run** - `4e5170e` (docs)

**Plan metadata:** the SUMMARY commit that follows this file (docs: complete plan).

## RED evidence

- **Tracer (Playwright):** with only the two testIDs added to the one-row Stepper (not committed), `stepper-fit.spec.ts` failed at both widths on the first tile, `3004|0` ("0 / 350"): at 320 px `scrollWidth 59 > clientWidth 44`, text 59 px in a 44 px node, "350 to find" the same, and the + button left its tile; at 390 px `scrollWidth 59 > clientWidth 52` for the count and the status. After the restack both tests pass.
- **Unit tests:** run against the pre-change `Stepper.tsx` (restored with `git checkout -- <file>` afterwards), the three new tests failed and the 16 existing ones passed; against the stacked Stepper all 19 pass. Semantic assessment: they fail for the planned reason (the count was inside the same row as - and +, had `numberOfLines`, and had a fixed 44 height with `flex: 1`), not from setup errors.

## Decisions Made

- Always-stacked on every width (planner's decision, followed): a width-switched layout would pick the one-row form only on desktop windows wider than about 1,600 px, a second, nearly unused layout. Cost: each tile is one 44 px row plus a 6 px gap taller (about 1.9 tile rows visible on an iPhone 14).
- No dependency added (`app/package.json` and the lockfile untouched).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `app/node_modules` absent in the fresh worktree**
- **Found during:** Task 1 precondition
- **Fix:** `npm --prefix app ci` from the committed lockfile (no package changes); `RUMMAGE_DATA=fixture` set for `export:test`, as the earlier executors noted.
- **Files modified:** none tracked

**2. [Process] Task 2 TDD order**
- The stacked layout was implemented in Task 1 (the tracer), so the Task 2 tests cannot fail on the committed code. Their RED was shown against the previous Stepper revision instead (see above) and they were committed as `test(03-10)` after the `feat(03-10)` commit. The plan-level TDD gate order (test before feat) is therefore inverted for this plan by the plan's own task structure (tracer first, tests second).

**3. [Test detail] Unit test reads `accessibilityLabel`, not `aria-label`**
- RNTL host nodes carry `accessibilityLabel`; the first draft used `aria-label` and read `undefined`. Fixed in the test before the commit.

No spec needed an expectation change because of the two-row stepper: `layout.spec.ts`, `big-pile.spec.ts`, `sorting.spec.ts`, `a11y.spec.ts` and the rest passed unchanged.

**Total deviations:** 1 blocking setup step, 1 process note, 1 test detail. **Impact:** none on scope; no production file other than `Stepper.tsx` changed (`PartTile.tsx` not edited, props and labels unchanged).

## Issues Encountered

None.

## Known Stubs

None.

## Threat Flags

None. T-03-07 (display integrity of the count) is mitigated: the stacked layout and the overflow checks keep every digit visible at 320 and 390 px. T-03-SC accepted: no package installed or changed.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The phase is ready for `/gsd-verify-work`; the remaining items are the on-device checks (03-06 Task 3 list plus this plan's human-check): look at the two `stepper-fit` screenshots in the Playwright HTML report, then on the installed iPhone 14 app tap -, the count and + on several tiles with Larger Text on. Expected: every count reads in full, - and + sit bottom-left and bottom-right of each tile, rapid taps never zoom, long counts wrap inside their button.
- `.planning/STATE.md`, `ROADMAP.md` and `REQUIREMENTS.md` were not touched (orchestrator-owned in a worktree wave); SORT-05 and SORT-10 are listed in `requirements-completed` for the orchestrator's post-wave pass.

## Self-Check: PASSED

- FOUND: app/e2e/stepper-fit.spec.ts, app/src/components/Stepper.tsx, app/src/components/__tests__/stepper.test.tsx
- FOUND commits: 4db2ab3, c7079b2, 142320b, 4e5170e

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*
