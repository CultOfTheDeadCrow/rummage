---
phase: 05-pwa-and-offline
plan: 08
subsystem: pwa
tags: [safe-area, status-bar, ios-standalone, theme, jest, playwright, gap-closure]

requires:
  - phase: 05-pwa-and-offline
    provides: "05-04 readInstallEnvironment (D-12 standalone and device detection)"
provides:
  - "topClearance tokens (tabFloor 60, headerFloor 54, belowInset 12, belowSystemBand 44) in app/src/theme/tokens.ts"
  - "systemBandApplies, screenTopPadding and useScreenTopPadding('tab' | 'header') in app/src/theme/screenTop.ts"
  - "readSystemStatusBarBand seam: statusBarBand.d.ts, .web.ts (reuses readInstallEnvironment) and .native.ts (false)"
  - "Sets, Shopping list and Settings on useScreenTopPadding('tab')"
  - "app/e2e/status-bar-band.spec.ts with the reusable checkScreen helper and the three tab-screen tests"
affects: [05-09 (header screens, DESIGN.md rule, runbook step 3, UAT test 3 device re-check)]

actuals:
  tasks: 2
  commits: 2
plan_head_before: 0c67e20a2466e70186b1ff21a074cd34d3e505b6
plan_head_after: bf9b1a5
commits: 2

tech-stack:
  added: []
  patterns:
    - "Layout numbers that are not DESIGN.md spacing live in a separate token group (topClearance) next to space, not inside it"
    - "Platform detection for layout sits behind a .web.ts / .native.ts seam declared in a .d.ts, so Jest can mock the module path and still requireActual each side"

key-files:
  created:
    - app/src/theme/screenTop.ts
    - app/src/theme/statusBarBand.d.ts
    - app/src/theme/statusBarBand.web.ts
    - app/src/theme/statusBarBand.native.ts
    - app/src/theme/__tests__/screenTop.test.tsx
    - app/e2e/status-bar-band.spec.ts
  modified:
    - app/src/theme/tokens.ts
    - app/src/app/(tabs)/index.tsx
    - app/src/app/(tabs)/shopping.tsx
    - app/src/app/(tabs)/settings.tsx

key-decisions:
  - "Installed iOS (iPhone or iPad, standalone) uses max(floor, inset + 44); everything else keeps max(floor, inset + 12). 44 clears the measured band (inset + 35) with about 9 px to spare"
  - "index.html is unchanged: black-translucent and viewport-fit=cover stay, so no device has to re-add the app"

requirements-completed: []

completed: 2026-12-02
status: complete
---

# Phase 5 Plan 08: Shared top-clearance rule and the three tab screens Summary

**One top-clearance rule (`topClearance` tokens plus `useScreenTopPadding`) behind a `statusBarBand` platform seam. All three tabs use it, so on an installed iPhone the titles start at 91 px, below the iOS status-bar band. Browser tabs and native builds keep exactly today's layout. Jest and Playwright pin the rule.**

## Accomplishments

- `tokens.ts` gained `topClearance`, kept out of `space` because `space` must match DESIGN.md value for value.
- `screenTop.ts`: `systemBandApplies(env)` is true only for an iPhone or iPad running standalone. `screenTopPadding(inset, kind, band)` returns `max(floor, inset + gap)` and treats NaN, negative and infinite insets as 0. `useScreenTopPadding(kind)` reads the safe-area inset and the band flag.
- `statusBarBand.web.ts` reuses `readInstallEnvironment` (D-12). `statusBarBand.native.ts` returns false.
- Sets, Shopping list and Settings no longer compute `insets.top` themselves.
- `screenTop.test.tsx` covers every behaviour bullet: installed iPhone 91, installed iPad 68, landscape floors 60 and 54, browser and native unchanged, inset at least +35 for 20 to 62, unusable insets, and both seams.
- `status-bar-band.spec.ts` measures each tab in installed and browser modes with a stubbed inset.

## Task Commits

1. **Task 1 (tracer): rule, tokens, seam, Sets title, e2e spec** - `f97cf7c` (feat)
2. **Task 2: Jest pins the rule; Shopping list and Settings on the hook** - `bf9b1a5` (test)

## Local gate results

| Gate | Result |
| ---- | ------ |
| `npm --prefix app test -- src/theme` | 2 suites, 51 passed |
| `npm --prefix app test` | 35 suites, 681 passed |
| `typecheck`, `lint`, `format:check` | clean |
| `RUMMAGE_DATA=fixture export:test` | 38 precache entries, 2626.2 KiB |
| Playwright: status-bar-band, install-banner, shell, storage-row | 30 passed |
| `git diff --quiet` on index.html, package.json, package-lock.json | unchanged |

Acceptance greps: theme test files 2, `useScreenTopPadding('tab')` in Shopping and Settings 2, `insets.top` in them 0, `systemBandApplies` in the test 8.

## Deviations from Plan

None in content. The plan was carried out as written.

## Issues Encountered

- **Interrupted executor, corrupt commit (recovered 2026-12-02).** The original executor committed Task 2 as `e0bcbe4` at 21:32 on 2026-12-01. The session then stopped abruptly (most likely the WSL VM), so 7 loose objects were left as empty files, including that commit and the `screenTop.test.tsx` blob, and no SUMMARY was written. `main` did not reach any of them. Recovery steps:
  - Moved the empty objects aside, so git would write the objects again instead of treating them as already present.
  - Reset the branch to the intact Task 1 commit `f97cf7c`. The worktree files were intact.
  - Checked the four Task 2 files against the plan.
  - Ran every gate above.
  - Recommitted Task 2 as `bf9b1a5` and checked that all of the plan's objects are present.
- The full Playwright suite, `sh deploy/smoke.sh` and the device re-check are scheduled for the end of plan 05-09.

## Known Stubs

None. Until 05-09 runs, the header screens (Add set, the set screen header, the sorting header) still use today's formula. The plan intends this, and nothing regresses in between.

## Threat Flags

None. T-05-16 is covered by the Jest NaN, -5 and Infinity cases. T-05-17 is accepted: the e2e stubs live only in app/e2e.

## Self-Check: PASSED

The created and modified files exist. Commits f97cf7c and bf9b1a5 are ancestors of HEAD, the acceptance greps return the expected counts, and the gates above pass.
