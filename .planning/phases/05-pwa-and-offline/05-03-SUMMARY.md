---
phase: 05-pwa-and-offline
plan: 03
subsystem: offline
tags: [cache-api, image-prefetch, pacing, retry, react-native-web, playwright]

requires:
  - phase: 05-pwa-and-offline
    provides: "05-01 cacheNames.ts (IMG_CACHE_NAME) and the chromium project that blocks service workers; 05-02 the offline token and PrimaryButton secondary variant"
provides:
  - "setImageUrls: distinct, same-origin /img/ URLs of a set in code-unit order"
  - "ImageStore seam (imageCache.d.ts / .web.ts / .native.ts) over the rummage-img-v1 Cache API cache"
  - "createImageDownloader: paced (6 in flight, 80 ms start gap), retrying, one-set-at-a-time image downloader with cancel"
  - "offline status store with 250 ms throttle and useOfflineStatus"
  - "getOfflineDownloads() singleton with enqueueSet, retry, cancel (cancel is the hook plan 05-06 calls on set removal)"
  - "SetOfflineStatus and SetOfflineRetry on the set card"
affects: [05-06 resume, backfill and cleanup on removal, 05-04, 05-05]

actuals:
  tokens: 15900
  tasks: 3
  commits: 4
plan_head_before: b84755a60f01d3b47dd0b0030bc9ca8e93aedf34
plan_head_after: 0a5d969b682071087302822d060138b3ce8b0f6a
commits: 4

tech-stack:
  added: []
  patterns:
    - "Page-side prefetch: the page writes /img/ responses straight to Cache API, so it works with or without a controlling service worker and is testable with page.route"
    - "Injected-dependency downloader tested on a virtual clock (sleep advances only when the test fires the earliest timer)"
    - "Sibling Retry: a button next to the card's button inside one surface, never nested in it"

key-files:
  created:
    - app/src/offline/imageUrls.ts
    - app/src/offline/imageCache.d.ts
    - app/src/offline/imageCache.web.ts
    - app/src/offline/imageCache.native.ts
    - app/src/offline/imageDownloader.ts
    - app/src/offline/offlineStore.ts
    - app/src/offline/offlineDownloads.ts
    - app/src/offline/__tests__/imageUrls.test.ts
    - app/src/offline/__tests__/imageDownloader.test.ts
    - app/src/offline/__tests__/offlineStore.test.ts
    - app/src/components/SetOfflineStatus.tsx
    - app/e2e/offline-prefetch.spec.ts
  modified:
    - app/src/components/SetCard.tsx
    - app/src/app/add.tsx

key-decisions:
  - "A failure while navigator.onLine is false ends the whole run at once (problem 'offline', no backoff), so Retry offline fails immediately as the UI-SPEC asks instead of waiting out 3 s of backoff per image"
  - "missing = total - done at the end of a run, so images a stopped run never reached (storage full, offline) are counted as not saved"
  - "A 429 consumes one of the three attempts but replaces the backoff with the pool-wide 2 s pause"
  - "Retry is a sibling row inside the card surface (as the plan flagged), so a Retry tap cannot open the set"

requirements-completed: [SETS-04, OFFL-03]

coverage:
  - deliverable: "Adding a set saves every distinct image once into rummage-img-v1 with progress on the card"
    verification:
      - kind: e2e
        ref: "app/e2e/offline-prefetch.spec.ts#adding a set saves every image once"
        status: pass
    human_judgment: false
  - deliverable: "Download rules: URL validation, dedupe, ordering, pacing, 404, 429 pause, retries, status-200 only, quota and offline stop, cancel, one set at a time, throttle"
    verification:
      - kind: unit
        ref: "app/src/offline/__tests__/imageUrls.test.ts, imageDownloader.test.ts, offlineStore.test.ts"
        status: pass
    human_judgment: false
  - deliverable: "Failed images show a count and a Retry that never opens the set; offline and storage-full lines; waiting line; set opens while saving"
    verification:
      - kind: e2e
        ref: "app/e2e/offline-prefetch.spec.ts (404, failing image and Retry, Retry offline, storage full, one at a time, set opens while saving)"
        status: pass
    human_judgment: false
  - deliverable: "Larger Text wrapping at 320 px, smoothness during a large download, Retry tap on a real iPhone"
    verification: []
    human_judgment: true
    rationale: "Backstop items from the plan: need a real iPhone with Larger Text and a 1,500-part set"

duration: ~95min
completed: 2026-12-01
status: complete
---

# Phase 5 Plan 03: Save a set's images for offline Summary

**Adding a set now saves every distinct part image and the set image into the offline Cache API cache in the background, paced at 6 in flight and 80 ms apart, with a progress bar on the set card, a missing count, and a Retry that sits beside the card's button so it never opens the set.**

## Performance

- **Duration:** ~95 min (wall clock includes waiting for port 8100 held by a sibling worktree)
- **Tasks:** 3 (1 tracer, 1 TDD, 1 auto)
- **Files:** 12 created, 2 modified

## Accomplishments

- `add.tsx` enqueues the set's images after `addSet` and `loadCatalog` and before `close()`, not awaited (D-01). The modal closes as before; the card shows `Saving for offline · done / total` with a `progressbar` role bar and goes quiet when everything is saved.
- `imageDownloader.ts` is platform-neutral with injected store, fetch, clock, sleep and online check. Only status 200 is stored; 404 is "no image"; 429 holds every request start for 2 s; 5xx, 206, status 0 and network errors retry 3 times with 1 s then 2 s backoff; `QuotaExceededError` ends the run as storage-full.
- Task 1 was a tracer: the full vertical slice (URLs, store, downloader, status store, singleton, card line, add.tsx hook, Chromium test with 19 cached paths each fetched once) was committed and verified before the failure rules and Retry were added.
- Failed images show `<n> images not saved for offline` (`1 image` singular), `No connection. Try again when you're online.` or `Not enough storage on this device. Free some space, then tap Retry.`, and a `Retry saving images for <set name>` button.
- A second set added during a download shows `Waiting to save for offline` (no bar) until the first finishes.

## Task Commits

1. **Task 1 (tracer): URLs, paced download into the Cache API, progress on the card** - `b6d1982` (feat)
2. **Task 2 (TDD): download rules under test** - RED `3ac58e6` (test), GREEN `e7c0f84` (feat)
3. **Task 3: failed images on the card, Retry, Chromium tests** - `0a5d969` (feat)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Offline Retry would not "fail at once"**
- **Found during:** Task 2 design (UI-SPEC P6 error: Retry while offline fails at once)
- **Issue:** Treating an offline failure like any other would run 3 attempts with 1 s and 2 s backoff for every image, so the "No connection" line would appear tens of seconds late.
- **Fix:** a failure while `online()` is false stops the run immediately with problem `offline`; the final count is `total - done`.
- **Files modified:** `app/src/offline/imageDownloader.ts`
- **Commit:** `e7c0f84` (covered by the "ends with problem offline" unit test and the "Retry while offline" e2e)

**2. [Rule 3 - Blocking] node_modules symlink breaks the Expo web export in a worktree**
- **Found during:** Task 1 verification
- **Issue:** with `app/node_modules` symlinked to the main checkout, `expo export` produced a bundle with no routes ("No routes found" at runtime; the bundle had no `add` screen). Every Playwright test failed, including untouched ones.
- **Fix:** replaced the symlink with a real copy of the main checkout's `node_modules` (gitignored directory), then removed it before returning. No product change.
- **Verification:** export now code-splits per route and the whole suite passes.

### Plan-shape notes

- Task 1 shipped the downloader with the simple success path (non-200 counted missing without retry); Task 2 wrote the failure tests first (8 RED) and then added the retry, 429, quota and offline rules, as the plan's tracer/TDD split intends.
- The `offlineStore` and `imageUrls` unit tests passed as soon as they were written because Task 1 had already implemented them; only the downloader tests had a RED phase.
- The "storage full" e2e uses Racing Leopard (3 images) instead of Bionicle (19) to keep the run short; it asserts `3 images not saved for offline`.
- `playwright.local.config.ts` (a port 8110 config) was used while a sibling worktree held 8100; it was never committed and is deleted. The final full run used the standard config with `CI=1`.

**Total deviations:** 2 auto-fixed (1 bug, 1 blocking). **Impact:** none on scope or copy.

## Issues Encountered

- Port 8100 was held by a parallel executor's server for several minutes; verification ran first on a temporary config on port 8110, then the standard `CI=1 npm run e2e` (both projects, 76 tests) passed once the port was free.

## Known Stubs

None. Resume on start, the "no image" persistence and backfill for sets added before this plan, and cleanup on removal are plan 05-06; this plan's `remembered` URL list for Retry lives for the session only, by design.

## Threat Flags

None beyond the plan's register. T-05-04 (only same-origin `/img/` URLs, tested with off-origin and non-`/img/` input), T-05-05 (only status 200 stored; 206 and status 0 tested as failures) and T-05-06 (pacing, 2 s pause, 3 attempts, one set at a time, user-triggered) are mitigated and tested.

## Backstop checks still needed on a device

- Larger Text with a 4-digit total (`Saving for offline · 1,142 / 1,380`) wrapping at 320 px beside the 64 px ring.
- Smooth taps elsewhere while a large set downloads at the 250 ms update rate.
- A Retry tap on a real iPhone does not open the set.
- Pacing numbers (RESEARCH A6) against staging with the largest set.

## Verification

- `npm --prefix app test`: 25 suites, 523 tests pass (40 in `src/offline`).
- `npm run typecheck`, `npm run lint`, `prettier --check`: clean.
- `CI=1 npm run e2e` on a fresh `export:test`: 76 passed across both projects.

## Self-Check: PASSED

- All 12 created files exist on disk.
- Commits `b6d1982`, `3ac58e6`, `e7c0f84`, `0a5d969` are ancestors of HEAD.
