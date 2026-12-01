---
phase: 05-pwa-and-offline
plan: 07
subsystem: pwa
tags: [manifest, icons, apple-meta, jest, runbook, device-check]

requires:
  - phase: 05-pwa-and-offline
    provides: "05-01 manifest, sw.js and deploy checks; 05-04 install tip; 05-05 update banner and Storage row; 05-06 resume and removal"
provides:
  - "Manifest with a stable id '/' and index.html with mobile-web-app-capable"
  - "pwaAssets.test.ts pinning manifest keys, icon pixel sizes, Apple tags and the no-trademark rule"
  - "make-icons.py recorded as drawing the final PWA icons (amber ring, user choice)"
  - "docs/operations.md '## Offline device check' runbook for iPhone and iPad"
affects: [phase 5 verification (four pending device checks), 06 sync restore checks]

actuals:
  tokens: 14000
  tasks: 3
  commits: 2
plan_head_before: 4be1b005081da0b6865437d7c53d582708cf271b
plan_head_after: 987c3e982213bf36803743fca5214b9095583dc4
commits: 2

tech-stack:
  added: []
  patterns:
    - "Static installability facts pinned by a node-environment Jest test that reads public/ files and PNG IHDR bytes"

key-files:
  created:
    - app/src/offline/__tests__/pwaAssets.test.ts
  modified:
    - app/public/manifest.webmanifest
    - app/public/index.html
    - app/scripts/make-icons.py
    - docs/operations.md

key-decisions:
  - "Home Screen icon: the amber ring stays as the final mark (user choice), so the three PNG files are unchanged and make-icons.py has no --source option"

requirements-completed: [OFFL-01, OFFL-06]

duration: 40min
completed: 2026-12-01
status: complete
---

# Phase 5 Plan 07: Installability hardening and the offline device check Summary

**Manifest id '/' plus mobile-web-app-capable, a Jest test that pins every installability fact (manifest, icon pixel sizes, Apple tags, no trademark), every local gate green including the production-image smoke run, and a repeatable iPhone/iPad "Offline device check" runbook.**

## Checkpoint decisions

Home Screen icon: ring (user choice, 2026-12-01, "for now")

The orchestrator put Task 1 to the user and passed the answer in; no checkpoint was returned. Because the choice is `ring`, `app/public/apple-touch-icon.png`, `icon-192.png` and `icon-512.png` are unchanged and the `--source` option (new-mark path) was not built. The `--source` mitigation for T-05-14 therefore has no code to guard. If the user later supplies a mark, adding it is a new small task and every family device must remove and re-add the app.

## Accomplishments

- `manifest.webmanifest` gained `"id": "/"`; `index.html` gained `<meta name="mobile-web-app-capable" content="yes" />` right after the Apple one (RESEARCH A1).
- `make-icons.py` docstring now says it draws the final PWA icons and records the 2026-12-01 choice; no "temporary" or "Phase 5 owns" wording remains. Drawing code unchanged.
- `pwaAssets.test.ts` (13 tests, node environment): manifest id/start_url/scope/display, no `/lego/i` in manifest names, index.html and app.json names, the 192 and 512 icons listed in the manifest with exact pixel sizes read from the PNG IHDR, apple-touch-icon 180x180, and the six Apple/viewport/manifest-link fragments in index.html.
- `docs/operations.md` has `## Offline device check` between "Deploy to staging" and "Nightly data": steps 0 to 10 with the expected result after each, using the app's real copy strings (checked by grep against `app/src`: "Saving for offline", "not saved for offline", "No connection. Try again", "A new version is ready", "Your sets", "at the top right", "7 days").

## Task Commits

1. **Task 1 (checkpoint:decision): icon choice** - no commit; answered `ring` by the orchestrator.
2. **Task 2 (tracer): manifest id, Apple tag, icon docs, pwaAssets test** - `3ad8351` (feat)
3. **Task 3: Offline device check runbook** - `987c3e9` (docs)

**Plan metadata:** the commit adding this file (docs).

## Local gate results (Task 2 verify)

| Gate | Result |
| ---- | ------ |
| pwaAssets.test.ts | 13 passed |
| `npm --prefix app run format:check` | all files formatted |
| `npm --prefix app run lint` | clean |
| `npm --prefix app run typecheck` | clean |
| `npm --prefix app test` | 32 suites, 611 tests passed |
| export (`EXPO_PUBLIC_BUILD_ID=test EXPO_PUBLIC_SPIKE=1`, `--clear`) + build-sw | 38 precache entries, 2623 KiB |
| Playwright (`npm run e2e`, both projects) | 114 passed |
| `sh -n deploy/check.sh`, `sh -n deploy/smoke.sh`, `sh deploy/smoke.sh` | ended with `rummage checks ok` and `smoke ok`; printed `PASS web sw.js: 200 javascript, no-cache, update listener and image route present` |

Acceptance greps: `"id": "/"` 1, `name="mobile-web-app-capable"` 1, `Phase 5 (OFFL-01) owns` 0, `lego` in the manifest 0, `## Offline device check` 1, `Open as Web App` and `Larger Text` present, `PASS live web sw` present.

## Deviations from Plan

None - plan executed exactly as written, with Task 1 answered `ring` by the orchestrator (so the plan's `new-mark` branch was not taken).

## Issues Encountered

- One Expo export was run by mistake against the main checkout's `app/` directory (a wrong `cd` path) before the correct run in the worktree. It only regenerated the gitignored `app/dist` there (built from the same commit contents plus nothing tracked); no tracked file in the main checkout changed. The orchestrator may want to know that `/home/reset/Coding/rummage/app/dist` is a fresh fixture export with build id `test`.
- `docs/operations.md` is outside the app's Prettier scope (the app's Prettier run on it reports a style warning that CI does not check); the new section follows the file's existing plain style.
- The worktree needed a real copy of `app/node_modules`; it was removed before the final status check.

## Pending device verification (end-of-phase UAT, not run here)

These need a real iPhone and iPad after the phase is merged, main is pushed and the staging deploy is green. Nothing was pushed, deployed or promoted from this plan. Results: not yet run.

1. **Install (runbook steps 0 to 3):** `check.sh --live` for the phase commit ends with `rummage checks ok` and `PASS live web sw`; the install tip shows the iPhone steps on iPhone and the top-right steps on iPad, wraps with Larger Text, stays dismissed after reload; the installed app shows the amber ring icon, readable status bar, nothing under the notch or home indicator, no tip.
2. **Download and Retry (steps 4 and 5, iPhone):** largest set goes from "Saving for offline · n / N" to nothing with no image left unsaved by rate limiting (RESEARCH A6); taps stay instant; the line wraps with Larger Text; offline Retry shows "No connection. Try again when you're online." without opening the set; Settings Storage shows a word (record Protected or Not protected, RESEARCH A8) and the build id.
3. **Airplane mode and reboot (steps 6, 7 and 10, iPhone then iPad):** with no connection after a force-quit and after a reboot, the Sets list, set, piles, tile pictures and a tapped count work, and the count survives the reboot (RESEARCH A2, A3).
4. **Removal and update (steps 8 and 9):** removal names the set and counts and returns to Sets; re-adding starts at 0 and downloads again; after the next deploy the banner appears on resume and Reload lands on the same set and pile, scrolled to the top, with the new build id (RESEARCH A4, D-11).

Carried from 05-06: check on the iPhone that the start-up resume of a large set does not disturb the first screen, that removal of a large set deletes its images promptly, and what the installed app does on a start with the network off.

## Known Stubs

None.

## Threat Flags

None. T-05-14 (make-icons `--source`) does not apply because the choice was `ring` and no `--source` code exists. T-05-15 is honoured: nothing was promoted, no infra repo or shared infrastructure was touched, and the runbook targets staging only.

## Self-Check: PASSED

Created and modified files exist (pwaAssets.test.ts, manifest, index.html, make-icons.py, docs/operations.md); commits 3ad8351 and 987c3e9 are ancestors of HEAD; acceptance greps return the expected counts; the full gate set above passed.
