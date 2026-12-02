---
phase: 05-pwa-and-offline
plan: 09
subsystem: pwa
tags: [safe-area, status-bar, ios-standalone, playwright, docs, gap-closure]

requires:
  - phase: 05-pwa-and-offline
    provides: "05-08 topClearance tokens, useScreenTopPadding, statusBarBand seam, checkScreen e2e helper"
provides:
  - "Add set, the set screen's loading/missing header and the sorting header on useScreenTopPadding('header')"
  - "The two dev-only spike pages on the same hook; the exported HEADER_TOP (54) constant removed from BackButton.tsx"
  - "status-bar-band.spec.ts covering all six screens in browser and installed modes"
  - "DESIGN.md Layout rules installed-iOS sub-bullet; operations.md step 3 sharpness check"
affects: [phase-end UAT test 3 device re-check (iPhone 14, iPad)]

actuals:
  tasks: 3
  commits: 3
plan_head_before: 63c75925452e7db10ef3994f4377ab7d5d3ee55a
plan_head_after: 747bff4
commits: 3

tech-stack:
  added: []
  patterns:
    - "Screens inside the root Stack (Add set, set screen) cannot rely on the web SafeAreaProvider for a browser-tab inset; the installed-app path reads env(safe-area-inset-top) itself"

key-files:
  created: []
  modified:
    - app/src/app/add.tsx
    - app/src/app/set/[setNum].tsx
    - app/src/components/SortingHeader.tsx
    - app/src/components/BackButton.tsx
    - app/src/app/spike.tsx
    - app/src/spike/SpikeScreen.tsx
    - app/e2e/status-bar-band.spec.ts
    - docs/design/DESIGN.md
    - docs/operations.md

key-decisions:
  - "checkScreen gained a browserReadsInset flag (default true). Stack screens pass false and assert the browser tab stays at the bare floor, which is today's behaviour"

requirements-completed: []

completed: 2026-12-02
status: complete
---

# Phase 5 Plan 09: Header screens on the shared top-clearance rule Summary

**Add set, the set screen header, the sorting header and the dev spike pages now take their top padding from `useScreenTopPadding('header')`. On an installed iPhone their first row starts at 91 px, below the iOS status-bar band. Browser tabs and native builds keep today's padding. The 54 px constant is gone, and the rule is written into DESIGN.md and the device-check runbook.**

## Accomplishments

- All six app screens plus the two spike pages use one rule. `grep` counts: `HEADER_TOP` 0, `insets.top` outside `screenTop.ts` and tests 0, `useScreenTopPadding('header')` in 5 files, `('tab')` in 3.
- `status-bar-band.spec.ts` measures Add set (Cancel, search field), the missing-set screen (Back) and the sorting header (Back to sets, set name) in three modes each (browser no inset, browser with a 47 px inset, installed with a 47 px inset).
- DESIGN.md "Layout rules" records the installed-iOS rule and points at `topClearance`. operations.md step 3 asks for sharp titles and top controls below the darkened band.
- `app/public/index.html`, `package.json` and `package-lock.json` are unchanged.

## Task Commits

1. **Task 1 (tracer): Add set on the rule, e2e** - `4ba6233` (feat). RED shown first: with the old formula the installed-mode assertion failed at 37 px off (Cancel at 54 + 2 instead of 91 + 2), browser modes passed.
2. **Task 2: set screen header and sorting header** - `45cbb09` (feat)
3. **Task 3: spike pages, constant removal, docs** - `747bff4` (refactor)

## Gate results

| Gate | Result |
| ---- | ------ |
| `npm --prefix app test` | 35 suites, 681 passed |
| `typecheck`, `lint`, `format:check` | clean |
| Full `RUMMAGE_DATA=fixture npm --prefix app run e2e` (chromium + pwa) | 120 passed |
| `sh deploy/smoke.sh` | not run in this worktree (needs Docker); left to the orchestrator and phase-end push |
| Device re-check (UAT test 3) | pending: needs the iPhone 14 and iPad after the phase-end push and a green Deploy |

## Deviations from Plan

**1. [Rule 1 - Bug in the plan's test] Browser-mode inset expectation is wrong for Stack screens**
- **Found during:** Task 1 (RED run, before any code change)
- **Issue:** the plan expects a browser tab with a stubbed 47 px inset to give `max(54, 47 + 12)` on Add set. The web `SafeAreaProvider` reached by routes inside the root Stack hands out zero insets without measuring (only the tab layout measures), so on `/add` and `/set/*` a browser tab shows the bare 54 floor whatever the stub says. That is today's behaviour before and after this plan, and a real Safari tab has a zero top inset anyway.
- **Fix:** `checkScreen` takes `browserReadsInset` (default `true`). Add set, the missing-set screen and the sorting header pass `false`, so mode (b) asserts the position is unchanged from mode (a). Mode (c), installed, is unchanged and proves the 91 px start through `useScreenTopPadding`'s own env(safe-area-inset-top) read. The no-change-in-a-browser-tab prohibition is still pinned.
- **Files modified:** `app/e2e/status-bar-band.spec.ts`
- **Commit:** `4ba6233`

**2. [Rule 1 - Bug in the test] Sorting-header test did not wait for the set to be stored**
- **Found during:** Task 2
- **Issue:** `addSetFromSearch` returns after the click, before the download and store finish, so `/set/1403-1` showed "This set isn't on this device."
- **Fix:** wait for the "1403-1 · 3 parts" card text on the Sets tab before measuring.
- **Commit:** `45cbb09`

## Issues Encountered

- Playwright runs take about 4.5 minutes each here because the two web servers start slowly in this worktree; results were otherwise stable.
- The node_modules directory was copied from the main checkout (gitignored, not committed).

## Known Stubs

None.

## Threat Flags

None. T-05-18 is mitigated: the 54 floor remains in `topClearance.headerFloor` and the e2e spec checks every header control in all three modes.

## Self-Check: PASSED

The nine modified files exist; commits 4ba6233, 45cbb09 and 747bff4 are ancestors of HEAD; the acceptance greps return the expected counts (0, 0, 5, 3, 1, 1) and `git diff` on index.html and the package files is empty.
