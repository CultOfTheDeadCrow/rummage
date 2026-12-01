---
phase: 05-pwa-and-offline
plan: 05
subsystem: ui
tags: [install-banner, persistent-storage, settings, ios, pwa, playwright, jest]

requires:
  - phase: 05-pwa-and-offline
    provides: "OfflineStartup mount effect and the platform-split pattern (05-01); share and close icons (05-02)"
provides:
  - "InstallBanner on the Sets tab: iPhone, iPad and generic variants, dismissible for 7 days, device and installed detection behind installState.{d,web,native}.ts"
  - "Install tip rules (detectDevice, parseDismissedAt, installBannerVariant, INSTALL_TIP_SNOOZE_MS) in a platform-neutral file with Jest coverage"
  - "navigator.storage.persist() requested once per page load from OfflineStartup while persisted() is false"
  - "Settings Storage row (Checking..., Protected, Not protected, Unknown) between Build and Set data"
affects: [05-06, 05-07]

actuals:
  tokens: 40000
  tasks: 3
  commits: 3
plan_head_before: b84755a60f01d3b47dd0b0030bc9ca8e93aedf34
plan_head_after: 78aa87209daf25a2dc605050ddbd382bc2af8155

tech-stack:
  added: []
  patterns:
    - "Browser reads that decide first-render UI use a lazy useState initialiser (the web export is client-only), not a setState in an effect"
    - "Status copy lives in a pure function (storageRowCopy) so Jest pins the exact UI-SPEC strings"
    - "Fake storage and navigator stubs are installed with addInitScript on Navigator.prototype"

key-files:
  created:
    - app/src/offline/installBanner.ts
    - app/src/offline/installState.d.ts
    - app/src/offline/installState.web.ts
    - app/src/offline/installState.native.ts
    - app/src/components/InstallBanner.tsx
    - app/src/offline/storageStatus.ts
    - app/src/offline/persistence.d.ts
    - app/src/offline/persistence.web.ts
    - app/src/offline/persistence.native.ts
    - app/src/offline/__tests__/installBanner.test.ts
    - app/src/offline/__tests__/storageStatus.test.ts
    - app/e2e/install-banner.spec.ts
    - app/e2e/storage-row.spec.ts
  modified:
    - app/src/app/(tabs)/index.tsx
    - app/src/app/(tabs)/settings.tsx
    - app/src/offline/OfflineStartup.tsx

key-decisions:
  - "The install banner decides its variant in a lazy useState initialiser rather than a mount effect: the web export is client-only (output single), so the first render already has the browser and the banner never flashes in the installed app"
  - "persist() is requested once per page load (memoised) on every cold start while not granted; the Settings row only reads persisted() and re-reads on every focus"
  - "Banner and Settings card carry testIDs (install-banner, settings-card) so layout specs can measure the container"

patterns-established:
  - "OfflineStartup carries a clearly marked comment block per start-up job (05-05 persist) so plan 05-06 can add its download resume beside it"

requirements-completed: [OFFL-04, OFFL-05]

coverage:
  - id: D1
    description: "Sets tab install tip for a non-installed iPhone, iPad or other touch browser, tailored steps, never on desktop, installed, or other screens"
    requirement: OFFL-05
    verification:
      - kind: e2e
        ref: "app/e2e/install-banner.spec.ts (12 tests)"
        status: pass
      - kind: unit
        ref: "app/src/offline/__tests__/installBanner.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Dismissal stored for 7 days, exact boundary, corrupt or unreadable storage ignored"
    requirement: OFFL-05
    verification:
      - kind: unit
        ref: "app/src/offline/__tests__/installBanner.test.ts#installBannerVariant"
        status: pass
      - kind: e2e
        ref: "app/e2e/install-banner.spec.ts#dismissed 8 days ago / 6 days ago / unreadable storage"
        status: pass
    human_judgment: false
  - id: D3
    description: "persist() on start (never from Settings) and the Settings Storage row in every state"
    requirement: OFFL-04
    verification:
      - kind: unit
        ref: "app/src/offline/__tests__/storageStatus.test.ts"
        status: pass
      - kind: e2e
        ref: "app/e2e/storage-row.spec.ts (9 tests)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Real iPhone at 320 px with Larger Text, a real iPad detected as iPad, a Mac desktop showing nothing, and the installed-app Storage answer"
    verification: []
    human_judgment: true
    rationale: "Backstop items checked on device in plan 05-07; Chromium only emulates user agent, touch points and viewport"

duration: 70min
completed: 2026-12-01
status: complete
---

# Phase 5 Plan 05: Install tip and Storage row Summary

**A dismissible install tip on the Sets tab tailored to iPhone, iPad or another touch browser (hidden on desktop and in the installed app, back 7 days after a dismissal), plus a persist() request on every cold start and a Settings Storage row that states in words whether the data is protected.**

## Performance

- **Duration:** about 70 min
- **Tasks:** 3 (Task 1 a tracer, Tasks 2 and 3 TDD)
- **Files:** 16 (13 created, 3 modified)

## Accomplishments

- `installBanner.ts` holds the rules with no DOM: `detectDevice` (iPhone, iPad by UA or Macintosh with more than one touch point, other touch, desktop), `parseDismissedAt` (digits only), `installBannerVariant` (nothing when installed, desktop, or inside the 7-day window; a dismissal more than 7 days in the future is ignored, T-05-09).
- `InstallBanner` (surfaceRaised, 1 px borderStrong, radius.chip) shows the title as a heading, the why line, the two steps with the Share glyph inline after "Share" and the 44x44 dismiss control tucked into the corner; generic browsers get the one-line variant with no why line. It is not pressable and has no live region.
- `storageStatus.ts` (`ensurePersistence`, `readProtection`, `storageRowCopy`) is unit-tested against fake storage objects; `persistence.web.ts` memoises one persist() request per page load; `OfflineStartup` calls it after registering the service worker.
- The Settings Storage row sits between Build and Set data, re-reads `persisted()` on every focus, keeps the last answer while re-reading, and is one accessible group labelled `Storage, <value>, <sub line>`.
- Verification run: typecheck, ESLint, Prettier, all 24 Jest suites (507 tests), and the whole 84-test `chromium` Playwright project passed on a private port. The `pwa` project was not run here (ports 8100/8101 were held by another executor); the orchestrator runs the full suite after the wave.

## Task Commits

1. **Task 1 (tracer): install tip on the Sets tab** - `960783d` (feat). It already carries the generic variant and the full Task 2 Playwright set, because the spec was written as one file.
2. **Task 2: install tip rules** - `c9108c3` (test): Jest file plus a constant for the dismiss label (see Deviations 2).
3. **Task 3: Storage row and persist()** - `78aa872` (feat)

**Plan metadata:** the commit adding this file (docs).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Lint rule forbids setState in a mount effect**
- **Found during:** Task 1
- **Issue:** The plan has the banner compute its variant in a mount effect that sets state; the project's `react-hooks/set-state-in-effect` lint error rejects it.
- **Fix:** Lazy `useState` initialiser. The web export is client-only (`output: "single"`), so the first render already has the browser; the "never flashes" requirement still holds.
- **Files modified:** app/src/components/InstallBanner.tsx
- **Commit:** 960783d

**2. [Rule 3 - Blocking] Acceptance grep expected one `Dismiss install tip`**
- **Found during:** Task 1 acceptance check
- **Issue:** The aria-label and accessibilityLabel props each carried the literal, giving a count of 2 (expected 1).
- **Fix:** A `DISMISS_LABEL` constant used by both props.
- **Commit:** c9108c3

**3. [Rule 3 - Blocking] Metro transform cache poisoned by the shared node_modules symlink**
- **Found during:** Task 1 verification (every Playwright test timed out)
- **Issue:** With `app/node_modules` symlinked to the main checkout, the exported bundle had an empty route list ("No routes found", 24 precache entries instead of 38). Expo's router context file is cached under the shared path, so another checkout's app root leaked in.
- **Fix:** Re-export once with `expo export --clear`, then `build-sw.mjs`. No code change. Future executors using the symlink should export with `--clear` once.
- **Verification:** 38 precache entries and the full suite green after that.

### Plan-shape notes

- RED-first was not shown as separate commits: the pure rules in `installBanner.ts` were written in Task 1 (the tracer needs them), so the Task 2 Jest file passes on first run; it pins every behaviour bullet.
- Plan files list `app/e2e/install-banner.spec.ts` under Task 1 and again under Task 2; all of its tests were added in the Task 1 commit.
- A deep link straight to `/settings` can show "Not protected" until the next focus when the persist() grant lands after Settings' first read (the request and the read race). Settings never calls persist() itself, per the plan, so the next focus corrects it; the e2e grant test goes through the Sets tab for that reason.

**Total deviations:** 3 auto-fixed (all blocking). **Impact:** none on scope or copy.

## Issues Encountered

- Playwright `webServer` start-up is slow (minutes), as 05-01 noted; a private-port config (uncommitted, deleted) and a manually started server kept this plan clear of the 8100/8101 collision with the parallel executor.

## Known Stubs

None.

## Threat Flags

None. T-05-09 is mitigated and tested (digits-only parse, future dismissal ignored). T-05-10 is mitigated as planned (banner, persist() on start, Storage row); the iOS residual is for 05-07.

## Next Phase Readiness

- `OfflineStartup.tsx` has the service worker call and the persist call, each with its own comment; plan 05-06 adds the download resume beside them.
- Plan 05-07 must record on a real iPhone and iPad: banner fit at 320 px with Larger Text, iPad detection, Mac desktop shows nothing, and whether the installed app reports Protected or Not protected (RESEARCH A8).

## Self-Check: PASSED

Created files exist, commits 960783d, c9108c3 and 78aa872 are ancestors of HEAD, acceptance greps return the expected counts (InstallBanner 2, 604_800_000 1, title 1, Dismiss label 1, generic title 1, maxTouchPoints 3, readStorageProtection 2, requestPersistentStorage 2, copy line 1), typecheck, lint, Prettier, Jest (507) and the 84-test chromium project pass.
