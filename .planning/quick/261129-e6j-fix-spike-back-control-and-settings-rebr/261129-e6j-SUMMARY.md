---
phase: quick-261129-e6j
plan: 01
subsystem: app-ui
tags: [back-button, spike, settings, footnote, e2e]
requires: []
provides:
  - "Shared BackButton and HEADER_TOP (app/src/components/BackButton.tsx)"
  - "Back control on /spike (enabled page and not-enabled note)"
  - "Settings Rebrickable / non-affiliation footnote"
affects: [app/src/app/set/[setNum].tsx, app/src/spike/SpikeScreen.tsx, app/src/app/spike.tsx, "app/src/app/(tabs)/settings.tsx"]
tech-stack:
  added: []
  patterns: ["one shared Back control for stack screens"]
key-files:
  created: [app/src/components/BackButton.tsx]
  modified:
    - app/src/spike/SpikeScreen.tsx
    - app/src/app/spike.tsx
    - app/src/app/set/[setNum].tsx
    - app/src/app/(tabs)/settings.tsx
    - app/e2e/spike.spec.ts
    - app/e2e/shell.spec.ts
decisions:
  - "BackButton takes no props and is never disabled: it is the way out of the page, even during a benchmark run"
  - "HEADER_TOP exported from BackButton.tsx (lint accepted it); add.tsx keeps its own local constant"
metrics:
  tasks: 3
  completed: 2026-11-29
status: complete
actuals:
  tokens: 6000
  tasks: 3
  commits: 3
plan_head_before: 0fccf8600180d87b29f7034f87d2ffacd4809a5e
plan_head_after: 542133260574bc2ec5cfd518f98a8e5673e2cc13
---

# Quick 261129-e6j: Spike Back control and Settings footnote Summary

Shared `BackButton` (extracted from the set placeholder) now gives /spike a 44 x 44 Back that returns to Settings, plus the exact Rebrickable / non-affiliation footnote below the Settings card.

## What changed

- `BackButton.tsx`: Pressable with back icon 20 + "Back" (body 600), `router.canGoBack() ? back() : replace('/')`, never disabled; exports `HEADER_TOP = 54`.
- `SpikeScreen.tsx`: `<BackButton />` first in the content column; header padding `Math.max(HEADER_TOP, insets.top + space.l)`.
- `spike.tsx` (not-enabled note): Back plus set-placeholder layout and padding; fixed 80 px top padding removed.
- `set/[setNum].tsx`: inline Back replaced by `<BackButton />`; unused imports removed; behaviour unchanged.
- `settings.tsx`: footnote (caption, textMuted, marginTop `space.xl`, lineHeight 18), U+2019 apostrophe.
- e2e: spike Back to Settings (44 x 44 check), deep-link Back to Sets, Back enabled while busy; Settings footnote test at 320 x 568 (below card, above tab bar, wraps, build stamp in viewport) and footnote check on the settings deep link.

## Commits

- 28de9d4 fix(quick-261129-e6j): add a shared Back control to the spike page
- 727fcc2 fix(quick-261129-e6j): Back on the spike note and shared BackButton on the set screen
- 5421332 fix(quick-261129-e6j): add the Rebrickable and non-affiliation footnote to Settings

## Verification

- `npm run -s lint`, `npm run -s typecheck`, `npx prettier --check .`: clean.
- `npx jest`: 8 suites, 159 tests passed.
- `RUMMAGE_DATA=fixture npm run -s export:test` then `RUMMAGE_DATA=fixture npm run -s e2e`: 32 passed.

## Deviations from Plan

None - plan executed as written. The not-enabled spike note branch is not e2e-covered because the e2e build always has the spike enabled (checked by typecheck/lint and code review only).

## Known Stubs

None.

## Self-Check: PASSED
