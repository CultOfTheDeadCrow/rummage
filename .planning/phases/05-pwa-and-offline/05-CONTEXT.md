# Phase 5: PWA and Offline - Context

**Gathered:** 2026-11-30
**Status:** Ready for planning

<domain>
## Phase Boundary

A set added on an iPhone or iPad works fully offline as an installed home-screen app, images included, and
survives a reboot. In scope: the Workbox service worker added after `expo export`, prefetching each set's images
into a dedicated cache when it is added, removing a set along with its now-unused images, `navigator.storage.persist()`
with its result shown in Settings, an iOS install banner, and verification in airplane mode on real devices
(OFFL-01 to OFFL-06, SETS-04, SETS-05). Sync, storage-used figures, and data-version refresh belong to later phases.

</domain>

<decisions>
## Implementation Decisions

### Add-set download (SETS-04, OFFL-03)
- **D-01:** The add modal closes as soon as the set data is saved, as it does today. Image download progress is shown
  **on the new set card** ("Saving for offline · 142 / 380" plus a bar). The set can be opened and sorted while
  images are still downloading.
- **D-02:** A failed image never blocks the set. When some images fail (connection lost, app closed mid-download),
  the card shows "N images not saved for offline" with a **Retry** button, and missing images are retried
  automatically on the next app start while online. A permanent 404 from the CDN counts as "no image": the tile
  shows the existing part-number placeholder (Phase 3 D-18), and the 404 does not count toward the missing number.
- **D-03:** **Backfill** of sets added before this phase uses the same resume path. On start, any set with uncached
  images starts downloading them. No separate migration UI.
- **D-04:** The set's own image (shown on the set card) is cached with its part images.
- **D-05:** Prefetching stays per-set and is triggered by the user, goes only through our same-origin `/img/` proxy,
  and stays under the proxy's 20 r/s per-client limit (`deploy/web/nginx.conf`). Never catalogue-wide (Phase 4
  deferred note, Rebrickable terms §5.2). Each distinct image URL is fetched once per set, even if several parts share it.

### Removing a set (SETS-05)
- **D-06:** "Remove set" lives in a **"…" menu in the sorting screen header**. Not on the set card, no swipe or long-press.
- **D-07:** A **confirm dialog** names the set and what is lost, e.g. "Remove 10305 Lion Knights' Castle? Your found
  counts (412 of 4,514) will be deleted from this device and from sync." The buttons are a destructive Remove and Cancel.
  There is no undo.
- **D-08:** Removal really deletes the counts: **adding the same set again starts fresh**. The set row keeps a
  `deletedAt` tombstone (spec data model) so Phase 6 sync can keep it removed. The tombstone must not stop the set
  from being added again later. — **Reversibility:** costly — Phase 6's merge rules ("a deleted set does not come back")
  build on this tombstone shape.
- **D-09:** Removing deletes cached images that **no other remaining set uses** (reference check across the other
  sets' image URLs, including set images).

### App updates (OFFL-02)
- **D-10:** A new service worker waits and does not take over by itself. The app shows a quiet banner, **"A new version
  is ready · Reload"**. Tapping it waits for the per-part write queue to drain (`app/src/sorting/writeQueue.ts`) and
  then activates the new worker and reloads. If the banner is ignored, the new version applies on the next cold start.
  The app never reloads by itself in the middle of sorting.
- **D-11:** After a reload you are back on the same set and the same pile (URL plus stored `currentPile`). The scroll
  position resets to the top.

### Install banner and persistence (OFFL-01, OFFL-04, OFFL-05)
- **D-12:** When the app is not running installed (`display-mode: standalone` / `navigator.standalone`), a
  dismissible banner shows **at the top of the Sets tab only**. Never on the sorting screen.
- **D-13:** After it is dismissed, the banner **comes back after 7 days** (the dismissal time is stored locally).
- **D-14:** The wording is **tailored by device**: iPhone and iPad get their own steps (Share button at the bottom
  on iPhone, at the top right on iPad), with the Share icon drawn inline. It also explains why in one sentence: in a
  normal Safari tab, iOS deletes the data after 7 days without use. Other mobile browsers get a short generic line.
  No banner on desktop.
- **D-15:** `navigator.storage.persist()` is called on first start. Settings gets a **"Storage" row** that reads
  "Protected", "Not protected" or "Unknown" (API missing), always as text. When it is not protected, a one-line hint
  below says installing to the Home Screen helps.

### Claude's Discretion
- How the service worker is built (Workbox CLI `injectManifest` vs `generateSW` after `expo export`). Download
  concurrency, as long as it stays within the proxy rate limit. How per-set image progress and missing counts are
  stored (a Dexie table or derived from the cache). Whether removal cancels an in-flight download. How images are
  shared between sets in the reference check.
- What happens when storage is full (QuotaExceeded) during a download: treat it like any other failure (D-02) with a
  clear message, and never lose counts.
- Keep platform code behind `*.web.ts` / `*.native.ts` interfaces (image cache, install detection, persist).
- The existing COOP/COEP headers must pass through the service worker unchanged (02-07). If they break cached images,
  drop COEP first.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Spec and requirements
- `PROJECT.md` (repo root) §"Offline (PWA)", §"Screens" (1. Sets: adding a set downloads all images; 4. Settings),
  §"Stack" (Workbox after `expo export`, `*.web.ts`/`*.native.ts`), and §"Data model" (`deletedAt` tombstone)
- `.planning/REQUIREMENTS.md`: OFFL-01 to OFFL-06, SETS-04, SETS-05
- `.planning/ROADMAP.md`: Phase 5 success criteria and notes

### Design
- `docs/design/DESIGN.md`: tokens, Banner and card components, layout rules (read before building any UI)
- `docs/design/mockups/`: screen mockups

### Prior phase decisions
- `.planning/phases/04-staging-deployment/04-CONTEXT.md`: D-09 `/img/` caching proxy and Rebrickable terms §5.2; the
  deferred note on per-set, rate-limited prefetch
- `docs/storage-spike.md`: the Dexie choice and the survival criteria (close, reboot, app update)
- `docs/operations.md`: the web container, `/img/` proxy, and header checks

### Serving config
- `deploy/web/nginx.conf`: `no-cache` for `/sw.js` / `/service-worker.js`, `index.html` and the manifest; immutable
  `/_expo/static/`; the `/img/` 20 r/s limit and its 30-day cache
- `deploy/check.sh`: the live header checks, to extend for the service worker

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `app/public/manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, and `app/public/index.html`
  (which already has `viewport-fit=cover`, the `apple-mobile-web-app-*` meta tags and the theme colour): OFFL-01 is
  mostly in place. Check it on a device and check the safe-area insets.
- `app/src/components/Banner.tsx`: one banner component with danger and success tones. Extend it for the install
  banner and the update banner.
- `app/src/components/PartImage.tsx`: the placeholder on load error is already in place (D-02 relies on it).
- `app/src/components/SetCard.tsx`: where the download progress and missing count go (D-01, D-02).
- `app/src/app/add.tsx`: `add()` saves the set, then loads the catalog. The image prefetch starts after this, in the
  background.
- `app/src/sorting/writeQueue.ts`: the per-part write queue the update reload must drain (D-10).
- `app/src/app/(tabs)/settings.tsx`: a rows card (Build, Set data) to add the Storage row to (D-15).
- `app/scripts/serve-export.mjs` and the Playwright `e2e/` setup: a local way to test the exported build with the
  service worker.

### Established Patterns
- Repository interfaces (`app/src/data/repositories.ts`, `SetsRepository`): remove-set and image-tracking go through
  them, with the shared contract tests in `app/src/data/contract`. `repositories.ts` says remove was left for later.
- Platform splits: `createRepositories.web.ts` / `.native.ts`, `WebGlobalStyles.web.tsx` / `.native.tsx`.
- Plain string comparisons (no `localeCompare`) so every device orders things alike.
- `EXPO_PUBLIC_BUILD_ID` is shown in Settings as the build stamp. It makes a new version visible on a device after an update.

### Integration Points
- The `expo export` web build: the Workbox step runs after it (npm script plus CI web-export job plus `deploy/web/Dockerfile`).
- Root layout `app/src/app/_layout.tsx`: service worker registration, the update banner, and starting resume/backfill on start.
- The sorting header (`app/src/components/SortingHeader.tsx`): the "…" menu for Remove (D-06).

</code_context>

<specifics>
## Specific Ideas

- Card progress wording example: "Saving for offline · 142 / 380". Missing wording: "N images not saved for offline" + Retry.
- The confirm dialog says how many counts are lost ("412 of 4,514").
- Update banner wording: "A new version is ready · Reload".
- Storage row values are text only, never colour alone (accessibility constraint).

</specifics>

<deferred>
## Deferred Ideas

- Possible follow-ups not discussed (planner may raise if they matter): downloading on cellular data, handling
  several sets added at once, restoring the exact scroll position after a reload.

### Reviewed Todos (not folded)
- Part detail modal on card tap — sorting-screen UI, not offline work. Stays pending.
- Pile sort options (by parts left) — sorting-screen UI. Stays pending.
- Undo removes the step instead of adding a history entry — sorting/history. Stays pending, ideally before Phase 6 sync.

</deferred>

---

*Phase: 05-pwa-and-offline*
*Context gathered: 2026-11-30*
