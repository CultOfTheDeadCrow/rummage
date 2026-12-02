---
phase: 05-pwa-and-offline
verified: 2026-12-02T12:00:00Z
status: human_needed
score: 6/6 must-haves verified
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
  - ".planning/phases/05-pwa-and-offline/05-08-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-08-SUMMARY.md"
  - ".planning/phases/05-pwa-and-offline/05-09-PLAN.md"
  - ".planning/phases/05-pwa-and-offline/05-09-SUMMARY.md"
  - "app/e2e/status-bar-band.spec.ts"
  - "app/public/index.html"
  - "app/public/manifest.webmanifest"
  - "app/scripts/build-sw.mjs"
  - "app/src/app/(tabs)/index.tsx"
  - "app/src/app/(tabs)/settings.tsx"
  - "app/src/app/(tabs)/shopping.tsx"
  - "app/src/app/add.tsx"
  - "app/src/app/set/[setNum].tsx"
  - "app/src/components/BackButton.tsx"
  - "app/src/components/SortingHeader.tsx"
  - "app/src/theme/screenTop.ts"
  - "app/src/theme/statusBarBand.d.ts"
  - "app/src/theme/statusBarBand.native.ts"
  - "app/src/theme/statusBarBand.web.ts"
  - "app/src/theme/tokens.ts"
  - "docs/design/DESIGN.md"
  - "docs/operations.md"
covered_digest: "v4:sha256:6a353de0fe4f75d37588fa01468838b1ef688e6781dbd330a59a2d2ab16561d0"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 3/5
  gaps_closed:
    - "G-05-3 (UAT test 3): installed iOS status-bar band overlapping the top of screens, closed in code by 05-08 and 05-09"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "UAT test 3 re-check, on the iPhone 14 (iOS 27.2.1) and the iPad (iPadOS 26.2): push main, wait for a green Deploy, bring the installed app to the foreground online and let the update banner reload it (or remove and re-add the icon). Open Sets, Shopping list, Settings, Add set, a set (including a missing set such as a removed one) and look at the very top"
    expected: "Titles, Back, Cancel, the search field and the set name sit below the darkened band and are sharp; the dark background still reaches behind the clock; nothing else moved. Runbook: docs/operations.md step 3"
    why_human: "The 35 px iOS 27 band (WebKit bug 301994) only exists in a real Home Screen web app. Chromium cannot draw it; the Playwright spec stubs the inset and standalone, so it proves the numbers (91 px installed on an inset of 47, 68 on the iPad) and not what the user sees. The 44 px clearance is derived from a measurement in .planning/debug/installed-pwa-top-blur.md, not observed after the fix."
  - test: "Judgment-tier prohibition review (05-02 and 05-04: never status by colour alone)"
    expected: "Read the update banner, the remove menu and dialog, and the offline status line with colour vision in mind; every state is also in text"
    why_human: "unverified-prohibition, human review recommended: judgment-tier, LLM check is non-authoritative"
---

# Phase 5: PWA and Offline Verification Report

**Phase Goal:** A set added on an iPhone or iPad works fully offline as an installed home-screen app, images included, and survives a reboot.
**Verified:** 2026-12-02
**Status:** human_needed
**Re-verification:** Yes, after gap closure (G-05-3, plans 05-08 and 05-09)

## Summary

G-05-3 is closed in code. One shared rule (`useScreenTopPadding` over the `topClearance` tokens, with installed-iOS detection behind a `.web.ts` / `.native.ts` seam) now drives the top padding of every screen: Sets, Shopping list, Settings, Add set, the set screen's loading/missing header, the sorting header and the two dev spike pages. Installed on an iPhone or iPad the first row starts at `max(floor, inset + 44)` (91 px on an inset of 47), clear of the 35 px band; browser tabs and native builds keep `max(floor, inset + 12)`. `index.html` and the package files are unchanged since the diagnosis commit, so the installed app does not need re-adding. No gaps found; no regressions.

The rest of the phase was spot-checked again and is intact. The earlier open human items were run by the user in UAT (05-UAT.md): tests 1, 2, 4 to 9 passed on the staging deploy and the iPhone and iPad, including airplane mode after force-quit (6), after a device restart (7), set removal and re-add (8), and the update banner with Reload on a non-first pile (9, the CR-01/WR-01 handover check). Only the cosmetic top-band check (test 3) was failing; its device re-check is the one remaining item. UAT is user-reported evidence; it is cited, not re-run here.

## Goal Achievement

### Observable Truths (ROADMAP success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Install from Safari gets a proper icon, status-bar styling and safe-area layout; a dismissible banner explains install and the 7-day wipe in a plain Safari tab | VERIFIED in code; G-05-3 device re-check pending | Manifest, Apple meta tags (`viewport-fit=cover`, `black-translucent`, `apple-touch-icon`), no "lego" anywhere in manifest/index.html/app.json; `pwaAssets.test.ts` 13/13 pass. Safe-area layout now includes the status-bar band clearance (see G-05-3 table below). UAT test 2 (banner) passed on devices. UAT test 3 failed only on the top band; re-check is in human_verification. |
| 2 | Adding a set downloads its data and every part image with visible progress; afterwards it opens with no connection | VERIFIED | Unchanged since previous verification (`add.tsx` `enqueueSet`, `imageDownloader.ts`, `rummage-img-v1`); Jest 681/681 pass; UAT tests 4, 5, 6 passed on device (progress card, Retry offline and online, tile pictures offline). |
| 3 | Workbox SW precaches shell, serves set files and images cache-first and meta.json network-first, and is itself no-cache | VERIFIED | `export:test` re-run now: `sw.js: 38 precache entries`; `dist/sw.js` contains `rummage-img-v1`, `rummage-data-v1`, `SKIP_WAITING`. UAT test 1: staging `deploy/check.sh --live` ended `rummage checks ok` with `PASS live web /sw.js: 200`. Orchestrator: all 4 `deploy/*.test.sh` pass. |
| 4 | Removing a set deletes cached images no other set uses; Settings shows whether persistent storage was granted | VERIFIED | Code and tests as before; UAT test 8 (remove and re-add) and test 4 (Storage row reads Protected or Not protected) passed. |
| 5 | On a real iPhone and iPad as installed apps, a previously added set works in airplane mode, including after a reboot | VERIFIED by user device evidence (UAT 6, 7) | UAT tests 6 and 7 both `pass`: force-quit and reopen offline, then device restart offline, with counts preserved. Not reproducible here; reported by the user. REQUIREMENTS.md still shows OFFL-06 unchecked and should be updated by the orchestrator. |

### Gap G-05-3 closure (added must-have, from 05-08 and 05-09 plan truths)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 6 | Installed iPhone/iPad: first row of every screen starts at `max(floor, inset + 44)`; browser tab and native keep `max(floor, inset + 12)`; one shared source of truth; backgrounds still reach behind the clock; index.html unchanged | VERIFIED in code and by stubbed-inset tests; real band is human | `topClearance` in `tokens.ts:122-129` (tabFloor 60, headerFloor 54, belowInset 12, belowSystemBand 44). `screenTop.ts`: `systemBandApplies` is true only for standalone iPhone/iPad; `screenTopPadding` treats NaN/negative/infinite insets as 0; `useScreenTopPadding` reads the provider inset and, only when the band applies, `env(safe-area-inset-top)` via `readTopInset` (needed because expo-router's web SafeAreaProvider reports zero insets). Seam: `statusBarBand.d.ts`, `.web.ts` (reuses `readInstallEnvironment`), `.native.ts` (`false`, `0`). `grep` over `app/src`: `useScreenTopPadding` is used in all 8 screens/headers (index, shopping, settings = 'tab'; add, set/[setNum], SortingHeader, spike, SpikeScreen = 'header'); `HEADER_TOP` and `insets.top` have no remaining uses outside `screenTop.ts` and tests; every `paddingTop` for a top row is the hook value. `git diff 7939464..HEAD` on `public/index.html`, `package.json`, `package-lock.json`: empty. `jest src/theme`: 51 pass (installed iPhone 91, iPad 68, landscape floors, browser, native, unusable insets, both seams). |

**Score:** 6/6 truths verified (SC 1 and truth 6 each carry the same outstanding device re-check).

### Required Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `app/src/theme/tokens.ts` (`topClearance`) | VERIFIED | Substantive, imported by `screenTop.ts` and the e2e spec; kept out of `space` as DESIGN.md parity test requires. |
| `app/src/theme/screenTop.ts` | VERIFIED | Rule + hook; wired into 8 call sites. |
| `app/src/theme/statusBarBand.{d,web,native}.ts` | VERIFIED | Seam complete; web reuses D-12 detection. |
| `app/src/theme/__tests__/screenTop.test.tsx` | VERIFIED | Runs within the 51 passing theme tests. |
| `app/e2e/status-bar-band.spec.ts` | VERIFIED | 6 tests, six screens, browser and installed modes (see spot-checks). |
| `docs/design/DESIGN.md`, `docs/operations.md` | VERIFIED | Installed-iOS rule documented (DESIGN.md line 151); runbook step 3 asks for sharp titles below the band (operations.md line 106). |

### Key Link Verification

| From | To | Status |
|------|----|--------|
| `screenTop.ts` | `statusBarBand.web.ts` | WIRED (`readSystemStatusBarBand`, `readTopInset`) |
| `statusBarBand.web.ts` | `offline/installState.web.ts` | WIRED (`readInstallEnvironment`) |
| Six screens plus spike pages | `useScreenTopPadding` | WIRED (grep above) |
| e2e spec | `topClearance` | WIRED |

### Data-Flow Trace (Level 4)

`topPadding` flows from the hook, which reads the safe-area provider inset and the live `env(safe-area-inset-top)` probe, into each screen's `paddingTop`. No hardcoded value; not static.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Full Jest | `npx jest` | 35 suites, 681 passed | PASS |
| Theme rule | `npx jest src/theme` | 51 passed | PASS |
| PWA assets | `npx jest pwaAssets` | 13 passed | PASS |
| Typecheck | `npm run typecheck` | clean | PASS |
| SW build | `RUMMAGE_DATA=fixture npm run export:test` | 38 precache entries | PASS |
| Top-clearance e2e | `RUMMAGE_DATA=fixture npm run e2e -- e2e/status-bar-band.spec.ts` | 6 passed (Sets, Shopping list, Settings, Add set, missing-set Back, sorting header; browser and installed modes) | PASS |
| Orchestrator, not re-run | lint, format:check clean; executor 05-09 full Playwright 120/120; `cargo test` 132; 4 `deploy/*.test.sh` pass | accepted | accepted |

### Probe Execution

No phase-declared `probe-*.sh`. Skipped.

### Requirements Coverage

Every ID the phase lists appears in a PLAN `requirements:` field and in REQUIREMENTS.md. None orphaned.

| Requirement | Source Plans | Status | Evidence |
|-------------|--------------|--------|----------|
| OFFL-01 | 05-07, 05-08, 05-09 | SATISFIED in code; top-band device re-check pending | Manifest, icons, meta tags, safe-area rule incl. status-bar band. REQUIREMENTS.md marks Complete; the UAT test 3 re-check is the last open item. |
| OFFL-02 | 05-01, 05-04 | SATISFIED | SW build, live staging check passed (UAT 1). |
| OFFL-03 | 05-03 | SATISFIED | Images cached at add time. |
| OFFL-04 | 05-05 | SATISFIED | `persist()` at start, Settings row (UAT 4). |
| OFFL-05 | 05-05 | SATISFIED | Install banner and 7-day rule (UAT 2). |
| OFFL-06 | 05-07 | SATISFIED on user device evidence (UAT 6, 7) | REQUIREMENTS.md still `[ ]` / Pending; update is the orchestrator's decision. |
| SETS-04 | 05-03, 05-06 | SATISFIED | Download with progress, resume, backfill (UAT 4, 5). |
| SETS-05 | 05-02, 05-06 | SATISFIED | Removal and unused-image deletion (UAT 8). |

### Anti-Patterns Found

No `TBD`/`FIXME`/`XXX` markers in the gap-closure files. No stubs. Code review of the gap closure (05-REVIEW.md: 0 critical, 2 warning, 3 info), all open and none blocking the goal:

| File | Pattern | Severity | Impact |
|------|---------|----------|--------|
| `app/src/theme/statusBarBand.web.ts:19-30` | WR-01: `readTopInset` leaves its probe div in the DOM if `getComputedStyle` throws (no `finally`) | Warning | Leak only in a browser that throws; installed iOS does not. Not goal-blocking. |
| `statusBarBand.web.ts:2` / `screenTop.ts:15` | WR-02: circular import; works because both sides use the other lazily | Warning | Latent hazard if someone adds top-level use. Tests and the export pass. |
| `screenTop.ts:58-60` | IN-01: DOM probe inside `useMemo` during render | Info | Style only. |
| `app/e2e/status-bar-band.spec.ts` | IN-02: unused exports; tab browser-mode case with inset 47 cannot distinguish the branches (max(60,59)=60 either way) | Info | Browser-tab "ignores inset" not pinned for tabs by e2e; Jest `screenTopPadding` does pin it (inset 62 case). |
| `app/src/app/add.tsx:18-19` | IN-03: import order | Info | Cosmetic. |

Earlier nine info findings (IN-04..09 of the prior review, e.g. IN-05 stale removed-set JSON in `rummage-data-v1`, IN-09 stale banner after another tab activates an update) remain open per 05-REVIEW-DISPOSITION.md and do not block the goal. UI review 05-UI-REVIEW.md scored 18/24 with no pillar at 1 (no loading state on Sets/set screen, no error boundary are its top fixes); none concerns the offline goal.

### Human Verification Required

1. **UAT test 3 re-check (G-05-3 device confirmation).** On the iPhone 14 (iOS 27.2.1) and iPad (iPadOS 26.2), load the new build (push, green Deploy, foreground online, Reload; or remove and re-add the icon) and look at the very top of Sets, Shopping list, Settings, Add set, the set screen (also the missing-set header) and the sorting header. Expected: titles, Back, Cancel, search field and set name sit below the darkened band and are sharp; background still reaches behind the clock. Why human: the band is a real-iOS rendering effect that Chromium cannot reproduce; the e2e stubs the inset.
2. **Judgment-tier prohibition (never status by colour alone, 05-02, 05-04).** Flagged `unverified-prohibition, human review recommended`; not a silent pass.

### Gaps Summary

None. G-05-3 is closed in code and by tests; whether it looks right on the real devices is the single outstanding item. Phase goal itself (installed, offline, after a reboot) is supported by UAT tests 6 and 7 on real devices.

---

_Verified: 2026-12-02_
_Verifier: Claude (gsd-verifier)_
