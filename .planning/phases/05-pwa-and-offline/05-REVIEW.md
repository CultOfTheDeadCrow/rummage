---
phase: 05-pwa-and-offline
reviewed: 2026-12-01T13:03:13Z
depth: standard
files_reviewed: 85
files_reviewed_list:
  - app/e2e/helpers.ts
  - app/e2e/install-banner.spec.ts
  - app/e2e/offline-prefetch.spec.ts
  - app/e2e/offline-resume.spec.ts
  - app/e2e/pwa/offline.spec.ts
  - app/e2e/pwa/pwaDist.ts
  - app/e2e/pwa/sw-build.spec.ts
  - app/e2e/pwa/update.spec.ts
  - app/e2e/remove-images.spec.ts
  - app/e2e/remove-set.spec.ts
  - app/e2e/save-failure.spec.ts
  - app/e2e/storage-row.spec.ts
  - app/package.json
  - app/playwright.config.ts
  - app/public/index.html
  - app/public/manifest.webmanifest
  - app/scripts/build-sw.mjs
  - app/scripts/make-icons.py
  - app/scripts/serve-export.mjs
  - app/scripts/sw-config.js
  - app/src/app/(tabs)/_layout.tsx
  - app/src/app/(tabs)/index.tsx
  - app/src/app/(tabs)/settings.tsx
  - app/src/app/_layout.tsx
  - app/src/app/add.tsx
  - app/src/app/set/[setNum].tsx
  - app/src/components/Banner.tsx
  - app/src/components/ConfirmDialog.tsx
  - app/src/components/Icon.tsx
  - app/src/components/InstallBanner.tsx
  - app/src/components/OverflowMenu.tsx
  - app/src/components/PrimaryButton.tsx
  - app/src/components/SetCard.tsx
  - app/src/components/SetOfflineStatus.tsx
  - app/src/components/SortingHeader.tsx
  - app/src/components/UpdateBanner.tsx
  - app/src/components/__tests__/removeSet.test.tsx
  - app/src/components/__tests__/updateBanner.test.tsx
  - app/src/components/focusNode.ts
  - app/src/data/contract/cases.ts
  - app/src/data/engines/dexie/DexieEngine.ts
  - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
  - app/src/data/engines/dexie/schema.ts
  - app/src/data/fromSetFile.ts
  - app/src/data/memory/MemoryRepositories.ts
  - app/src/data/repositories.ts
  - app/src/offline/OfflineStartup.tsx
  - app/src/offline/__tests__/applyUpdate.test.ts
  - app/src/offline/__tests__/cacheNames.test.ts
  - app/src/offline/__tests__/imageDownloader.test.ts
  - app/src/offline/__tests__/imageUrls.test.ts
  - app/src/offline/__tests__/installBanner.test.ts
  - app/src/offline/__tests__/offlineBootstrap.test.ts
  - app/src/offline/__tests__/offlineStore.test.ts
  - app/src/offline/__tests__/pwaAssets.test.ts
  - app/src/offline/__tests__/storageStatus.test.ts
  - app/src/offline/applyUpdate.ts
  - app/src/offline/cacheNames.ts
  - app/src/offline/imageCache.d.ts
  - app/src/offline/imageCache.native.ts
  - app/src/offline/imageCache.web.ts
  - app/src/offline/imageDownloader.ts
  - app/src/offline/imageUrls.ts
  - app/src/offline/installBanner.ts
  - app/src/offline/installState.d.ts
  - app/src/offline/installState.native.ts
  - app/src/offline/installState.web.ts
  - app/src/offline/offlineBootstrap.ts
  - app/src/offline/offlineDownloads.ts
  - app/src/offline/offlineStore.ts
  - app/src/offline/persistence.d.ts
  - app/src/offline/persistence.native.ts
  - app/src/offline/persistence.web.ts
  - app/src/offline/serviceWorker.d.ts
  - app/src/offline/serviceWorker.native.ts
  - app/src/offline/serviceWorker.web.ts
  - app/src/offline/storageStatus.ts
  - app/src/offline/updateState.ts
  - app/src/sorting/__tests__/queueRegistry.test.ts
  - app/src/sorting/queueRegistry.ts
  - app/src/sorting/useSortingSet.ts
  - app/src/sorting/writeQueue.ts
  - app/src/theme/tokens.ts
  - deploy/check.sh
  - deploy/web/Dockerfile
findings:
  critical: 1
  warning: 6
  info: 9
  total: 16
  necessity: 0
status: issues_found
---

# Phase 5: Code Review Report

**Reviewed:** 2026-12-01T13:03:13Z
**Depth:** standard
**Files Reviewed:** 85
**Status:** issues_found

## Summary

I reviewed the Workbox build (`build-sw.mjs`, `sw-config.js`), service worker registration and the update flow (`serviceWorker.web.ts`, `applyUpdate.ts`, `updateState.ts`, `queueRegistry.ts`, `writeQueue.idle`), the image downloader, bootstrap and sweep, set removal across the UI and both repository engines, the install, update and storage UI, and the deploy check script and Dockerfile. I also read the e2e and unit tests looking for assertions that pass when they should not.

Most of it is sound:
- Cache names stay in step, with a parity test.
- `sw.js` is served no-cache in nginx, in `serve-export` and in `check.sh`.
- The precache is generated last and excludes `build.txt` and `metadata.json`.
- `/img/` is cache-first and stores only status 200.
- Set files are cache-first and the index and meta are network-first.
- COOP/COEP headers are checked on the live `sw.js`.
- A `controllerchange` is only acted on after a user tap.
- Downloader retries are bounded. `/img/` URLs are checked for same origin, path traversal is normalised away by the URL parser, and the removal transaction is atomic.

The main concern is in the update path. The drain proves the write queues are empty at one moment, but nothing stops new taps between that moment and the reload. That breaks the core promise that a count is never lost, and `applyUpdate.ts` says outright that "a reload can never cost a count". The other findings are races between the delayed start-up bootstrap and set add or remove, an update banner that can stay stuck in "Saving" forever, and a save-failed state the banner itself cannot clear.

Necessity was checked against `necessity-review.md`. No finding met the evidence rule: the platform splits are test or platform seams, and the guards on stored data (dismissal time, cache keys, set-file image URLs) sit on trust boundaries.

## Critical Issues

### CR-01: Taps made after the drain and before the reload are lost

**File:** `app/src/offline/applyUpdate.ts:23-27`, `app/src/offline/serviceWorker.web.ts:24-26,51-59`, `app/src/components/UpdateBanner.tsx:30-32`, `app/src/sorting/queueRegistry.ts:40-49`
**Issue:** `applyUpdate` awaits `drainAll()` and then `activate()`. That calls `navigator.serviceWorker.getRegistration()` (async), posts `SKIP_WAITING`, and waits for the new worker to install-activate. That activation runs Workbox precache cleanup and `cleanupOutdatedCaches`. Then `clientsClaim` fires `controllerchange`, and `location.reload()` runs straight away (line 25).

This window is many event-loop turns long, often 100 ms or more. Throughout it the sorting grid stays fully interactive. The banner only disables its own button in the `saving` phase, and nothing freezes tap input.

A tap in the window is enqueued (`createSorting.ts:51`), shown on screen, and handed to an IndexedDB transaction. `location.reload()` then unloads the document, and an uncommitted IDB transaction is aborted on unload. The user saw the count go up, and after the reload it is gone. This is exactly the loss D-10/D-11 is meant to prevent.

A second, related gap: `drainAll` only loops again when a new queue registers or a tracked write is pending. With two registered queues (one screen left with writes in flight, one open), a tap on queue A while it waits on queue B's `idle()` is not re-checked before it returns `true`.

The e2e test `an update mid-sorting keeps the count…` taps only before the banner tap, so it cannot catch this.
**Fix:** Freeze writes once the update is committed, and drain again right before the reload:
```ts
// queueRegistry.ts
let frozen = false;
export function freezeWrites(): void { frozen = true; }
export function writesFrozen(): boolean { return frozen; }
// final check: every queue idle *now*, synchronously, not only "no new registration"
if (pending.size === 0 && [...counts.keys()].every((q) => q.isIdle())) { ... }

// createSorting.ts tap actions
if (writesFrozen()) return; // or show nothing; the reload is imminent

// applyUpdate.ts
if (!(await drain())) { state.setPhase('save-failed'); return; }
freezeWrites();
if (!(await drain())) { unfreeze(); state.setPhase('save-failed'); return; }
...

// serviceWorker.web.ts
navigator.serviceWorker.addEventListener('controllerchange', () => {
  if (reloadRequested) void drainAll().finally(() => location.reload());
});
```
At minimum, block pointer input over the grid while `phase === 'saving'`, for example with a transparent overlay rendered by `UpdateBanner` or the sorting screen.

## Warnings

### WR-01: The update banner can stay in "Saving your counts…" forever

**File:** `app/src/offline/applyUpdate.ts:27`, `app/src/offline/serviceWorker.web.ts:51-59`
**Issue:** When `activate()` returns `true`, the phase stays `saving` and the only way out is the `controllerchange` reload. If that never arrives, the banner keeps showing "Saving your counts…" with a disabled button for the rest of the session, and Reload is never offered again. Ways it can fail to arrive:
- The worker that got `SKIP_WAITING` becomes redundant because a newer `sw.js` installed in between.
- The worker's activation fails.
- The message lands on a worker without the handler.

The only escape is Dismiss, which hides the notice for the session.
**Fix:** After posting `SKIP_WAITING`, start a timeout (for example 10 s). If `reloadRequested` is still pending when it fires, reset `reloadRequested = false`, re-read `reg.waiting`, and call `updateState.setWaiting(Boolean(reg.waiting))` and `setPhase('ready')` so the user can tap again. Also listen for `statechange` on the posted worker and treat `redundant` the same way.

### WR-02: In the save-failed state, tapping the update banner never retries the failed writes

**File:** `app/src/components/UpdateBanner.tsx:33-35`, `app/src/sorting/queueRegistry.ts:47`
**Issue:** In `save-failed`, the banner calls `applyUpdate` again. That only re-drains and re-reads `failures()`, and nothing replays the failed changes, so every tap gives `save-failed` again. The copy ("Retry saving, then reload") suggests the tap retries, but only the separate `SaveFailureBanner` (`set/[setNum].tsx:71-75`) can clear it. If the failing part can never be stored (for example `apply` returns `null` for a part that no longer exists), the update is blocked for as long as that queue stays registered.
**Fix:** Add `retryAll()` to the registry, which calls `queue.retry()` on every registered queue that has failures, and call it in `applyUpdate` when the previous phase was `save-failed`, before draining:
```ts
if (state.getSnapshot().phase === 'save-failed') await retryAll();
```
Or change the copy so it points the user at the red banner.

### WR-03: The start-up bootstrap can re-download the images of a set removed while it runs

**File:** `app/src/offline/offlineBootstrap.ts:55-77`, `app/src/offline/offlineDownloads.ts:125-137`, `app/src/app/set/[setNum].tsx:112-115`
**Issue:** `runOfflineBootstrap` lists the sets once, then awaits `loadParts` and `listGone` for each set in turn. For a family with several 1,500-part sets that takes seconds. If the user removes set X after its `loadParts` resolved but before `deps.resume(X, …)` runs, the sequence is:
1. Removal runs first: `cancel(X)` finds nothing to cancel and deletes `remembered`, then `removeSet` and `dropImages` run.
2. The bootstrap then calls `resume(X, urls)`, which enqueues a full download of the removed set.

All of X's unique images are fetched again through the rate-limited proxy and stored. They stay cached until the next start's sweep, and status is published for a set that no longer exists.
**Fix:** Keep a session set of removed set numbers in `offlineDownloads`: `cancel()` adds to it, and `enqueueSet()` (a fresh add) removes from it. `resume()` and `retry()` must ignore set numbers in that set. Alternatively, call `sets.getSet(setNum)` in the bootstrap right before `deps.resume` and skip it when it returns `null`.

### WR-04: The bootstrap sweep can delete images that a set re-added during the bootstrap relies on

**File:** `app/src/offline/offlineBootstrap.ts:37-48,79`, `app/src/offline/imageDownloader.ts:182-188`
**Issue:** `cached` is read once, before `listSets`. The comment says only images saved after that read are safe. Images that were already cached but not referenced by any set listed at that time can still be deleted. That covers leftovers from an earlier removal whose `dropImages` failed or was cut short.

If the user re-adds that set (or adds another set sharing those images) while the bootstrap loop runs, the sweep deletes them. The new set's downloader may already have called `store.keys()` (line 184) and counted them as saved. It then reports `null` ("everything saved") while the images are missing offline until the next start.
**Fix:** Before sweeping, re-read the live sets (or keep a "dirty" flag that `enqueueSet` sets) and skip the sweep when the set list changed during the run. Or add every URL enqueued in this session to `referenced` before deleting.

### WR-05: A failed removal leaves the set's image download stopped, with no status and no Retry

**File:** `app/src/app/set/[setNum].tsx:107-121`, `app/src/offline/offlineDownloads.ts:138-143`
**Issue:** `confirm` calls `getOfflineDownloads().cancel(setNum)` before `sets.removeSet`. `cancel` aborts the run, publishes `null` and deletes the `remembered` URL list. If `removeSet` then rejects (the error path the dialog has copy for), the set is still on the device, but:
- Its image download is dead.
- Its card shows nothing, which reads as "all saved".
- `retry()` is a no-op because `remembered` was cleared.

This lasts until the next cold start.
**Fix:** In the `catch`, put the download back. For example, have `cancel` return the URLs it forgot, and call `getOfflineDownloads().resume(setNum, urls, urls.length, navigator.onLine)` when `removeSet` fails. Or remove first and cancel after: the cancel's `await job.finished` still guarantees nothing is in flight before `dropImages`.

### WR-06: On a stalled connection, the Add screen never falls back to the cached search index

**File:** `app/scripts/build-sw.mjs:66-72`, `app/src/catalog/fetchIndex.ts:13`
**Issue:** `index.json` is `NetworkFirst` with no `networkTimeoutSeconds`, and `loadIndex()` calls `fetchJson(INDEX_URL)` with no `timeoutMs`. On lie-fi (connected Wi-Fi with no route, a captive portal, a weak cell signal), `navigator.onLine` is true and the fetch neither resolves nor fails for a long time. The worker's cache fallback only applies after a network error, so "Loading sets…" stays up even though a good copy sits in `rummage-index-v1`. `meta.json` already has `networkTimeoutSeconds: 3`.
**Fix:** Add `networkTimeoutSeconds: 5` (or similar) to the index route. For a first visit with no cache, also give `loadIndex` a deadline (`fetchJson(INDEX_URL, { timeoutMs: … })`) so the existing Retry path appears.

## Info

### IN-01: Non-200 image responses are never consumed or cancelled

**File:** `app/src/offline/imageDownloader.ts:140-172`
**Issue:** For a 404, 429 or 5xx, `response.body` is left unread. Over a 1,500-image run with retries, unread bodies can hold connections or memory until garbage collection.
**Fix:** `void response?.body?.cancel().catch(() => {})` before any path that does not `put` the response.

### IN-02: A rejected `caches.open` is cached for the whole session

**File:** `app/src/offline/imageCache.web.ts:9-10`
**Issue:** `opened ??= caches.open(...)` keeps a rejected promise, so one transient failure (a storage error, or Safari private mode) makes every later `keys`, `put` and `delete` reject until reload.
**Fix:** `opened = caches.open(IMG_CACHE_NAME).catch((e) => { opened = null; throw e; })`.

### IN-03: The download progress bar is hidden from assistive tech inside the card button

**File:** `app/src/components/SetOfflineStatus.tsx:383-392`, `app/src/components/SetCard.tsx:44-59`
**Issue:** The `role="progressbar"` view is a child of the card's `Pressable role=button`. Button children are presentational, so its value is never exposed, and the card label says only ", saving for offline" with no "N of M".
**Fix:** Put the counts in the card label (`, saving for offline, ${done} of ${total}`) and mark the bar `aria-hidden`, or move the bar out of the button like `SetOfflineRetry`.

### IN-04: The save-failed update copy is cut off on narrow screens

**File:** `app/src/components/Banner.tsx:99`, `app/src/components/UpdateBanner.tsx:8`
**Issue:** The info banner title uses `numberOfLines={2}`. At 320 px wide, after the icon, padding and the 44 px dismiss control, "Couldn't save your counts. Retry saving, then reload." needs three lines and loses its instruction. The narrow-screen e2e test only checks the `ready` text.
**Fix:** Drop the line cap for info banners (or use 3), and add the save-failed text to the narrow-screen test.

### IN-05: A removed set's JSON stays in `rummage-data-v1` forever, and is served stale on re-add

**File:** `app/scripts/build-sw.mjs:73-77`, `app/src/app/set/[setNum].tsx:113-115`
**Issue:** Removal drops images but never deletes `/data/v1/sets/<setNum>.json` from the cache-first data cache. Storage grows with every set ever added, and a re-add after a data refresh gets the old file (the Phase 8 hazard already noted in `build-sw.mjs`).
**Fix:** In `dropImages` or the removal flow, also delete `caches.open(DATA_CACHE_NAME)` → `/data/v1/sets/${setNum}.json`.

### IN-06: No-image marks are written under a normalised key but forgotten under the raw `imgUrl`

**File:** `app/src/offline/imageUrls.ts:51-57`, `app/src/data/engines/dexie/DexieEngine.ts` (removeSet, `bulkDelete(unusedImageUrls)`)
**Issue:** `markGone` stores `imageKeyOf(href)`, the URL parser's `pathname + search`, while `removeSet` deletes marks by the raw stored `imgUrl`. A value the parser rewrites (spaces, non-ASCII, `%`-escapes, `./` segments, an absolute same-origin URL) is marked under one key and never forgotten under the other.
**Fix:** Key marks by the raw `imgUrl` (pass it through from `setImageUrls`), or normalise both sides with the same `resolveImageUrl` + `imageKeyOf`.

### IN-07: The manifest has no maskable icon

**File:** `app/public/manifest.webmanifest:10-13`
**Issue:** Both icons are `purpose: "any"` only. Android and Chromium installs put them inside a white adaptive-icon plate. iOS is unaffected.
**Fix:** Add a 512 px icon with a safe-zone margin and `"purpose": "maskable"` (`make-icons.py` can draw it with `margin = big * 0.3`).

### IN-08: The overflow menu has no menu keyboard handling

**File:** `app/src/components/OverflowMenu.tsx:116-167`
**Issue:** The menu uses `role="menu"`/`menuitem`, which tells screen-reader users to expect Arrow, Home and End keys. They do nothing here, and only Tab moves between items. That is harmless with one item, but wrong once a second item is added.
**Fix:** Add Arrow, Home and End handling with roving `tabIndex`, or use a plain list of buttons without menu roles.

### IN-09: An update activated from another tab leaves this tab on the old bundle with a stale banner

**File:** `app/src/offline/serviceWorker.web.ts:24-26`
**Issue:** When another tab or window (for example iPad split view) activates the waiting worker, this tab gets `controllerchange` with `reloadRequested === false`. It keeps running the old JS under the new worker, and `updateState` still says waiting, so the banner stays until tapped. A tap then hides it (`activate` returns `false`) without reloading. A related unverified gap: a `/img/` fetch aborted by the page (cancel or remove) may still complete and be cached by the worker's CacheFirst route after `dropImages`, because Workbox does not pass the client's abort signal on. The next start's sweep recovers that.
**Fix:** On a `controllerchange` the tab did not request, call `updateState.setWaiting(true)` so the banner offers Reload (and keeps the drain), instead of leaving it stale.

---

_Reviewed: 2026-12-01T13:03:13Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
