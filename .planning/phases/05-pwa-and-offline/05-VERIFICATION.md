---
phase: 05-pwa-and-offline
verified: 2026-12-01T15:05:00Z
status: human_needed
score: 3/5 must-haves verified
covered_files:
  - ".planning/phases/05-pwa-and-offline/05-01-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-01-SUMMARY.md"
  - ".planning/phases/05-pwa-and-offline/05-02-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-02-SUMMARY.md"
  - ".planning/phases/05-pwa-and-offline/05-03-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-03-SUMMARY.md"
  - ".planning/phases/05-pwa-and-offline/05-04-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-04-SUMMARY.md"
  - ".planning/phases/05-pwa-and-offline/05-05-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-05-SUMMARY.md"
  - ".planning/phases/05-pwa-and-offline/05-06-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-06-SUMMARY.md"
  - ".planning/phases/05-pwa-and-offline/05-07-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-07-SUMMARY.md"
  - "app/public/index.html"
  - "app/public/manifest.webmanifest"
  - "app/scripts/build-sw.mjs"
  - "app/src/offline/applyUpdate.ts"
  - "app/src/offline/imageDownloader.ts"
  - "app/src/offline/offlineDownloads.ts"
  - "app/src/offline/serviceWorker.web.ts"
  - "docs/operations.md"
covered_digest: "v4:sha256:5381f38840ade6814ac1126823d4f3c8571e39e924d4d8d60c70692c13ebf2ef"
behavior_unverified: 1
overrides_applied: 0
behavior_unverified_items:
  - truth: "Reload from the update banner hands over to the new worker, drains the last count writes and reloads onto the same set and pile without losing a tap (CR-01, WR-01, D-10, D-11)"
    test: "On the installed iPhone and iPad, deploy a second build to staging, bring the app back to the foreground online, open a set on a pile other than the first, tap a count and immediately tap Reload"
    expected: "App reloads once, lands on the same set and pile at the top, the count tapped just before Reload is stored, Settings shows the new build id; if the handover stalls the banner offers Reload again after about 10 s"
    why_human: "The freeze/drain/handover ordering is only proven by Jest with fakes and by Chromium Playwright. The CR-01 and WR-01 fixes (dc945a8, b3ed690) are marked 'requires device verification' in 05-REVIEW-DISPOSITION.md, and iOS service worker activation and unload timing cannot be reproduced off-device."
human_verification:
  - test: "Step 0: push main (it is 54 commits ahead of origin/main), wait for the Deploy run, then run `sh deploy/check.sh --live --web https://rummage-staging.infinite-sidequests.dev --build-id <sha>`"
    expected: "Ends with `rummage checks ok` and includes `PASS live web sw`"
    why_human: "Needs the push and a green staging deploy first; not done yet (OFFL-02 live)"
  - test: "Steps 1-2 (iPhone Safari, iPad Safari, Mac Safari): open staging in a normal tab, check the install tip, turn Larger Text one step up, dismiss and reload"
    expected: "iPhone shows the iPhone steps and the 7-day sentence; iPad says 'at the top right of the screen'; Mac shows no tip; the tip wraps without covering the dismiss control or 'Your sets'; the dismissal holds after reload"
    why_human: "Real device detection and Larger Text layout (OFFL-05, OFFL-01)"
  - test: "Step 3 (iPhone and iPad): Share, Add to Home Screen with 'Open as Web App' on, open the icon"
    expected: "Final amber ring icon, readable status-bar text on dark, nothing under the notch or home indicator, tab bar clears the home indicator, no install tip (OFFL-01)"
    why_human: "Visual and iOS-specific; OFFL-01 stays unmarked until this passes"
  - test: "Step 4 (installed app, online): add the largest family set, watch the card, open another set and tap counts meanwhile; read Settings, Storage"
    expected: "Card goes from 'Saving for offline - n / N' to nothing with no 'not saved' line left by rate limiting; taps stay instant; progress line wraps with Larger Text; Storage reads Protected or Not protected (write down which); build id shown"
    why_human: "Real proxy pacing at about 12 requests per second, real Safari performance, and what iOS answers to persist() (OFFL-04, SETS-04, RESEARCH A6, A8)"
  - test: "Step 5: start a second set's download, then airplane mode; tap Retry; turn airplane mode off; tap Retry"
    expected: "Card shows 'N images not saved for offline' and Retry; offline Retry says 'No connection. Try again when you're online.' and does not open the set; online Retry clears the line"
    why_human: "Real network cut on device"
  - test: "Step 6 (iPhone and iPad per step 10): airplane mode on, force-quit the installed app, reopen it"
    expected: "Sets list, set, every pile and the tile pictures (not only part numbers) show; + and - taps both work (OFFL-06, SETS-04, ROADMAP SC 5)"
    why_human: "Real device only; this is the phase goal"
  - test: "Step 7 (iPhone and iPad): with airplane mode still on, restart the device, open the icon"
    expected: "Step 6 again, and the count tapped in step 6 is still there (survives a reboot; OFFL-06, RESEARCH A3)"
    why_human: "Real reboot; OFFL-06 stays unmarked until this passes"
  - test: "Step 8: airplane mode off, remove a set from the '...' menu, then add it again"
    expected: "Dialog names the set and its counts; you land on Sets; re-added set starts at 0 found and its images download again (SETS-05)"
    why_human: "Real-device confirmation of the removal flow and image cleanup"
  - test: "Step 9: push a later commit, wait for Deploy, bring the installed app to the foreground online without relaunching; open a set on a non-first pile; tap Reload (this is also the CR-01/WR-01 check)"
    expected: "'A new version is ready - Reload' appears within a minute; Reload lands on the same set and pile at the top; Settings shows the new build id"
    why_human: "iOS service worker update behaviour (RESEARCH A4, D-11)"
re_verification: false
---

# Phase 5: PWA and Offline Verification Report

**Phase Goal:** A set added on an iPhone or iPad works fully offline as an installed home-screen app, images included, and survives a reboot.
**Verified:** 2026-12-01
**Status:** human_needed
**Re-verification:** No, initial verification

## Summary

Every part of the goal that can be checked off a device is built, wired, and passes its tests. The phase goal itself (iPhone and iPad, installed, airplane mode, after a reboot) has not been run on real hardware, so it is not claimed as achieved. No gaps were found. OFFL-01 and OFFL-06 stay Pending in REQUIREMENTS.md, which is correct.

## Goal Achievement

### Observable Truths (ROADMAP success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Install from Safari gets a proper icon, status-bar styling and safe-area layout; a dismissible banner explains install and the 7-day wipe in a plain Safari tab | PRESENT, device check pending (human) | `public/manifest.webmanifest` has id/start_url/scope `/`, display standalone, 192 and 512 icons; `public/index.html` has `viewport-fit=cover`, `apple-mobile-web-app-capable`, `black-translucent`, `apple-touch-icon` (180x180 confirmed with `file`), manifest link; no "lego" in manifest, index.html or app.json; Jest `pwaAssets.test.ts` pins it. `InstallBanner` is mounted only in `(tabs)/index.tsx`; `install-banner.spec.ts` covers iPhone, iPad, Mac, Android, 7-day boundary (6 and 8 days), unreadable storage, 320 px. The real icon, status bar and notch/home-indicator behaviour on an iPhone and iPad is not testable here. |
| 2 | Adding a set downloads its data and every part image with visible progress; afterwards it opens with no connection | VERIFIED (Chromium); real device pending | `app/add.tsx:114` calls `getOfflineDownloads().enqueueSet`; `imageDownloader.ts` is substantive (6 in flight, 80 ms gap, 429 pause, 3 tries, 404 = no image, quota stop, cancel); stores via `imageCache.web.ts` into `rummage-img-v1`, the cache the worker serves; `SetCard` renders `SetOfflineStatus`. pwa e2e: "a set added online opens offline and a tap is stored", "a cached image is served offline and a 404 is never cached"; `offline-prefetch.spec.ts` (7 tests) and `offline-resume.spec.ts` (5 tests) pass in the orchestrator's 114/114 run. |
| 3 | Workbox SW precaches the shell, serves set files and images cache-first and `meta.json` network-first, and is itself `no-cache` | VERIFIED | `scripts/build-sw.mjs` uses `generateSW` with `skipWaiting:false`, `clientsClaim:true`, precache of `**/*`, `/img/` CacheFirst (200 only, no expiration), `meta.json` NetworkFirst, `sets/index.json` NetworkFirst (5 s timeout, WR-06), set files CacheFirst. Built `dist/sw.js` contains all four cache names and `SKIP_WAITING`. `export` and `export:test` end with `build-sw.mjs`; `deploy/web/Dockerfile:22` runs it last. `deploy/check.sh:250-257` asserts sw.js 200, JS, no-cache. `sh deploy/smoke.sh` re-run now: `rummage checks ok`, `smoke ok`. pwa Playwright project re-run now: 14/14 pass (incl. `sw-build.spec.ts` precache-matches-export, `update.spec.ts`). Live (staging) `PASS live web sw` not yet run. |
| 4 | Removing a set deletes cached images no other set uses; Settings shows whether persistent storage was granted by `persist()` on first start | VERIFIED | `app/set/[setNum].tsx:112-122`: cancel download, `removeSet` (tombstone, restore on failure per WR-05), then `dropImages(removed.unusedImageUrls)`; `removeSet` reference-checks live sets (contract cases, `remove-images.spec.ts` "deletes the images no other set uses and keeps shared ones", sweep of leftovers on next start). `OfflineStartup` (mounted in `_layout.tsx:47`) calls `requestPersistentStorage()` on each start, never from Settings; `settings.tsx` StorageRow shows Protected / Not protected / Unknown as words (`storage-row.spec.ts`, 9 tests). What iOS actually answers is a device observation. |
| 5 | On a real iPhone and iPad running the installed app, a previously added set works in airplane mode, including after a reboot | NOT RUN (human) | No real-device check has been run. Chromium offline reload and an offline add are green, but iOS Safari storage and cache behaviour across force-quit and reboot is exactly what this criterion asks for. Runbook exists: `docs/operations.md` "Offline device check" (steps 0-10). |

**Score:** 3/5 truths verified (2 and 3 and 4 count; 1 and 5 depend on devices). SC 2 is verified in Chromium only, so its real-device half is carried in the human list below.

### Plan-level must-haves (spot-checked against the code)

| Area | Status | Evidence |
|------|--------|----------|
| 05-01 SW build, registration, never reloads itself | VERIFIED | `serviceWorker.web.ts`: production-only registration, `updateViaCache:'none'`, update check on resume; the only reload follows `activateWaitingWorker()` (`reloadRequested` gate, Pitfall 4). pwa test "the first install does not reload the page" passes. |
| 05-02 Remove set | VERIFIED | `OverflowMenu` in `SortingHeader`, `ConfirmDialog` in the set screen, tombstone and fresh re-add covered by repository contract cases in both engines. |
| 05-03 Prefetch | VERIFIED | See SC 2. Only same-origin `/img/` URLs fetched (`imageUrls.ts`); status 200 only is stored. |
| 05-04 Update banner | VERIFIED in code and Chromium; handover on iOS unproven | `UpdateBanner` mounted above the tab bar and in the set screen; `applyUpdate` drains, freezes writes, drains again, activates; `onControllerChange` drains once more before `location.reload()`; give-up after 10 s or `redundant` (WR-01). Jest `applyUpdate.test.ts` (9) and `serviceWorker.test.ts` (8) pass; pwa `update.spec.ts` (7) passes. |
| 05-05 Install tip and Storage row | VERIFIED | See SC 1 and SC 4. |
| 05-06 Resume, backfill, image_gone, removal cleanup | VERIFIED | `OfflineStartup` starts `startOfflineBootstrap` after `BOOTSTRAP_DELAY_MS`; `offlineDownloads` guards removed sets (WR-03) and sweep claims (WR-04); `image_gone` Dexie v3 mark; `offline-resume.spec.ts` and `remove-images.spec.ts` pass. |
| 05-07 Icons, manifest, runbook | VERIFIED (static) | PNG sizes 180/192/512 confirmed; runbook present. Staging `--live` and device tasks not done. |

### Requirements Coverage

All 8 IDs in the phase appear in a PLAN's `requirements` field and in REQUIREMENTS.md; none are orphaned.

| Requirement | Source Plan | Status | Evidence |
|-------------|-------------|--------|----------|
| OFFL-01 | 05-07 | NEEDS HUMAN (correctly Pending) | Manifest, Apple tags, icons and tests present; the on-device install check is outstanding. |
| OFFL-02 | 05-01, 05-04 | SATISFIED locally; live run pending | See SC 3. REQUIREMENTS.md marks Complete; the staging `PASS live web sw` run still follows the push. |
| OFFL-03 | 05-03 | SATISFIED | Images cached at add time, not on first view (`enqueueSet` in `add.tsx`). |
| OFFL-04 | 05-05 | SATISFIED | `persist()` on start, Settings row. The recorded iOS answer is still to be written down in step 4. |
| OFFL-05 | 05-05 | SATISFIED | Banner and 7-day rule under test; real-device wording check in steps 1-2. |
| OFFL-06 | 05-07 | NEEDS HUMAN (correctly Pending) | Not run. |
| SETS-04 | 05-03, 05-06 | SATISFIED | Download with progress, resume and backfill; real proxy pacing check in step 4. |
| SETS-05 | 05-02, 05-06 | SATISFIED | Removal plus unused-image deletion. |

### Behavioral Spot-Checks and Gates (run in this verification)

| Check | Result | Status |
|-------|--------|--------|
| `npx jest` | 34 suites, 638 tests pass | PASS |
| `npm run typecheck` | clean | PASS |
| `npx playwright test --project=pwa` | 14 passed | PASS |
| `sh deploy/smoke.sh` | `rummage checks ok`, `smoke ok` | PASS |
| `dist/sw.js` content | four cache names, `SKIP_WAITING` present | PASS |
| Orchestrator-reported (not re-run): lint, format:check, full Playwright 114/114, `cargo test --locked` | clean / pass | accepted |

### Probe Execution

No phase-declared `probe-*.sh` scripts. Skipped.

### Anti-Patterns Found

Scan of the 79 non-image files changed since the phase began (src, scripts, e2e, public, deploy, docs): no `TBD`, `FIXME`, `XXX`, `TODO`, `HACK` or `PLACEHOLDER` markers. No stubs; every offline module is implemented and imported.

### Code review state

CR-01 and WR-01..06 are fixed in dc945a8..b1e6fea, each with Jest coverage. Nine info findings are open and none blocks the goal. Two touch the phase's subject and are worth a look before relying on it:

- IN-05: a removed set's JSON stays in `rummage-data-v1` and is served stale on re-add (also a Phase 8 hazard already noted in `build-sw.mjs`).
- IN-09: an update activated from another tab leaves this tab on the old bundle with a stale banner.
- IN-07 (no maskable icon) affects Android only; IN-01..04, 06, 08 are polish and accessibility details.

### Flagged prohibitions

Judgment-tier prohibitions (05-02 and 05-04 "never by colour alone") were not machine-checked: unverified-prohibition, human review recommended during the device check (read the banner and menu with colour vision in mind). The test-tier prohibitions (no reload without the tap, no deletion of shared images, no fetch at start-up offline, no "LEGO" in branding) each have a named test that passes.

### Human Verification Required

Run the "Offline device check" in `/home/reset/Coding/rummage/docs/operations.md` after the phase-end push. As a checklist:

1. Push main (54 commits ahead), wait for the Deploy run, run `deploy/check.sh --live` for that sha: `rummage checks ok` and `PASS live web sw` (step 0).
2. iPhone and iPad Safari: install tip variants, Larger Text, dismissal, Mac shows none (steps 1-2).
3. Add to Home Screen on both with "Open as Web App" on: icon, status bar, notch, home indicator, tab bar, no tip (step 3).
4. Installed, online: add the largest set, watch progress, taps stay instant elsewhere, no leftover "not saved" line, Storage word recorded (step 4).
5. Airplane mode mid-download: missing line, Retry offline message, Retry online (step 5).
6. Airplane mode, force-quit, reopen: list, piles, tile images, + and - work (step 6).
7. Airplane mode, reboot, reopen: same, and the earlier count is still there (step 7).
8. Remove a set and re-add it (step 8).
9. Second deploy: update banner on foreground, Reload lands on the same set and pile with the new build id; this also settles CR-01 and WR-01 (step 9).
10. Repeat steps 3, 6, 7 on the iPad (step 10).

After steps 3, 6 and 7 pass on both devices, mark OFFL-01 and OFFL-06 Complete.

### Gaps Summary

No gaps. The phase is built and every automated check passes, but the goal sentence is about real iPhones and iPads, and that proof is still outstanding, hence `human_needed` rather than `passed`.

---

_Verified: 2026-12-01_
_Verifier: Claude (gsd-verifier)_
