---
phase: 05-pwa-and-offline
plan: 06
subsystem: offline
tags: [cache-api, dexie, image-prefetch, resume, backfill, sweep, remove-set, playwright]

requires:
  - phase: 05-pwa-and-offline
    provides: "05-02 removeSet with RemovedSet.unusedImageUrls; 05-03 paced image downloader, ImageStore and getOfflineDownloads().cancel; 05-05 OfflineStartup start-up effect"
provides:
  - "runOfflineBootstrap: start-up resume and backfill of every live set with unsaved images, oldest added first, plus the orphan-image sweep"
  - "Dexie version 3 image_gone and ImagesRepository (listGone, markGone, forget) on Repositories.images in both engines"
  - "Downloader 'gone' dependency: a 404 is remembered as no image and never fetched again"
  - "Removal wiring: cancel the set's download, removeSet, delete the images no other set uses"
affects: [05-07 real-device verification, 06 sync (image_gone is local only)]

actuals:
  tokens: 31000
  tasks: 3
  commits: 3
plan_head_before: 59b632cb3ba92b96a8d181fc775102e20e767bfb
plan_head_after: f8044411ddd89103af8de3991d361d76c718d161
commits: 3

tech-stack:
  added: []
  patterns:
    - "Read-keys-before-sets sweep: cache keys are read first, any read failure skips the sweep, so an image of a set added meanwhile is never deleted"
    - "Absolute cache URLs and relative stored imgUrl values are bridged in one adapter (offlineDownloads goneMarks, dropImages) so engines never see an origin"
    - "Append-only Dexie version 3 with no upgrade function"

key-files:
  created:
    - app/src/offline/offlineBootstrap.ts
    - app/src/offline/__tests__/offlineBootstrap.test.ts
    - app/e2e/offline-resume.spec.ts
    - app/e2e/remove-images.spec.ts
  modified:
    - app/src/offline/offlineDownloads.ts
    - app/src/offline/OfflineStartup.tsx
    - app/src/offline/imageDownloader.ts
    - app/src/offline/imageUrls.ts
    - app/src/offline/__tests__/imageDownloader.test.ts
    - app/src/offline/__tests__/imageUrls.test.ts
    - app/src/data/repositories.ts
    - app/src/data/engines/dexie/schema.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/app/set/[setNum].tsx

key-decisions:
  - "image_gone rows are keyed by the imgUrl as the set rows store it ('/img/...'), not by the absolute URL, so removeSet can delete the marks of its unusedImageUrls in the same transaction; offlineDownloads converts at the boundary"
  - "OfflineStartup attaches the images repository on mount, not only when the delayed bootstrap runs, so a 404 for a set added in the first 1.5 s is still remembered"
  - "Offline start publishes the missing count through the existing status store and fetches nothing; Retry stays the only way to try again"

requirements-completed: [SETS-04, SETS-05]

coverage:
  - id: D1
    description: "Opening the app again finishes saving a set's images: a download cut short resumes, a set with nothing cached is backfilled, a fully saved set starts nothing"
    requirement: SETS-04
    verification:
      - kind: e2e
        ref: "app/e2e/offline-resume.spec.ts#closing the app mid-download finishes saving on the next start"
        status: pass
      - kind: e2e
        ref: "app/e2e/offline-resume.spec.ts#a set saved before this phase is backfilled on start"
        status: pass
      - kind: e2e
        ref: "app/e2e/offline-resume.spec.ts#a fully saved set starts nothing on start"
        status: pass
      - kind: unit
        ref: "app/src/offline/__tests__/offlineBootstrap.test.ts (resume, ordering, offline, unsupported)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A permanent 404 is stored in image_gone and never fetched again; Dexie version 3 only adds that store and older databases keep every count"
    requirement: SETS-04
    verification:
      - kind: e2e
        ref: "app/e2e/offline-resume.spec.ts#a 404 is remembered and never fetched again"
        status: pass
      - kind: unit
        ref: "app/src/data/engines/dexie/__tests__/DexieEngine.test.ts (version 3, version-2 database opens) and contract cases 'images ...' on Memory and Dexie"
        status: pass
      - kind: e2e
        ref: "app/e2e/upgrade.spec.ts, app/e2e/persistence.spec.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "Started offline the app fetches nothing and a set with missing images shows the count with Retry, never Saving for offline"
    requirement: SETS-04
    verification:
      - kind: e2e
        ref: "app/e2e/offline-resume.spec.ts#started offline: the missing line and Retry, never Saving"
        status: pass
    human_judgment: false
  - id: D4
    description: "Removing a set cancels its download and deletes the images no other set uses; shared images and their marks stay; adding it again downloads from the start"
    requirement: SETS-05
    verification:
      - kind: e2e
        ref: "app/e2e/remove-images.spec.ts (shared images kept, cancel while downloading, no-image marks cleared)"
        status: pass
      - kind: unit
        ref: "app/src/data/contract/cases.ts 'removeSet forgets the no-image marks ...' on Memory and Dexie"
        status: pass
    human_judgment: false
  - id: D5
    description: "A cached image no live set uses is deleted on the next start; the sweep never deletes on partial knowledge or outside /img/"
    requirement: SETS-05
    verification:
      - kind: e2e
        ref: "app/e2e/remove-images.spec.ts#an image left behind is removed on the next start"
        status: pass
      - kind: unit
        ref: "app/src/offline/__tests__/offlineBootstrap.test.ts (sweep cases)"
        status: pass
    human_judgment: false
  - id: D6
    description: "That resume does not make the first screen or the sorting of a large set stutter on a real iPhone, and that removing a 1,500-part set feels instant"
    verification: []
    human_judgment: true
    rationale: "Timing on a mid-range iPhone cannot be asserted in Chromium; checked on device in plan 05-07"

duration: 150min
completed: 2026-12-01
status: complete
---

# Phase 5 Plan 06: Resume, backfill and removal cleanup Summary

**The offline image cache now heals itself on every start (unfinished downloads resume, old sets are backfilled, a 404 is remembered in Dexie v3 `image_gone`, offline starts fetch nothing) and removal cancels a running download and deletes only the images no other set uses, with a start-up sweep for anything a failed cleanup left behind.**

## Performance

- **Duration:** about 150 min, most of it Playwright web-server start-up and export runs
- **Tasks:** 3 (Task 1 a tracer, Tasks 2 and 3 TDD)
- **Files:** 17 (4 created, 13 modified)

## Accomplishments

- `runOfflineBootstrap` reads the cache keys, then the sets (oldest added first, ties by set number in code-unit order), and for each set with images that are neither cached nor marked "no image" calls `resume`: online it queues the 05-03 downloader (which counts cached URLs as done), offline it only publishes `{ kind: 'missing' }`. `OfflineStartup` starts it 1.5 s after mount; StrictMode's double mount starts it once.
- Dexie version 3 adds `image_gone: 'url'` with no upgrade function. `ImagesRepository` (`listGone`, `markGone`, `forget`) is on `Repositories.images` in the Dexie and Memory engines; `removeSet` deletes the marks of its unused URLs in the same transaction, so a mark of an image another live set uses stays.
- The downloader takes an optional `gone` dependency: a 404 is marked once and counts done, a URL already marked is never fetched, a mark that rejects is logged and still counts done.
- Removal in `RemoveSetFlow`: `cancel(setNum)` (never reported as a failure), `removeSet`, then `dropImages(unusedImageUrls)` without awaiting it. The start-up sweep deletes cached `/img/` keys no live set references, one at a time, and skips entirely on any read failure.
- Tests: 12 new Jest cases for the bootstrap (resume, ordering, offline, gone, sweep), 4 for the downloader's gone dependency, 3 for `imageKeyOf` and `resolveImageUrl`, 4 contract cases on both engines, 2 Dexie version tests, and 9 Playwright tests in two new specs. Full run: Jest 31 suites, 598 tests; Playwright 114 tests across both projects, all green.

## Task Commits

1. **Task 1 (tracer): resume and backfill on start** - `1b8929b` (feat)
2. **Task 2: no-image marks, Dexie v3, offline start** - `e7cbdd7` (feat)
3. **Task 3: removal cancels, deletes unused images** - `f804441` (feat)

**Plan metadata:** the commit adding this file (docs).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `image_gone` keys cannot be absolute URLs if removeSet is to delete them**
- **Found during:** Task 2 (reading removeSet and the stored data)
- **Issue:** The plan says `image_gone` stores absolute URLs (the Cache API keys) and also that `removeSet` deletes the marks of `unusedImageUrls` in its transaction. But `unusedImageUrls` are the stored `imgUrl` values (`/img/parts/...`, relative), and an engine has no origin, so a mark keyed by an absolute URL would never be deleted.
- **Fix:** Marks are keyed by the stored imgUrl form. `imageKeyOf(href, origin)` (new, in `imageUrls.ts`) converts at the boundary in `offlineDownloads.ts`; the downloader and the bootstrap keep working with absolute URLs. `dropImages` resolves each stored value to an absolute `/img/` URL with `resolveImageUrl` (same-origin `/img/` only, T-05-13) before deleting from the cache. The e2e asserts the stored key is the path.
- **Files modified:** app/src/offline/imageUrls.ts, app/src/offline/offlineDownloads.ts, app/src/offline/__tests__/imageUrls.test.ts
- **Commit:** e7cbdd7

**2. [Rule 2 - Missing critical functionality] Images repository attached only after the 1.5 s delay**
- **Found during:** Task 2
- **Issue:** The plan attaches `images` in `startOfflineBootstrap`, which runs 1.5 s after start. A set added in that window would download with no `gone` dependency and its 404s would not be remembered.
- **Fix:** `OfflineStartup` calls `attachImageRepository` on mount; `startOfflineBootstrap` attaches again (harmless).
- **Files modified:** app/src/offline/OfflineStartup.tsx
- **Commit:** e7cbdd7

### Plan-shape notes

- The sweep (Task 3) and `dropImages` / `cancel` forgetting the URL list live in files Task 2 also changed (`offlineBootstrap.ts`, `offlineDownloads.ts`, `offlineBootstrap.test.ts`), so they landed in the Task 2 commit `e7cbdd7`; Task 3's own commit holds the set screen wiring and `remove-images.spec.ts`. The sweep and `dropImages` were first exercised end to end by the Task 3 Playwright run.
- Jest cases for `imageKeyOf` and `resolveImageUrl` were added to `imageUrls.test.ts`, a file not in the plan's list.
- `resume` takes the missing count but does not need it online (the downloader counts); it is used for the offline status line.

**Total deviations:** 2 auto-fixed (1 bug, 1 missing critical). **Impact:** no copy or scope change; the e2e for the 404 mark checks the path rather than the absolute URL.

## Issues Encountered

- The worktree needed a real copy of `app/node_modules` (a symlink poisons Metro's cache); it was removed before the final status check.
- The sandbox rejected some multi-line shell commands that mention "origin" together with other commands; file edits went through the editor tools instead. No product impact.

## Known Stubs

None.

## Threat Flags

None. T-05-11 is mitigated and tested (deletion only of URLs no live set references, keys read before sets, any read failure skips the sweep, shared-image e2e and Jest sweep cases). T-05-12 is mitigated (resume only for the user's own sets, online only, through the 05-03 pacing, 404s remembered). T-05-13 is mitigated (resume and `dropImages` both go through the same-origin `/img/` rule).

## Next Phase Readiness

- Plan 05-07 must check on a real iPhone: that the start-up resume of a large set does not disturb the first screen, that a removal of a large set deletes its images promptly, and what the installed app does on a start with the network off.
- `image_gone` is local only; Phase 6 sync should not carry it.

## Self-Check: PASSED

Created files exist (offlineBootstrap.ts, offlineBootstrap.test.ts, offline-resume.spec.ts, remove-images.spec.ts), commits 1b8929b, e7cbdd7 and f804441 are ancestors of HEAD, acceptance greps return the expected counts (startOfflineBootstrap in OfflineStartup, `BOOTSTRAP_DELAY_MS = 1500`, runOfflineBootstrap in offlineDownloads, `image_gone: 'url'` 1, ImagesRepository in repositories 3, image_gone in DexieEngine at least 3, listGone in Memory, dropImages in the set screen and offlineDownloads, getOfflineDownloads in the set screen 3), typecheck, ESLint, Prettier, Jest (598) and the whole Playwright suite (114) pass.
