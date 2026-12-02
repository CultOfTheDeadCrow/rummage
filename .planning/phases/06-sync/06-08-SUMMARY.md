---
phase: 06-sync
plan: 08
subsystem: sync-client
tags: [sync, debounce, scheduler, visibilitychange, keepalive, online, platform-split, playwright]
status: complete

requires:
  - phase: 06-sync
    provides: "06-05 single-flight sync engine with SyncReason, the keepalive flag of api.put, SyncStartup, the Playwright sync fake"
provides:
  - "createSyncScheduler: 5,000 ms trailing debounce with a 30,000 ms ceiling, flush and cancel, injectable timers"
  - "withChangeNotifier / subscribeLocalChanges: the repositories handed to screens notify after applyChange, setFound, addSet and removeSet resolve; sync's own writes never notify"
  - "subscribeSyncTriggers platform triple (visibilitychange and online on web, a no-op on native)"
  - "SyncStartup wiring: debounce run, hidden flush with keepalive, resume pull, online sync"
  - "e2e/sync-triggers.spec.ts: four Chromium specs for every trigger"
affects: [06-09, 06-10, 06-11, 06-15]

plan_head_before: 6de02c683960809c9e235577d409d1a278f3c475
plan_head_after: 8bef70f08170f1ed5c3e330fb962d1b598c4e538
commits: 4
actuals:
  tokens: 14500
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Only the provider decorates the repositories; the engine is attached to the decorated object but reads and applies through undecorated methods, so a pull cannot schedule a push"
    - "Scheduler is a pure function of an injected clock and timer, tested on a fake clock like offlineStore"
    - "Platform seam as a .d.ts / .web.ts / .native.ts triple, same shape as offline/persistence"

key-files:
  created:
    - app/src/sync/scheduler.ts
    - app/src/sync/changeNotifier.ts
    - app/src/sync/triggers.d.ts
    - app/src/sync/triggers.web.ts
    - app/src/sync/triggers.native.ts
    - app/src/sync/__tests__/scheduler.test.ts
    - app/src/sync/__tests__/changeNotifier.test.ts
    - app/e2e/sync-triggers.spec.ts
  modified:
    - app/src/sync/SyncStartup.tsx
    - app/src/data/RepositoriesProvider.tsx

key-decisions:
  - "RepositoriesProvider memoises withChangeNotifier(source) on the source, so the provided object keeps its identity and SyncStartup attaches the decorated repositories once"
  - "A notifier subscriber that throws is swallowed: the write it follows is already stored and must not fail"
  - "onHidden uses scheduler.flush('hidden'), which cancels the pending debounce and runs at once (same effect as cancel() then sync('hidden'))"

requirements-completed: [SYNC-08]
---

# Phase 6 Plan 08: Sync triggers Summary

**Sync now runs by itself: 5 s after the last local change (30 s ceiling), at once on going to the background (with fetch keepalive for bodies up to 60,000 bytes), as a pull when the app comes back, and when the device comes back online, without ever touching the tap path.**

## Performance

- **Duration:** about 2 h wall clock, mostly waiting for the shared e2e lock (sibling worktrees)
- **Tasks:** 3 of 3
- **Files:** 8 created, 2 modified

## Accomplishments

- A tap re-arms a timer only. The scheduler never awaits anything; the engine (single-flight, skips when Sync is off or no key exists) does the work.
- Decorating the repositories in the provider keeps the rule in one place: applyChange, setFound, addSet and removeSet notify after they resolve (not on rejection); readForSync, applyRemoteSet, syncState, ui and the current pile pass through untouched, so a pull cannot loop back into a push (T-06-21).
- Offline is not an error: with the browser and the fake both offline the debounced push fails quietly, Settings keeps reading `Synced ...` / `Not synced yet` with no error copy, and the `online` event pushes the full current state.

## Task Commits

1. RED tests for scheduler and notifier: `6f41e38` (test)
2. Task 1 (tracer): `685b559` (feat) - scheduler, notifier, provider decoration, SyncStartup debounce, tap-to-PUT e2e
3. Task 2: `70b1148` (feat) - triggers triple and SyncStartup lifecycle wiring
4. Task 3: `8bef70f` (test) - background keepalive, resume pull, online and offline e2e

Task 2's tests were written first (RED `6f41e38`, a missing-module failure) and went GREEN with Task 1's implementation, so the RED commit precedes both feature commits.

## Verification (real output)

- `npm --prefix app test`: 43 suites, 829 tests pass (scheduler 7 + changeNotifier 6 new). `typecheck` and `lint` clean.
- Tracer gate (Task 1), original config, under the shared lock: sync-triggers tap test, sync-settings (2) and perf-guard all passed (4 passed).
- Regression on the final bundle (private port): sync-settings, perf-guard, sorting and add-set, 14 passed. The full `--project=chromium` suite was not run; only these related specs.
- Final sync-triggers.spec.ts, 4 of 4 passed in Chromium (a tap backed up in 8.8 s from the tap; hidden push with `keepalive: true` in 3.0 s; resume applies count 5; offline then online).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug in the plan's test design] `context.setOffline` does not stop routed requests**
- **Found during:** Task 3, offline spec
- **Issue:** Playwright routes (the sync fake) answer before the browser's offline emulation, so the fake still recorded and served a PUT while the context was offline; "the fake records no new PUT" can never hold.
- **Fix:** The spec sets `context.setOffline(true)` and `server.setOffline(true)` (the fake aborts, like a dead network), then asserts the stored server document did not receive the tap (not that no request was attempted). Online: both are lifted and `online` is dispatched.
- **Files modified:** app/e2e/sync-triggers.spec.ts
- **Commit:** 8bef70f

**2. [Rule 3 - Blocking] Wrong bundle on shared port 8100**
- **Found during:** Task 3 verification
- **Issue:** A leftover `serve-export.mjs` from another worktree (cwd agent-a083ce434423d9780, orphaned) listened on 8100, so the standard config reused it and four specs failed against a bundle without this plan's code. Stopping a sibling's process was denied, correctly.
- **Fix:** Ran the final specs under the same lock with an untracked, uncommitted `app/playwright.local.config.ts` (chromium project, private port 8147, `reuseExistingServer: false`) and deleted it afterwards. The orphan process is still running and should be cleaned up by the orchestrator.

**3. [Spec detail] Spec starts only after the set is on the server**
- The first PUT can run before the set is added (start sync about 1 s after load), so the offline spec polls until the added set reaches the fake by the debounce before going offline.

No files outside the plan's `files_modified` were changed.

## Known Stubs

None. `triggers.native.ts` is an intentional no-op (native lifecycle triggers come with the native builds, as the plan specifies); it carries the planned native behaviour for this phase.

## Threat Flags

None. T-06-21 (no pull-push loop) is pinned by changeNotifier.test.ts ("does not notify for sync writes..."); T-06-22 is the engine's existing 60,000-byte keepalive guard, exercised by the hidden e2e.

## Notes for later plans

- Native has no lifecycle triggers; the iPhone background push is checked on a device in plan 06-15 (RESEARCH A3).
- The `visible` pull is a normal PUT-and-merge, so it also pushes; that is the engine's contract.

## Self-Check: PASSED

- Files exist: scheduler.ts, changeNotifier.ts, triggers.d.ts, triggers.web.ts, triggers.native.ts, both unit tests, sync-triggers.spec.ts.
- Commits 6f41e38, 685b559, 70b1148, 8bef70f are ancestors of HEAD.
