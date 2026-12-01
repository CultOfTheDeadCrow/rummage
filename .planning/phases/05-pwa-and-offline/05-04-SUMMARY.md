---
phase: 05-pwa-and-offline
plan: 04
subsystem: infra
tags: [service-worker, update-flow, banner, write-queue, offline, playwright]

requires:
  - phase: 05-pwa-and-offline
    provides: "05-01 service worker (skipWaiting false, SKIP_WAITING listener), registration seam and pwa Playwright project; 05-02 refresh/close icons and the sorting screen's pile view"
  - phase: 03-sorting
    provides: "WriteQueue, SaveFailureBanner, setCurrentPile"
provides:
  - "Update banner: 'A new version is ready · Reload' above the tab bar and above the save-failure banner on the sorting screen, with Saving and failed-save states and a session-only dismiss"
  - "applyUpdate: drain every count write, then SKIP_WAITING, then one reload on controllerchange"
  - "WriteQueue.idle() and queueRegistry (registerQueue, trackWrite, drainAll)"
  - "Banner info tone with action, icon, dismiss and disabled props"
  - "e2e helpers injectWriteFailure and setFailingPart shared across specs"
affects: [05-06, 05-07, phase-08-data-refresh]

actuals:
  tokens: 12300
  tasks: 3
  commits: 3
plan_head_before: b84755a60f01d3b47dd0b0030bc9ca8e93aedf34
plan_head_after: fda9dd22de97c1cb95a05654af79e74c553dec7d

tech-stack:
  added: []
  patterns:
    - "Session external store (createUpdateState) read through useSyncExternalStore with a stable snapshot"
    - "Module-level queue registry, reference counted so StrictMode setup/cleanup/setup keeps one queue registered"
    - "Reload only after a user-set flag: the single controllerchange listener ignores the first install's clientsClaim event"

key-files:
  created:
    - app/src/offline/updateState.ts
    - app/src/offline/applyUpdate.ts
    - app/src/offline/__tests__/applyUpdate.test.ts
    - app/src/sorting/queueRegistry.ts
    - app/src/sorting/__tests__/queueRegistry.test.ts
    - app/src/components/UpdateBanner.tsx
    - app/src/components/__tests__/updateBanner.test.tsx
    - app/e2e/pwa/update.spec.ts
  modified:
    - app/src/offline/serviceWorker.d.ts
    - app/src/offline/serviceWorker.web.ts
    - app/src/offline/serviceWorker.native.ts
    - app/src/sorting/writeQueue.ts
    - app/src/sorting/useSortingSet.ts
    - app/src/components/Banner.tsx
    - app/src/app/(tabs)/_layout.tsx
    - app/src/app/set/[setNum].tsx
    - app/e2e/helpers.ts
    - app/e2e/save-failure.spec.ts

key-decisions:
  - "The tab-bar slot wraps BottomTabBar from expo-router/tabs in a View with the UpdateBanner above it; the e2e box checks confirm the strip sits above the Sets tab button, so the flagged fallback was not needed"
  - "queueRegistry counts registrations per queue, because useSortingSet's cleanup unregisters asynchronously (after idle()) and StrictMode would otherwise leave a live queue unregistered"
  - "Update tests count the page `load` event instead of framenavigated, the 05-01 finding that router pushState also fires framenavigated"

patterns-established:
  - "A write that must survive a reload is passed to trackWrite (the current pile); a queue stays registered after its screen is left until idle()"
  - "Component tests on this repo's Testing Library are async: await render, fireEvent and act"

requirements-completed: [OFFL-02]

coverage:
  - id: D1
    description: "A new sw.js waits and the Sets tab shows 'A new version is ready · Reload' directly above the tab bar; nothing reloads until the tap; one tap reloads once and the waiting worker is gone"
    requirement: OFFL-02
    verification:
      - kind: e2e
        ref: "app/e2e/pwa/update.spec.ts#a new version shows the banner on the Sets tab and one tap reloads into it"
        status: pass
      - kind: e2e
        ref: "app/e2e/pwa/update.spec.ts#the app never reloads by itself"
        status: pass
    human_judgment: false
  - id: D2
    description: "A first install never shows the banner and never reloads (Pitfall 4)"
    requirement: OFFL-02
    verification:
      - kind: e2e
        ref: "app/e2e/pwa/update.spec.ts#a first install shows no banner"
        status: pass
      - kind: e2e
        ref: "app/e2e/pwa/offline.spec.ts#the first install does not reload the page"
        status: pass
    human_judgment: false
  - id: D3
    description: "Update mid-sorting: the count tapped just before Reload is stored, and the app returns to the same set URL and the same pile"
    requirement: OFFL-02
    verification:
      - kind: e2e
        ref: "app/e2e/pwa/update.spec.ts#an update mid-sorting keeps the count and returns to the same set and pile"
        status: pass
      - kind: unit
        ref: "app/src/sorting/__tests__/queueRegistry.test.ts and app/src/offline/__tests__/applyUpdate.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "A failed save blocks the reload, the update banner stacks above the save-failure banner (8 px apart, both above the footer), and the reload works once the retry stored the count"
    requirement: OFFL-02
    verification:
      - kind: e2e
        ref: "app/e2e/pwa/update.spec.ts#a failed save blocks the reload"
        status: pass
    human_judgment: false
  - id: D5
    description: "Saving your counts… state (disabled, no press) and the other banner states, proven at component level"
    requirement: OFFL-02
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/updateBanner.test.tsx"
        status: pass
    human_judgment: false
  - id: D6
    description: "Session-only dismiss, cold-start apply of an ignored update, and the 320 px layout (44x44 dismiss, no clipping)"
    requirement: OFFL-02
    verification:
      - kind: e2e
        ref: "app/e2e/pwa/update.spec.ts (dismiss, cold start and 320 px tests)"
        status: pass
    human_judgment: false
  - id: D7
    description: "After an update on the installed iPhone the user lands on the same set and pile with the scroll at the top; the update state is carried by words, not colour"
    verification: []
    human_judgment: true
    rationale: "Device behaviour and a visual judgement of the info tone; checked on the installed iPhone in plan 05-07"

duration: 95min
completed: 2026-12-01
status: complete
---

# Phase 5 Plan 04: Update Banner and Safe Reload Summary

**A waiting service worker is announced by a quiet "A new version is ready · Reload" banner, and one tap drains every queued count write and the pending pile write, activates the worker and reloads once onto the same set and pile; a failed save blocks the reload.**

## Performance

- **Duration:** about 95 min (most of it waiting on Playwright runs)
- **Tasks:** 3 (Task 1 a tracer)
- **Files modified:** 18 (8 created, 10 modified)

## Accomplishments

- `serviceWorker.web.ts` detects a waiting worker next to a controller (at registration, on `updatefound` and on `statechange`) and feeds a session `updateState`; the one `controllerchange` listener reloads only after `activateWaitingWorker()` set `reloadRequested`, so the first install's clientsClaim stays a no-op.
- `applyUpdate` sets phase `saving`, awaits `drainAll()`, then activates; a failed save sets `save-failed` and nothing reloads; a second tap during `saving` does nothing; a throw leaves the banner on `ready`.
- `WriteQueue.idle()` plus `queueRegistry` (reference counted `registerQueue`, `trackWrite`, `drainAll`): `useSortingSet` keeps a queue registered until `idle()` after the screen is left, and `setCurrentPile` is tracked, so Reload from any screen cannot drop a count or the pile.
- `Banner` gained an `info` tone (surfaceRaised, 1 px borderStrong, no accent) with `action`, `icon`, `onDismiss`, `disabled` and `accessibilityLabel`; success and danger render as before. `UpdateBanner` shows ready, `Saving your counts…` (disabled) and the failed-save line, plus a session-only dismiss.
- Slots: a strip above `BottomTabBar` on the tab screens (inside the 640 px column) and, on the sorting screen, in the pile view's flow above the save-failure banner.
- 9 queueRegistry, 5 applyUpdate and 7 updateBanner Jest tests; 8 update.spec.ts tests in the pwa project.

## Task Commits

1. **Task 1: End-to-end new version waits, the Sets tab says so, one tap reloads (tracer)** - `b99e15a` (feat)
2. **Task 2: Drain every count write before an update, same set and pile** - `138f7c6` (feat)
3. **Task 3: Banner states, helper move, remaining e2e** - `fda9dd2` (feat)

**Plan metadata:** the commit that adds this file (docs).

## Files Created/Modified

See the frontmatter key-files lists. `app/src/offline/updateState.ts`, `applyUpdate.ts`, `app/src/sorting/queueRegistry.ts` and `app/src/components/UpdateBanner.tsx` are the new modules; the slots are in `app/src/app/(tabs)/_layout.tsx` and `app/src/app/set/[setNum].tsx`.

## Decisions Made

See key-decisions. All UI-SPEC copy is verbatim; the banner is one `Pressable` plus a sibling 44x44 dismiss, both inside one polite live region.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Registry would lose a live queue under StrictMode**
- **Found during:** Task 2
- **Issue:** The plan's `Set<WriteQueue>` plus `idle().then(unregister)` in the effect cleanup unregisters after the StrictMode re-run has registered the same queue again, leaving a live sorting screen unregistered (and a Reload able to skip its writes).
- **Fix:** `registerQueue` counts registrations per queue and each returned function is idempotent; a Jest case covers two registrations and one undo.
- **Files modified:** app/src/sorting/queueRegistry.ts, app/src/sorting/__tests__/queueRegistry.test.ts
- **Commit:** 138f7c6

**2. [Rule 1 - Bug] Plan's `framenavigated` counting in the update tests**
- **Found during:** Task 1
- **Issue:** Same as 05-01: expo-router's pushState/replaceState also fire `framenavigated`, so "exactly one navigation" would be wrong on a correct app.
- **Fix:** the update tests count the page `load` event.
- **Files modified:** app/e2e/pwa/update.spec.ts
- **Commit:** b99e15a

### Plan-shape notes

- The three commits split by file, not by every line of update.spec.ts: Task 1's commit carries its three tests, the mid-sorting test (Task 2's e2e) lands with Task 3's commit together with the helper move it needs.
- Jest tests in this repo need `await` on `render`, `fireEvent` and `act` (async Testing Library); the plan's synchronous style would not run.
- The failed-save e2e takes the failing part from the first tile of Racing Leopard's first pile instead of save-failure.spec.ts's Express set; the mechanism is the same shared helper.

**Total deviations:** 2 auto-fixed (2 bugs). **Impact:** none on scope or UI-SPEC copy.

## Issues Encountered

- **Stale Metro cache in this worktree:** the first `npm run export:test` produced a bundle with no routes ("No routes found" at runtime, all pwa tests timing out on `serviceWorker.ready`), most likely a transform cache shared with another worktree's build. `npx expo export --platform web --clear` fixed it; later plans running in a worktree with the symlinked `node_modules` may need `--clear` too.
- **Port 8100 taken by a parallel worktree** during the final full run, so the whole suite ran through a temporary, uncommitted Playwright config on ports 8140/8141 (removed again). `e2e/persistence.spec.ts` hardcodes `http://localhost:8100` and therefore failed in that run; it is the one failing test of 77 and is a port collision, not a code failure (it is unrelated to this plan's files). The orchestrator's full run on the merged tree covers it.
- The shared `PWA_DIST_DIR` lives under `os.tmpdir()`; this run set `TMPDIR` to the scratchpad so it could not collide with another worktree's copy.

## Known Stubs

None.

## Threat Flags

None. The page-to-worker SKIP_WAITING message and the controllerchange reload are the plan's T-05-07 and T-05-08; both mitigations are in place and tested (drain before activation, failed save blocks, reload only after the user's tap, first-install event ignored).

## Verification

- `npm run typecheck`, `npm run lint`, `npx prettier --check e2e src`: clean
- `npx jest --ci`: 25 suites, 506 tests pass
- `npm run export:test` (after a `--clear` export) and Playwright: 76 of 77 pass across chromium and pwa projects, including all 8 update.spec.ts tests and every offline, sorting, piles and save-failure test; the one failure is persistence.spec.ts on the hardcoded port 8100 (see Issues Encountered)

## Next Phase Readiness

- Plan 05-07's device check should confirm D-11 on the installed iPhone: after Reload the user lands on the same set and pile with the scroll at the top, and the info banner reads clearly without colour.
- `OfflineStartup` is unchanged; plans 05-05 and 05-06 can still add start-up work there.

## Self-Check: PASSED

Created files exist (updateState.ts, applyUpdate.ts, queueRegistry.ts, UpdateBanner.tsx, update.spec.ts and the three Jest files), commits b99e15a, 138f7c6 and fda9dd2 are ancestors of HEAD, the acceptance greps return the expected counts, and the Jest, typecheck, lint and Playwright runs above passed.
