---
phase: 05-pwa-and-offline
fixed_at: 2026-12-01T13:17:54Z
review_path: .planning/phases/05-pwa-and-offline/05-REVIEW.md
iteration: 1
findings_in_scope: 7
fixed: 7
skipped: 0
status: all_fixed
---

# Phase 5: Code Review Fix Report

**Fixed at:** 2026-12-01T13:17:54Z
**Source review:** .planning/phases/05-pwa-and-offline/05-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 7 (CR-01, WR-01 to WR-06; the IN-* findings are out of scope for `critical_warning`)
- Fixed: 7
- Skipped: 0

Each finding was checked against the current source before it was fixed. All seven matched what the reviewer described. No dependencies were added.

## Fixed Issues

### CR-01: Taps made after the drain and before the reload are lost

**Files modified:** `app/src/sorting/queueRegistry.ts`, `app/src/sorting/writeQueue.ts`, `app/src/sorting/createSorting.ts`, `app/src/offline/applyUpdate.ts`, `app/src/offline/serviceWorker.web.ts`, `app/src/sorting/__tests__/queueRegistry.test.ts`, `app/src/offline/__tests__/applyUpdate.test.ts`, `app/src/offline/__tests__/serviceWorker.test.ts` (new)
**Commit:** dc945a8
**Status:** fixed: requires human verification (update-flow ordering; the final check is on a device)
**Applied fix:**
- `queueRegistry` has a module-level write freeze: `freezeWrites()`, `unfreezeWrites()` and `writesFrozen()`. The `step`, `fill` and `undo` tap actions in `createSorting` return before touching the store or the queue while the freeze is on. A tap in the window changes nothing on screen, so no count is shown that could then be lost.
- `applyUpdate` now runs in this order: drain, freeze, drain again, activate. Every exit that does not reload unfreezes: a failed frozen drain (`save-failed`), `activate()` returning false, and a throw.
- `drainAll` now asks every registered queue whether it is idle at that moment, using the new synchronous `WriteQueue.isIdle()`, before it returns. A tap on queue A while the drain waits on queue B is no longer missed.
- `serviceWorker.web.ts`: the `controllerchange` handler runs `drainAll()` once more and reloads only after that. A `reloading` guard makes sure it reloads once. The listener is now added inside `activateWaitingWorker()`, the only place a reload is requested, instead of in `register()`. The first install's `clientsClaim` still never reloads.
- Regression tests: two-queue drain re-check, `isIdle`, a frozen tap changing neither the store nor storage, `applyUpdate` order and freeze state (`drain`, `drain frozen`, `activate frozen`), unfreezing on each exit, and `controllerchange` waiting for an in-flight tracked write before `location.reload()`, with a fake `ServiceWorkerContainer`.

### WR-01: The update banner can stay in "Saving your counts…" forever

**Files modified:** `app/src/offline/serviceWorker.web.ts`, `app/src/offline/__tests__/serviceWorker.test.ts`
**Commit:** b3ed690
**Status:** fixed: requires human verification (state handling around a real worker handover)
**Applied fix:** After posting `SKIP_WAITING`, two things now end the wait: a timer (`ACTIVATION_TIMEOUT_MS` = 10 s), or a `statechange` to `redundant` on the posted worker. Either one drops `reloadRequested`, unfreezes taps, re-reads `reg.waiting` into `updateState.setWaiting(...)` and sets the phase to `ready`. A newer waiting worker gets Reload offered again; with none waiting, the banner hides. A per-activation token stops a late timer or event from an abandoned attempt cancelling a later one. An on-time `controllerchange` clears the timer. Tests use fake timers to cover the timeout, a redundant worker, an on-time handover, and a stale event after a retry.

### WR-02: In the save-failed state, tapping the update banner never retries the failed writes

**Files modified:** `app/src/sorting/queueRegistry.ts`, `app/src/offline/applyUpdate.ts`, `app/src/sorting/__tests__/queueRegistry.test.ts`, `app/src/offline/__tests__/applyUpdate.test.ts`
**Commit:** 82d7be0
**Applied fix:** A new `retryAll()` calls `queue.retry()` on every registered queue that has failures. `applyUpdate` (new injectable `retry` dependency) awaits it before draining when the previous phase was `save-failed`. "Retry saving, then reload" now does both. The existing copy is unchanged. Tests check that the retry runs before the drain, that the `ready` phase retries nothing, and that a retried queue drains true afterwards.

### WR-03: The start-up bootstrap can re-download the images of a set removed while it runs

**Files modified:** `app/src/offline/offlineDownloads.ts`, `app/src/offline/__tests__/offlineDownloads.test.ts` (new)
**Commit:** 61c9707
**Applied fix:** `cancel()` records the set as removed for the session. `resume()` and `retry()` ignore a removed set, and `enqueueSet()` (a fresh add) lifts the block. This is the reviewer's first option. I chose it over the `getSet` re-check because `cancel()` sets the mark synchronously, before `removeSet` runs. A re-check would still leave a gap between the read and `resume`. `createOfflineDownloads` is now exported and takes an injected store and downloader, so the bookkeeping can be unit-tested.

### WR-04: The bootstrap sweep can delete images that a set re-added during the bootstrap relies on

**Files modified:** `app/src/offline/offlineDownloads.ts`, `app/src/offline/offlineBootstrap.ts`, `app/src/offline/__tests__/offlineDownloads.test.ts`, `app/src/offline/__tests__/offlineBootstrap.test.ts`
**Commit:** 4eac562
**Applied fix:** `offlineDownloads` records every absolute image URL that `enqueueSet()` starts saving this session, and exposes the check as `claimed(url)`. `runOfflineBootstrap` takes an optional `claimed` dependency, wired in `startOfflineBootstrap`. The sweep checks it right before each delete, so an image claimed during the run or during the sweep itself is kept.

One narrow gap remains: a delete already sent just before `enqueueSet` claims the URL could still land after the downloader's `store.keys()`. Closing that would need locking around the Cache API, which is out of proportion for an image the next start's resume downloads again.

### WR-05: A failed removal leaves the set's image download stopped, with no status and no Retry

**Files modified:** `app/src/offline/offlineDownloads.ts`, `app/src/app/set/[setNum].tsx`, `app/src/offline/__tests__/offlineDownloads.test.ts`
**Commit:** 4ae4895
**Applied fix:** I kept the user-confirmed UI-SPEC P4 order: cancel the download, then remove the set. That rules out the reviewer's "remove first" alternative.
- `cancel()` now keeps the URL list the set had. A start-up `resume()` that arrives for a removed set stores its list there instead of downloading.
- A new `restore(setNum)` lifts the removed mark and re-queues that list, like Retry.
- The remove flow calls `restore()` only when `sets.removeSet` rejects, in an inner `try`, then rethrows to the existing error path. A failure after a successful removal never restarts a download.
- Tests cover restoring a list the set had, restoring a resume that arrived during the removal, and doing nothing for a set with no download.

### WR-06: On a stalled connection, the Add screen never falls back to the cached search index

**Files modified:** `app/scripts/build-sw.mjs`, `app/src/catalog/fetchIndex.ts`, `app/src/catalog/__tests__/catalog.test.ts`
**Commit:** b1e6fea
**Applied fix:**
- The `index.json` `NetworkFirst` route gets `networkTimeoutSeconds: 5`, so a cached copy is served when the network never answers.
- `loadIndex()` passes `timeoutMs: INDEX_TIMEOUT_MS` (30 s) to `fetchJson`. A first visit with no cache now reaches the existing `offline` error and its Retry. The deadline covers the whole roughly 2.4 MB body, so I made it generous rather than 5 to 10 s, to avoid cutting off a slow but working download.
- A test with fake timers checks that the call is still pending at 30 s minus 1 ms, fails as offline at 30 s, and that the next call fetches again.

## Verification

All gates ran in the **main checkout** (`/home/reset/Coding/rummage/app`, branch `main`). No worktree was used, as the orchestrator instructed. The numbers can be reproduced from this tree.

- Per fix: the changed sections were re-read, and `tsc --noEmit`, ESLint and Prettier were run on the touched files before each commit.
- After all fixes: `npm run typecheck && npm run lint && npm run format:check && npm test` all pass: 34 suites and 638 tests, up from 32 suites and 611 tests before.
- PWA e2e: `EXPO_PUBLIC_BUILD_ID=test EXPO_PUBLIC_SPIKE=1 npx expo export --platform web --clear && node scripts/build-sw.mjs`, then `CI=1 npx playwright test --project=pwa`. Result: 14 of 14 passed, all of `update.spec.ts` (7), `offline.spec.ts` (5) and `sw-build.spec.ts` (2).
- Chromium e2e for the code WR-03 to WR-06 touch: `CI=1 npx playwright test --project=chromium e2e/remove-set.spec.ts e2e/remove-images.spec.ts e2e/offline-resume.spec.ts e2e/add-set.spec.ts`. Result: 22 of 22 passed.
- The rest of the chromium e2e suite was not re-run.

No new e2e test was added for CR-01. The window between the drain and the reload is too short to hit reliably from Playwright. The ordering is covered by the Jest tests above, and the existing `update.spec.ts` checks the whole flow still works end to end.

---

_Fixed: 2026-12-01T13:17:54Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
