---
phase: 02-app-skeleton-and-storage-spike
plan: 04
subsystem: ui
tags: [react-native-svg, progress-ring, set-card, expo-router, rntl, playwright, accessibility]

requires:
  - phase: 02-app-skeleton-and-storage-spike
    provides: "plan 02-02: SetRecord, useRepositories().sets.listSets()/getSet(), isValidSetNum, formatCount; plan 02-01: theme tokens, AppText, Icon"
provides:
  - "percentFound(found, required): floor, clamped 0..100, 0 when nothing is required"
  - "ProgressRing (react-native-svg, text percentage, 'N percent found' progressbar)"
  - "SetCard, SetsList (with the empty state) and PrimaryButton"
  - "Sets tab built to DESIGN.md: title, 'Your sets' row with Add set, cards, 640 px column"
  - "set/[setNum] placeholder screen (D-13) with Back and a not-on-this-device message"
affects: [02-08, phase-03, phase-07]

actuals:
  tokens: 12500
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "colour only through useTheme(); the ring encodes status as text plus an accessible label, never colour alone"
    - "a screen that looks a record up by route param keeps the result tagged with the param it answers, so a stale result reads as loading and no setState runs synchronously in an effect"
    - "tab screens stay mounted under a pushed stack screen on web, so e2e checks on shared text filter to visible elements"

key-files:
  created:
    - app/src/components/ProgressRing.tsx
    - app/src/components/SetCard.tsx
    - app/src/components/SetsList.tsx
    - app/src/components/PrimaryButton.tsx
    - app/src/components/__tests__/components.test.tsx
    - "app/src/app/set/[setNum].tsx"
    - app/e2e/sets-list.spec.ts
  modified:
    - app/src/format.ts
    - "app/src/app/(tabs)/index.tsx"
    - app/src/app/_layout.tsx

key-decisions:
  - "The ring draws no fill circle at 0%: a zero-length dash with a round cap paints a dot, and the spec says 0% shows only the track plus the text"
  - "The ring fill uses the whole-number percentage (floor) for its arc, so the arc and the text always agree"
  - "ProgressRing is a single accessible progressbar element (accessible + role + label + value) so React Native Testing Library and screen readers see it as one control"
  - "The Sets tab renders nothing under the header row until the first listSets() resolves, so the empty state never flashes (UI-SPEC)"

patterns-established:
  - "SetCard: surface, radius.card, padding 16, gap 14, pressed -> surfaceRaised, button role labelled '<name>, <setNum>, <n> percent found'"
  - "Back control: 44 x 44 minimum, back icon 20 plus 'Back', router.canGoBack() ? back() : replace('/')"

requirements-completed: [SETS-01, APP-05]

coverage:
  - id: D1
    description: "A stored set shows as a SetCard on the Sets tab: name, '<setNum> · <n> parts' with grouping, 'Not started' while nothing is found, and a 0% ring that screen readers announce as '0 percent found'"
    requirement: SETS-01
    verification:
      - kind: e2e
        ref: "app/e2e/sets-list.spec.ts#a stored set shows as a card with its part count, state line and ring"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/components.test.tsx#SetCard"
        status: pass
    human_judgment: false
  - id: D2
    description: "Percentage edges: floor(100*found/required), 1,499 of 1,500 is 99, only a complete set is 100, required 0 is 0 not NaN, success colour only at 100"
    requirement: SETS-01
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/components.test.tsx#percentFound, #ProgressRing"
        status: pass
    human_judgment: false
  - id: D3
    description: "Non-ASCII names render verbatim, same-name sets are told apart by number, cards keep the order given, the empty state shows when there are no sets"
    requirement: SETS-01
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/components.test.tsx#SetCard, #SetsList"
        status: pass
      - kind: e2e
        ref: "app/e2e/sets-list.spec.ts#an empty Sets tab says so"
        status: pass
    human_judgment: false
  - id: D4
    description: "Tapping a card opens /set/<setNum> with the name, number and Back; an unknown or invalid number shows 'This set isn't on this device.'; the Add set button and cards are at least 44 px high"
    requirement: SETS-01
    verification:
      - kind: e2e
        ref: "app/e2e/sets-list.spec.ts (tapping a card, unknown set number, 44 px high)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The Sets screen matches the mockup's spacing, sizes and colours within DESIGN.md's rules, and the iPad column stays at 640 px"
    requirement: APP-05
    verification: []
    human_judgment: true
    rationale: "Visual fidelity to docs/design/mockups/Main.dc.html cannot be asserted by grep or unit tests. The plan routes this to the end-of-phase human check; no screenshot was compared in this run."

duration: 40min
completed: 2026-11-28
status: complete
plan_head_before: c5cb0909e0b83cb6527848418ea7a421706e0f76
plan_head_after: b9c99346395a34131708622c2574d9889f3e7741
---

# Phase 2 Plan 04: Sets screen with SetCard, ProgressRing and the set screen Summary

**Stored sets show as DESIGN.md SetCards with an SVG ProgressRing (text percentage plus "N percent found" label), under a "Your sets" header with a 44 px Add set button, an empty state, and a placeholder set screen that cards open**

## Performance

- **Duration:** about 40 min (the start time was not captured; estimated from the orchestrator dispatch, about half of it spent waiting on Playwright's web server)
- **Completed:** 2026-11-28T18:24Z
- **Tasks:** 2 (Task 1 a tracer, Task 2 TDD)
- **Files created or modified:** 10 under `app/`

## Accomplishments

- `percentFound` floors and clamps, so 1,499 of 1,500 reads 99% and only a complete set reads 100%. `ProgressRing` draws two `react-native-svg` circles, accent fill (success only at 100%), `border` track, round caps, starting at 12 o'clock. It always has the text percentage and is one `progressbar` element labelled "N percent found" with min 0, max 100, now N.
- `SetCard` and `SetsList` follow the UI-SPEC: name up to 2 lines, "31388-1 · 1,536 parts", "Not started" while nothing is found, ring 64 on the right, `surfaceRaised` while pressed, empty state "No sets yet. Add one to start sorting.".
- The Sets tab now has the screen header, "Your sets" and a `PrimaryButton` "Add set", in a centred 640 px column, and draws nothing under the header until the first `listSets()` resolves.
- `set/[setNum]` shows Back, the name and "<setNum> · <n> parts" for a stored set, and "This set isn't on this device." for an invalid or unknown number. The route parameter is checked with `isValidSetNum` before the lookup.
- 17 component tests and 5 Playwright tests cover every behavior line in the plan.

## Task Commits

1. **Task 1: set card with progress ring on the Sets tab (tracer)** - `cd1f911` (feat)
2. **Task 2: tests** - `c8f7f01` (test)
3. **Task 2: Sets screen header, set screen and PrimaryButton** - `b9c9934` (feat)

The tracer gate was met: the tracer's `<verify>` (typecheck, export, sets-list and add-set e2e) passed end to end before Task 2 started.

## Files Created/Modified

- `app/src/format.ts` - `percentFound`
- `app/src/components/ProgressRing.tsx` - SVG ring with percent text and accessible label
- `app/src/components/SetCard.tsx`, `SetsList.tsx`, `PrimaryButton.tsx` - the Sets screen components
- `app/src/components/__tests__/components.test.tsx` - 17 tests
- `app/src/app/(tabs)/index.tsx` - header, Add set, list, 640 px column
- `app/src/app/set/[setNum].tsx` - the placeholder set screen (D-13)
- `app/src/app/_layout.tsx` - comment only
- `app/e2e/sets-list.spec.ts` - 5 Playwright tests

## Decisions Made

See `key-decisions` above. The two worth repeating: no fill circle at 0% (round-capped zero dash paints a dot), and the ring is one accessible element.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Ring wrapper was not an accessible element**
- **Found during:** Task 2 (component tests)
- **Issue:** `accessibilityRole="progressbar"` on a plain `View` is not exposed to role queries, and on native the label would not group the ring's children.
- **Fix:** added `accessible` to the wrapper.
- **Files modified:** `app/src/components/ProgressRing.tsx`
- **Verification:** `getByRole('progressbar')` test passes.
- **Committed in:** `b9c9934`

**2. [Rule 1 - Bug] Rendering the ring at 0% would paint a dot**
- **Found during:** Task 1 (design check against the UI-SPEC: "At 0% only the track is visible")
- **Issue:** a zero-length `strokeDasharray` with `strokeLinecap="round"` still draws a dot in SVG.
- **Fix:** the fill circle is omitted when the percentage is 0.
- **Files modified:** `app/src/components/ProgressRing.tsx`
- **Committed in:** `cd1f911`

**3. [Rule 3 - Blocking] Set screen lookup tripped `react-hooks/set-state-in-effect`**
- **Found during:** Task 2 (lint)
- **Issue:** the first version called `setState` synchronously inside the effect.
- **Fix:** the result is stored tagged with the set number it answers; invalid numbers and stale results are derived at render, so the effect only sets state from the async callback.
- **Files modified:** `app/src/app/set/[setNum].tsx`
- **Committed in:** `b9c9934`

**4. [Rule 1 - Bug] e2e text matched the hidden Sets tab as well as the set screen**
- **Found during:** Task 2 (e2e)
- **Issue:** on web the tab screen stays mounted under the pushed set screen, so `getByText('Racing Leopard')` resolved to 2 elements.
- **Fix:** the spec filters to visible elements.
- **Files modified:** `app/e2e/sets-list.spec.ts`
- **Committed in:** `b9c9934`

---

**Total deviations:** 4 auto-fixed (3 bugs, 1 blocking). **Impact:** none on scope; all in files the plan lists.

### TDD note

Task 2's behaviors were already implemented by the Task 1 tracer, so the test file did not start RED. To check that the tests have teeth I temporarily changed `Math.floor` to `Math.round` (3 tests failed), forced the accent colour at 100% (1 failed) and showed "Not started" for every set (1 failed), then restored each change. The test commit therefore precedes the commit that makes the `progressbar` role query pass (the `accessible` fix).

## Issues Encountered

- `npm --prefix app run export:test` needs `RUMMAGE_DATA=fixture` in a fresh checkout: without it Metro's data middleware looks for the gitignored `out/v1` and aborts. The plan's verify command omits it. I set it for the export; no code change. (The e2e server already sets it itself.)
- The worktree had no `node_modules`; I ran `npm ci` from the existing lockfile (no package added or changed).

## Known Stubs

None. The set screen's "Pile-by-pile sorting comes in the next update." line is the plan's intended placeholder copy (D-13), replaced in Phase 3.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The Sets screen and set route are ready for plan 02-08 (persistence on the picked engine) and for Phase 3 to replace the set screen.
- Human check still open (end of phase): open the exported app at 390 px next to `docs/design/mockups/Main.dc.html`, add Racing Leopard and 4535-1, and compare header, cards and ring; also check the 640 px column on an 820 px viewport. I did not compare a screenshot in this run.

## Self-Check: PASSED

- Files: `ProgressRing.tsx`, `SetCard.tsx`, `SetsList.tsx`, `PrimaryButton.tsx`, `components.test.tsx`, `set/[setNum].tsx`, `sets-list.spec.ts` all present.
- Commits `cd1f911`, `c8f7f01`, `b9c9934` are on this branch.
- `npm --prefix app test` 102 passed; `npm --prefix app run lint` and `typecheck` clean; `npm --prefix app run e2e` 17 of 17 passed (12 earlier specs plus 5 new).

---
*Phase: 02-app-skeleton-and-storage-spike*
*Completed: 2026-11-28*
