# Phase 5: PWA and Offline - Research

**Researched:** 2026-11-30
**Domain:** Service worker (Workbox) on an Expo web export, Cache API image prefetch, iOS Safari / Home Screen storage behaviour, Dexie schema growth, Playwright offline testing
**Confidence:** HIGH on the build/SW mechanics (each one run in a scratch build this session); MEDIUM on iOS behaviour (WebKit posts read, nothing run on a device); the device checks stay in OFFL-06.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Add-set download (SETS-04, OFFL-03)**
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

**Removing a set (SETS-05)**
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

**App updates (OFFL-02)**
- **D-10:** A new service worker waits and does not take over by itself. The app shows a quiet banner, **"A new version
  is ready · Reload"**. Tapping it waits for the per-part write queue to drain (`app/src/sorting/writeQueue.ts`) and
  then activates the new worker and reloads. If the banner is ignored, the new version applies on the next cold start.
  The app never reloads by itself in the middle of sorting.
- **D-11:** After a reload you are back on the same set and the same pile (URL plus stored `currentPile`). The scroll
  position resets to the top.

**Install banner and persistence (OFFL-01, OFFL-04, OFFL-05)**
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

### Deferred Ideas (OUT OF SCOPE)
- Possible follow-ups not discussed (planner may raise if they matter): downloading on cellular data, handling
  several sets added at once, restoring the exact scroll position after a reload.
- Reviewed todos, not folded: Part detail modal on card tap; Pile sort options (by parts left); Undo removes the step
  instead of adding a history entry. All stay pending.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| OFFL-01 | Installable (manifest, `apple-touch-icon`, status-bar meta tags), safe-area insets | Manifest, three icons (180/192/512) and the Apple meta tags already exist in `app/public/`; only a device check plus small hardening (manifest `id`, optional maskable icon) is left. See "OFFL-01 state of play". |
| OFFL-02 | Workbox SW precaches shell, set files + images cache-first, `meta.json` network-first, SW served `no-cache` | `workbox-build` `generateSW` run after `expo export` (verified in a scratch build: 38 precache entries, 2.6 MB, one 22 KB `sw.js`). nginx already serves `/sw.js` `no-cache`. Update flow: waiting SW + `SKIP_WAITING` (verified in Chromium). |
| OFFL-03 | Part images put into the image cache when a set is added | Page-side prefetch writes straight into the Cache API (`rummage-img-v1`), independent of the SW (so it is testable with the SW blocked). Rate-paced for the proxy's 20 r/s limit. |
| OFFL-04 | `navigator.storage.persist()` on first start, result in Settings | `persist()` then `persisted()` behind `*.web.ts`. WebKit grants by heuristic (e.g. Home Screen app), never prompts. |
| OFFL-05 | Dismissible install banner for iOS Safari, with the why | Pure web detection (`display-mode: standalone`, `navigator.standalone`, iPad = Macintosh UA + `maxTouchPoints > 1`), `localStorage` dismissal time. |
| OFFL-06 | Verified on real iPhone and iPad as installed apps, airplane mode incl. after reboot | Manual device checklist (below). Automatable part: Chromium offline-reload test of the exported build. |
| SETS-04 | Adding a set downloads data + all images with visible progress; then fully offline | Progress store + `SetOfflineStatus`; resume/backfill on start; image state = Cache API (truth for "cached") + one Dexie table for permanent 404s. |
| SETS-05 | Remove a set; cached images no other set uses are deleted | `SetsRepository.removeSet` (one transaction: tombstone + delete counts), then a reference check over remaining sets' `set_parts.imgUrl` + `sets.imgUrl`, then `cache.delete`. |
</phase_requirements>

## Summary

Everything the phase needs can be built with **one new dev dependency (`workbox-build`)** and no new runtime dependency. `workbox-build`'s `generateSW` takes a config object and writes a single self-contained `sw.js` (runtime inlined). I ran it against the real `app/dist` in a scratch directory: 38 precache entries (2.64 MB, largest file the 1.1 MB entry bundle), a 22 KB `sw.js`, a `SKIP_WAITING` message listener included automatically because `skipWaiting` is left false. `injectManifest` is the wrong tool here: I verified it only injects the manifest and does **not** bundle ES imports, so a source SW with `import ... from 'workbox-precaching'` would ship broken, and bundling it would need esbuild/rollup, which the app does not have.

The service worker is deliberately thin. The heavy lifting (prefetching a set's images, progress, resume, removal, reference check) is **page-side code that writes directly to the Cache API** and does not depend on the SW being installed or controlling the page. That gives three wins: OFFL-03 is literally "put explicitly when a set is added", the logic is unit-testable in Jest with an injected store and fetch, and Playwright can test failure paths with `page.route` while the SW is blocked (verified: `page.route` does **not** see requests of a page controlled by a SW, so the existing suite must run with `serviceWorkers: 'block'` and only a new `pwa` project allows them).

The riskiest parts are not the SW but (a) the tombstone: `addSet` today returns `'already-present'` for any stored row including a tombstoned one, which would break D-08; (b) the update drain: `createWriteQueue` has no "wait until idle" method and the queue is created per sorting screen, so D-10 needs a new `idle()` plus a small registry; (c) the proxy rate limit shared by all devices behind one home NAT; (d) iOS behaviours that only a real device can confirm (OFFL-06).

**Primary recommendation:** `workbox-build` (devDependency, `generateSW`, `skipWaiting:false`, `clientsClaim:true`, `inlineWorkboxRuntime:true`) in `app/scripts/build-sw.mjs`, run as the last step of every web export (npm scripts, CI, `deploy/web/Dockerfile`); hand-written registration/update code (no `workbox-window`); page-side Cache API prefetch paced at about 12 requests/s; image state = Cache API for "cached" plus a Dexie `image_gone` table for permanent 404s.

## Project Constraints (from CLAUDE.md)

Source: `/home/reset/Coding/rummage/.claude/CLAUDE.md` [VERIFIED: read this session]

- Platform: PWA first via Expo web export; platform code behind `*.web.ts` / `*.native.ts`; native builds later.
- No App Store, no paid Apple Developer account.
- Performance: under 16 ms per tap write, under 300 ms to load a 1,500-part set, smooth scrolling of the largest pile in Safari. **A 1,700-image download must not make tapping feel slower** (progress throttle 250 ms, no per-image React renders).
- Offline: every added set works fully offline, images included.
- Accessibility: never status by colour alone; accessible labels on controls and progress bars.
- Theme: dark first (UI-SPEC: dark only this phase).
- Trademark: no "LEGO" in app name, icon, manifest or branding (current manifest name is "Rummage – Parts Checklist", clean).
- Data licence: Rebrickable attribution in About; image proxying/hotlinking check (already settled in Phase 4: §5.2 allows hotlinking "ideally through your own cache/CDN"; bulk automated download not allowed, so prefetch stays per-set and user-triggered).
- **Dependencies: keep few; ask before adding large ones or anything that blocks native builds.** `workbox-build` is a build-time devDependency (215 packages, about 78 MB in `node_modules`, 3 moderate `npm audit` advisories in `glob`/`minimatch`, verified in a scratch install). It never ships to a device and cannot block a native build, but it is "large": **the plan must ask the user before adding it** (UI-SPEC checker sign-off says the same). A zero-dependency fallback is described under Alternatives.
- Code quality: ESLint + Prettier; CI runs lint and tests. ESLint forbids importing `dexie` outside `src/data/engines` (so image bookkeeping goes through repositories) and hex literals outside `src/theme`.
- GSD workflow: all file changes go through a GSD command.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| App-shell precache, offline navigation fallback | Browser (service worker) | CDN/Static (nginx serves `sw.js` `no-cache`) | Only a SW can answer navigations and chunk loads offline. |
| `/img/` runtime caching (views of images not prefetched yet) | Browser (SW, cache-first) | API/Backend (nginx `/img/` proxy) | Same cache as the prefetch so a tile seen online is saved too. |
| Per-set image prefetch, progress, resume, retry | Browser (page, Cache API + Dexie) | — | Must be explicit and user-triggered (OFFL-03); not SW-dependent; paced against the nginx limit. |
| Reference-checked image deletion on set removal | Browser (page, Dexie + Cache API) | — | Cross-set knowledge lives in IndexedDB. |
| Set removal + tombstone | Database/Storage (Dexie via `SetsRepository`) | Browser (confirm dialog UI) | One transaction; Phase 6 sync builds on the tombstone row. |
| Update detection and "reload" | Browser (registration `waiting` state) | Browser (write queue drain) | The page must drain counts before activating the new SW. |
| `persist()` and its result | Browser (StorageManager) | — | Web API only; `Unknown` when absent. |
| Install banner (detection, dismissal time) | Browser (`*.web.ts`) | — | `navigator.standalone` / `display-mode`; `localStorage` for the 7-day timer. |
| `sw.js` cache headers, SPA fallback, `/img/` rate limit | CDN/Static (nginx) | Edge (Traefik adds COOP/COEP) | Already built in Phase 4; Phase 5 adds `deploy/check.sh` assertions. |
| Generating `sw.js` | Build (Node script after `expo export`) | CI / Docker build | The SW needs the final file list and hashes of `dist/`. |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `workbox-build` (devDependency) | 7.4.1, published 2026-05-04 [VERIFIED: npm registry `npm view workbox-build version time.modified`] | `generateSW`: precache manifest + runtime routes + `SKIP_WAITING` listener in one `sw.js` | PROJECT.md "Stack" names Workbox after `expo export`; `generateSW` is config-only so no SW source needs bundling (verified). 12M weekly downloads, Chrome team repo (`googlechrome/workbox`), no postinstall, not deprecated [VERIFIED: `gsd-tools query package-legitimacy check` → OK]. |
| Cache API (`caches`) | browser built-in | Image store `rummage-img-v1` written by the page and the SW | Same-origin, shared between window and SW; iOS 17+ gives 60% of disk per origin in a browser app and the same for a Home Screen web app [CITED: webkit.org/blog/14403/updates-to-storage-policy/]. |
| Dexie (existing) | 4.4.7 [VERIFIED: `node -e require('dexie/package.json').version`] | New version-3 table `image_gone`; `removeSet`; tombstone handling | Already the storage engine; the schema is an append-only version list (`schema.ts`). |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `lucide-react-native` (existing) | ^1.83.0 | `share`, `ellipsis`, `trash-2`, `refresh-cw` icons | UI-SPEC says the four are present in the installed package; deep import behind `Icon.tsx`. |
| `@playwright/test` (existing) | 1.65.1 [VERIFIED: `npx playwright --version`] | PWA project: offline reload, update flow, prefetch | Chromium 1208/1255 are installed locally; CI installs chromium. |
| `fake-indexeddb` (existing) | ^6.2.8 | Jest tests for the Dexie additions | Already used by `DexieEngine.test.ts`. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `generateSW` | `injectManifest` | **Does not work without a bundler**: verified that `injectManifest` only replaces `self.__WB_MANIFEST` and leaves `import ... from 'workbox-*'` untouched in `sw.js`. Would need esbuild/rollup plus five `workbox-*` packages. |
| `workbox-window` (≈580 KB unpacked, ships to the browser) | hand-written registration (about 50 lines) | `workbox-window` adds a runtime dependency to the app bundle for ~4 events. Recommended: hand-write it behind `serviceWorker.web.ts`. |
| `workbox-build` (215 packages) | A zero-dependency `build-sw.mjs` that lists `dist/` files with `fs`, hashes them with `crypto`, and a ~120-line hand-written `sw.js` | No dependency question for the user. Costs: you own precache install atomicity, old-cache cleanup, SPA navigation fallback and range/Vary edge cases. OFFL-02's wording says "A Workbox service worker", so only fall back to this if the user declines the dependency. |
| Image state "derived from the cache only" | Dexie row per (set, url) | A 404 cannot be cached, so "no image" needs a persisted marker anyway. Cache API as the truth for "cached" plus one tiny Dexie table for "gone" avoids any cache-vs-DB drift. |

**Installation:**
```bash
cd app && npm install --save-dev workbox-build@7.4.1   # ask the user first (project rule)
```

**Version verification:** `npm view workbox-build version` → `7.4.1`, `time.modified` 2026-05-04, `engines.node >=20.0.0` (repo needs `>=22.13`) [VERIFIED: npm registry].

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| workbox-build | npm | since 2017-05 (9 yrs) | ≈12.0M/wk | github.com/googlechrome/workbox | OK | Approved (devDependency; ask the user first because of size). |
| workbox-window | npm | since 2017 | ≈12.1M/wk | github.com/googlechrome/workbox | OK | **Not recommended** (hand-write the registration instead). Legit, just unneeded. |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none
`gsd-tools query package-legitimacy check --ecosystem npm workbox-build workbox-window` returned `OK` for both; `npm view workbox-build scripts.postinstall` is empty. Tag: `[VERIFIED: npm registry + gsd-tools package-legitimacy]`. The name was first surfaced from PROJECT.md (an authoritative in-repo source) and the official Workbox docs, not from a search.

## Architecture Patterns

### System Architecture Diagram

```
                     BUILD TIME
 expo export ──► dist/ (index.html, _expo/static/js/web/*.js, assets/*.ttf|png,
                        icons, manifest)                     [Dockerfile also adds build.txt,
        │                                                     removes metadata.json]
        ▼
 scripts/build-sw.mjs ── workbox-build generateSW ──► dist/sw.js
        (globIgnores: sw.js, build.txt, metadata.json)       (precache list + 3 runtime routes
                                                              + SKIP_WAITING listener)
                     RUN TIME (installed Home Screen app / Safari)
 ┌────────────────────────────── page (React Native Web) ───────────────────────────────┐
 │ _layout.tsx                                                                          │
 │   ├─ serviceWorker.web.ts: register('/sw.js',{updateViaCache:'none'})                │
 │   │      waiting? ──► UpdateBanner ──tap──► drain write queues ──► postMessage       │
 │   │                                        SKIP_WAITING ──► controllerchange ──► reload
 │   │      visibilitychange(visible) ──► reg.update()                                  │
 │   ├─ requestPersistence()  ──► navigator.storage.persist()/persisted() ──► Settings  │
 │   └─ offline bootstrap ──► for each live set: missing = distinct /img/ URLs         │
 │            − cache.keys() − image_gone  ──► enqueue (one set at a time)              │
 │ add.tsx: addSet() ──► close modal ──► enqueue(set)  ◄── user-triggered (D-05)       │
 │                                                                                      │
 │  imageDownloader (platform-neutral) ──► paced fetch('/img/..') ─┬─ 200 ► cache.put   │
 │     concurrency 6, start-gap ≈80 ms (~12 r/s)                   ├─ 404 ► image_gone  │
 │     progress store (250 ms throttle) ► SetCard / SetOfflineStatus├─ 429/5xx/net ► retry×3 then "missing"
 │                                                                 └─ QuotaExceeded ► stop, card message
 └───────────────┬───────────────────────────────────────────────────────────────────────┘
                 │ every fetch() and <img> goes through the SW when it controls the page
                 ▼
 sw.js:  navigation ─► precached /index.html (SPA fallback; not /data/, /img/, /build.txt)
         /_expo/static, /assets, icons ─► precache
         /img/*  ─► CacheFirst  'rummage-img-v1' (200 only, ignoreVary)   ◄── same cache the page fills
         /data/v1/meta.json ─► NetworkFirst (3 s timeout)
         /data/v1/sets/<n>.json ─► CacheFirst 'rummage-data-v1' (200 only)
                 │ network
                 ▼
 Traefik (COOP same-origin, COEP require-corp, noindex, nosniff) ─► nginx
     /sw.js, /index.html, /manifest.webmanifest: Cache-Control no-cache
     /img/ ─► proxy_cache (30 d) ─► Rebrickable CDN      (limit_req 20 r/s, burst 400, 429 beyond)
     /data/ ─► data container
```

### Recommended Project Structure
```
app/
├── scripts/
│   ├── build-sw.mjs            # workbox-build generateSW, run after expo export
│   ├── sw-config.js            # CJS: IMG_CACHE_NAME, DATA_CACHE_NAME (shared with a Jest test)
│   └── serve-export.mjs        # + /img/ stub, DIST_DIR env, Cache-Control mimic of nginx
├── src/offline/
│   ├── cacheNames.ts           # must equal scripts/sw-config.js (Jest test asserts it)
│   ├── imageCache.d.ts / .web.ts / .native.ts   # ImageStore over Cache API; native = unsupported
│   ├── imageUrls.ts            # distinct, validated /img/ URLs of a set (+ set image)
│   ├── imageDownloader.ts      # platform-neutral: pacing, retry, 404, quota, cancel (injected store+fetch)
│   ├── offlineStore.ts         # per-set progress, useSyncExternalStore, 250 ms throttle
│   ├── useOfflineBootstrap.ts  # resume/backfill on start
│   ├── serviceWorker.d.ts / .web.ts / .native.ts  # register, update-ready state, applyUpdate()
│   ├── persistence.d.ts / .web.ts / .native.ts    # persist() once, persisted()
│   └── installState.d.ts / .web.ts / .native.ts   # device kind, standalone, 7-day dismissal
├── src/sorting/
│   └── queueRegistry.ts        # registerQueue / drainAll for D-10
├── src/data/engines/dexie/schema.ts   # + version 3: image_gone
└── e2e/pwa/*.spec.ts           # SW allowed project
```

### Pattern 1: generateSW after expo export (verified in a scratch run)
**What:** one config-only Node script, last step of every web export.
**When to use:** `npm run export`, `npm run export:test`, CI "Production export", and the Docker build.
**Example:**
```js
// app/scripts/build-sw.mjs   (tested against the real dist in a scratch directory)
import { generateSW } from 'workbox-build';
import { createRequire } from 'node:module';
const { IMG_CACHE_NAME, DATA_CACHE_NAME } = createRequire(import.meta.url)('./sw-config.js');

const { count, size, warnings } = await generateSW({
  globDirectory: 'dist',
  swDest: 'dist/sw.js',
  globPatterns: ['**/*'],
  globIgnores: ['sw.js', 'workbox-*.js', 'build.txt', 'metadata.json'],
  maximumFileSizeToCacheInBytes: 3 * 1024 * 1024, // entry bundle is 1.1 MB today; default limit is 2 MB
  inlineWorkboxRuntime: true,   // one file: sw.js; no workbox-<hash>.js outside the no-cache rule
  sourcemap: false,
  mode: 'production',
  cleanupOutdatedCaches: true,  // only removes old workbox-precache-* caches, never rummage-img-*
  skipWaiting: false,           // => generateSW adds the SKIP_WAITING message listener itself
  clientsClaim: true,           // first install controls the first page (see Pitfall 4)
  navigateFallback: '/index.html',
  navigateFallbackDenylist: [/^\/data\//, /^\/img\//, /^\/build\.txt$/],
  runtimeCaching: [
    { urlPattern: ({ url }) => url.pathname.startsWith('/img/'), handler: 'CacheFirst',
      options: { cacheName: IMG_CACHE_NAME, cacheableResponse: { statuses: [200] },
                 matchOptions: { ignoreVary: true } } },   // NO ExpirationPlugin: it would evict offline images
    { urlPattern: ({ url }) => url.pathname === '/data/v1/meta.json', handler: 'NetworkFirst',
      options: { cacheName: 'rummage-data-meta-v1', networkTimeoutSeconds: 3 } },
    { urlPattern: ({ url }) => /^\/data\/v1\/sets\/[^/]+\.json$/.test(url.pathname), handler: 'CacheFirst',
      options: { cacheName: DATA_CACHE_NAME, cacheableResponse: { statuses: [200] } } },
  ],
});
if (warnings.length) throw new Error(warnings.join('\n'));
console.log(`sw.js: ${count} precache entries, ${(size / 1024).toFixed(0)} KiB`);
```
Source: scratch run of exactly these options, `38 2642970 []`; option names from `developer.chrome.com/docs/workbox/modules/workbox-build` [CITED]; `matchOptions` is present in the installed `GenerateSWOptions.json` schema [VERIFIED: grep in node_modules/workbox-build/build/schema].

Wiring (all three must change or production silently has no SW):
- `app/package.json`: `"export": "expo export --platform web && node scripts/build-sw.mjs"` and the same suffix on `export:test`. [VERIFIED: current scripts read at app/package.json:11-12]
- `deploy/web/Dockerfile` line 18-20 runs `npx expo export --platform web && echo "$BUILD_ID" > dist/build.txt && rm -f dist/metadata.json`. Append `&& node scripts/build-sw.mjs` (the ignore globs make order irrelevant for those two files, but `sw.js` must be generated from the final `dist/`). [VERIFIED: deploy/web/Dockerfile:18-20]
- CI: "Export the web app" and "Production export" call the npm scripts, so they inherit it. No change to `ci.yml`.

### Pattern 2: registration and the update flow (hand-written, no `workbox-window`)
**What:** a small state machine in `serviceWorker.web.ts`.
```ts
// serviceWorker.web.ts (sketch; the event sequence was verified in Chromium: see Pitfall 4)
let reloadRequested = false;
export async function registerServiceWorker(onWaiting: (waiting: boolean) => void) {
  if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  const check = () => onWaiting(!!reg.waiting && !!navigator.serviceWorker.controller);
  reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', check));
  check();
  // An installed iOS app can be suspended for days without a navigation: ask again on every resume.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update(); });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadRequested) location.reload();        // clientsClaim also fires this on first install: ignore it
  });
  return reg;
}
export async function applyUpdate(drain: () => Promise<boolean>) {
  if (!(await drain())) return false;              // false = a count could not be saved: stay put
  const reg = await navigator.serviceWorker.getRegistration();
  reloadRequested = true;
  reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
  return true;
}
```
Never register under `__DEV__`/Metro dev (`expo start --web` serves a different file set); gate on the production build.

### Pattern 3: page-side image prefetch (SW-independent)
**What:** `imageDownloader.ts` is platform-neutral and takes an `ImageStore` (`keys(): Set<string>`, `put(url, Response)`, `delete(url)`), a `fetch`, a clock and a `gone` repository. The `.web.ts` store is `caches.open(IMG_CACHE_NAME)`.
Rules the plan should lock:
1. URL list = distinct non-null `imgUrl` of the set's parts plus the set's own `imgUrl` (D-04, D-05). **Validate every URL**: must resolve to `location.origin` and start with `/img/`; skip anything else (a poisoned set file must not make the app fetch third-party hosts).
2. Skip URLs already in `cache.keys()` (this also reconciles images the SW cached while the user viewed tiles) and URLs in `image_gone`.
3. Pacing: concurrency 6, minimum gap of about 80 ms between request *starts* (about 12 r/s sustained). Rationale: `limit_req ... rate=20r/s` with `burst=400 nodelay` [VERIFIED: deploy/web/nginx.conf:34 `rate=20r/s`, :88 `limit_req zone=rummage_img_rl burst=400 nodelay;`]: a 400 burst is free, then 20 r/s refills; the largest real set in `out/v1` has 1,753 distinct image URLs (`BIGBOX-1`), which would run out the burst; and the tiles the user looks at during the download draw from the same bucket.
4. Per response: `200` → `cache.put(url, response)`; `404` → persist in `image_gone`, counts as done; `429`, `5xx`, network error → retry up to 3 times with 1 s / 2 s backoff (pause the whole pool about 2 s on a 429), then leave it "missing"; `QuotaExceededError` (DOMException name) → stop the run, mark the set `storage-full`, never retry in a loop. Only `response.ok && status === 200` is put (a 206 or an opaque response would throw or poison the cache).
5. Sets download **one at a time** (a global queue); other sets show `Waiting to save for offline` (UI-SPEC state).
6. Each set has an `AbortController`; `removeSet` aborts it first (UI-SPEC: removal cancels the download and never reports it as a failure).
7. Progress: keep counters in memory, publish to the store at most every `offline.progressThrottleMs` (250 ms). `done` = cached + gone.
8. Start-up resume (D-02, D-03): after repositories open, for each live set compute `missing = distinct − cached − gone`; if `missing > 0` and `navigator.onLine !== false`, enqueue. Do not start while offline (the card then shows the missing line and Retry, no "Saving" claim).

### Pattern 4: tombstone and removal in the repository layer
`SetsRepository` gains (the file says "Later phases add methods (remove, ...)" [VERIFIED: app/src/data/repositories.ts:17]):
- `removeSet(setNum, nowIso): Promise<{ imageUrlsToDrop: string[] } | null>`: one `rw` transaction over `sets`, `set_parts`, `change_log`, `ui_state`: delete the set's `set_parts`, `change_log` rows and `ui_state` row; update the set row to `deletedAt: nowIso, updatedAt: nowIso, partsFound: 0, currentPile: null, piles: []` (keep `setNum`, `name`, `year`, `partsRequired`, so sync can still name it). Then, still inside the transaction, compute the URLs of the removed set that no **live** remaining set uses (`sets.imgUrl` and `set_parts.imgUrl` of every other set with `deletedAt === null`).
- `getSet(setNum)`: return `null` for a tombstoned row (today it returns any row [VERIFIED: DexieEngine.ts getSet is `(await db.sets.get(setNum)) ?? null`]); otherwise the sorting screen would open a deleted set.
- `addSet`: **today** it is `if (await db.sets.get(file.setNum)) return 'already-present' as const;` [VERIFIED: app/src/data/engines/dexie/DexieEngine.ts:119]. That makes a re-add of a tombstoned set a silent no-op and breaks D-08. Change it to: row exists **and** `deletedAt === null` → `'already-present'`; otherwise `put` the fresh `toSetRecord(file, nowIso)` (new `addedAt`, `deletedAt: null`) and `bulkAdd` the parts. Add contract cases (`describeRepositoryContract` runs the same cases on Dexie and Memory engines) for: remove then list, remove then getSet null, remove then re-add starts at zero found, removal keeps images used by another set, tombstone row survives.
- Image bookkeeping behind a repository because ESLint forbids `dexie` outside `src/data/engines` [VERIFIED: app/eslint.config.js `ENGINE_PATHS`]: `ImagesRepository` with `listGone(urls)`, `markGone(urls, nowIso)`, `forget(urls)`. Dexie **version 3** = `{ version: 3, stores: { image_gone: 'url' } }`, append-only, no upgrade function [VERIFIED pattern: schema.ts versions 1 and 2 at lines 35 and 46]. `MemoryRepositories` needs the same.

### Pattern 5: draining the write queue for the update banner (D-10)
`WriteQueue` today exposes `enqueue`, `failures`, `subscribeFailures`, `retry`, `subscribeStored` [VERIFIED: app/src/sorting/writeQueue.ts:32-50]; there is no way to wait for idle, and the queue is created per sorting screen by `createSorting` (called from `useSortingSet`). Add:
- `idle(): Promise<void>` to `WriteQueue`: loop `await Promise.all(states' tails)` until every `queued === 0`.
- `queueRegistry.ts`: `registerQueue(queue): () => void` called by `useSortingSet` after `createSorting` (unregister on unmount); `drainAll(): Promise<boolean>` awaits `idle()` on every registered queue, then returns `false` if any `failures().length > 0` (UI-SPEC: "Couldn't save your counts. Retry saving, then reload."). On a tab screen there is no queue and `drainAll` resolves `true` at once.

### Anti-Patterns to Avoid
- **`injectManifest` without a bundler**: ships a `sw.js` with bare ES imports (verified); the SW would fail to install.
- **`skipWaiting: true` or an auto reload**: violates D-10 and can swap lazy-loaded chunks under a running page.
- **`ExpirationPlugin` (maxEntries/maxAge) on the image cache**: would silently evict images that were saved for offline use.
- **Catalogue-wide or unpaced prefetch**: breaks D-05 and Rebrickable §5.2, and gets the VPS blocked.
- **Deriving "no image" from absence in the cache**: a 404 is never in the cache, so it would count as missing forever.
- **Synthesising responses in the SW** (an `offline` page, a `new Response(...)`): such responses carry no COOP/COEP headers; only serve stored responses.
- **`page.route` to simulate failures while the SW is allowed**: verified not to intercept (see Pitfall 3).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Precache list, revisioning, atomic install, old-entry cleanup | A custom hash manifest and install loop | `workbox-build` `generateSW` | Edge cases: partial installs, revision-keyed entries, `cleanupOutdatedCaches`, navigation preload. |
| SPA navigation fallback with exclusions | Custom `fetch` listener | `navigateFallback` + `navigateFallbackDenylist` | Denylist keeps `/data/`, `/img/`, `/build.txt` from returning HTML. |
| Cache-first with "200 only" | Hand-rolled `caches.match` + `put` | `CacheFirst` + `cacheableResponse: {statuses:[200]}` | Never stores a 404/opaque/partial response. |
| Network-first with timeout | Own timeout race | `NetworkFirst` `networkTimeoutSeconds` | Handles the late response and waitUntil lifetimes. |
| Storage quota arithmetic | Own byte counting | Catch `QuotaExceededError` | WebKit warns quota is an upper limit and may change [CITED: webkit.org/blog/14403/]. |
| Install-prompt UI on iOS | A fake "Install" button | The instruction banner (D-14) | iOS has no `beforeinstallprompt`; UI-SPEC already says the banner is not a button. |
| Fixed-position progress for each image | Per-image React state | One external store, 250 ms throttle | A 1,700-image run would otherwise re-render the card thousands of times. |

**Key insight:** the service worker is a transport cache; the product features (progress, retry, removal, reference counts) belong in app code that talks to the Cache API directly, because that is where Dexie, the UI and tests live.

## Runtime State Inventory

Not a rename/refactor phase, but it adds persisted state and removes some; items that must not be forgotten:

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | Existing `sets` rows with `deletedAt: null` and no tombstones yet (nothing ever removed a set). Existing sets have no cached images (backfill D-03). | Dexie v3 adds `image_gone`; no data migration. Backfill = resume on start, code only. |
| Live service config | `deploy/web/nginx.conf` already has the `/sw.js` no-cache rule (line 61) and the `/img/` limit. Traefik adds COOP/COEP. | No nginx change needed. Extend `deploy/check.sh` with `/sw.js` assertions. Verified on staging now: `/sw.js` answers 404 HTML today with COOP/COEP present, as expected before this phase. |
| OS-registered state | Installed Home Screen apps on the user's devices hold the old (no SW) build. | First launch after the deploy registers the SW; the user must open the app once online and let it finish before airplane mode (OFFL-06 checklist). |
| Secrets/env vars | `EXPO_PUBLIC_BUILD_ID` (existing, shown in Settings). | None. Build stamp stays the visible update proof. |
| Build artifacts | `app/dist/` is gitignored and now also contains `sw.js`. | Every export path must run `build-sw.mjs` or production has no SW. |

## Common Pitfalls

### Pitfall 1: the tombstone blocks re-adding
**What goes wrong:** after Remove, adding the same set shows nothing happen (`'already-present'`), or the Add screen shows "Added".
**Why:** `addSet` checks `db.sets.get(setNum)` without looking at `deletedAt`; `getSet` also returns tombstoned rows.
**How to avoid:** Pattern 4 changes plus contract cases. `listSets` already filters `deletedAt === null` [VERIFIED: DexieEngine.ts:110].
**Warning signs:** add.tsx's `stored` set is built from `listSets`, so "Added" is already right; the failure shows only in `addSet` and `getSet`.

### Pitfall 2: unpaced prefetch hits the 20 r/s limit, including from siblings on the same Wi-Fi
**What goes wrong:** `429` on tiles and on the download; tiles stuck on the part-number placeholder because `PartImage` never retries after an error [VERIFIED: PartImage.tsx comment "no retry loop"].
**Why:** one limiter per client IP; Traefik forwards `X-Forwarded-For`, and `real_ip_header X-Forwarded-For` is configured [VERIFIED: nginx.conf], so two devices behind one home NAT share one bucket. [ASSUMED] that the family devices share a public IP.
**How to avoid:** about 12 r/s cap with headroom, 429 backoff, 3 attempts, then "missing" + Retry; one set at a time.

### Pitfall 3: `page.route`-style mocks stop working once a SW controls the page
**What goes wrong:** existing specs (`add-set`, `catalog-stall`, `stepper-fit`, `synthetic`) that use `page.route` would not intercept.
**Why:** verified in Chromium: with the SW controlling, `page.route('**/img/parts/routed.png')` was hit 0 times and the real response (200) came back.
**How to avoid:** default Playwright project `use: { serviceWorkers: 'block' }`; a separate `pwa` project allows them. The app must tolerate a blocked registration (`register()` rejects → ignore).

### Pitfall 4: `clientsClaim: true` fires `controllerchange` on the first install
**What goes wrong:** an unconditional reload in the `controllerchange` handler reloads a fresh first launch (and could loop).
**Why:** verified: first install produced one `controllerchange`; `SKIP_WAITING` on an update produced a second.
**How to avoid:** reload only when the user tapped the banner (`reloadRequested` flag), as in Pattern 2. Why `clientsClaim: true`: so the very first session is already controlled and survives going offline without a reload.

### Pitfall 5: `Vary` mismatch makes cached images miss
**What goes wrong:** `cache.match` returns undefined for an image that is in the cache.
**Why:** the Cache API honours `Vary` unless told otherwise. Measured on staging today: no `Vary` header on `/img/` responses (`content-length: 4663`, `cache-control: public, max-age=2592000`) [VERIFIED: curl of one staging image], so this is defensive only.
**How to avoid:** `matchOptions: { ignoreVary: true }` on the image route; the page-side lookup uses `cache.match(url, { ignoreVary: true })` where it matches at all (prefer `cache.keys()` once).

### Pitfall 6: build artifact skew (`sw.js` older than `dist/`)
**What goes wrong:** the precache list names files that no longer exist (404 at install → the new SW never installs) or misses new chunks (offline white screen).
**Why:** generating `sw.js` before the last change to `dist/` (e.g. the Dockerfile's `rm metadata.json` / `build.txt`).
**How to avoid:** `build-sw.mjs` is the very last step; `globIgnores` for `build.txt`, `metadata.json`, `sw.js`. A Playwright check opens every precache URL listed in `sw.js` against the server (cheap integrity test).

### Pitfall 7: old page, new chunks (deploy skew) when the update is applied
**What goes wrong:** after activation the old page requests an old hashed lazy chunk that Workbox just deleted from the precache.
**Why:** `cleanupOutdatedCaches`/activate removes entries not in the new manifest; nginx has no copy of the old chunk (`^~ /_expo/static/` → plain 404 [VERIFIED: nginx.conf]).
**How to avoid:** reload immediately after `controllerchange` (D-10 already does); the waiting SW does not clean the old precache until it activates, so the old page keeps working until the user taps.

### Pitfall 8: iOS standalone apps are not navigated on resume
**What goes wrong:** the update check never happens for an app that lives in the app switcher for days; the banner never appears.
**Why:** browsers check for a new SW on navigation (and every 24 h); a resumed standalone app does not navigate. [ASSUMED: standard SW behaviour, confirm on device].
**How to avoid:** `reg.update()` on `visibilitychange` → visible (Pattern 2).

### Pitfall 9: a separate storage world for the installed app
**What goes wrong:** a set added in Safari does not exist in the installed app; a user adds to Home Screen, opens it, and sees an empty list; or goes to airplane mode before the first SW install finished.
**Why:** the installed app has its own storage; PROJECT.md already says sync covers it [CITED: PROJECT.md §"iOS details"].
**How to avoid:** the OFFL-06 checklist installs first, launches the icon once online, adds the set there, waits for the card to show nothing about offline, then goes offline. Say so in the install banner's neighbouring docs, not in new UI copy.

### Pitfall 10: the SW cache-first set files vs. Phase 8 data refresh
**What goes wrong:** Phase 8 "offer to refresh a set whose `dataVersion` is older" fetches `/data/v1/sets/<n>.json` and the SW serves the stale cached copy forever.
**Why:** OFFL-02 requires set files cache-first (PROJECT.md: the local DB is the truth anyway).
**How to avoid now:** keep the cache name versioned (`rummage-data-v1`) and record the hazard for Phase 8 (bypass with `cache: 'reload'` plus a SW route that revalidates when asked, or key by `dataVersion`). No Phase 5 work beyond the note.

## Code Examples

### Playwright project split (config shape)
```ts
// app/playwright.config.ts: default project blocks SWs so page.route keeps working; pwa project allows them.
projects: [
  { name: 'chromium', testIgnore: /pwa\//, use: { ...devices['Desktop Chrome'], serviceWorkers: 'block' } },
  { name: 'pwa', testMatch: /pwa\/.*\.spec\.ts/, use: { ...devices['Desktop Chrome'], serviceWorkers: 'allow', baseURL: 'http://localhost:8101' } },
],
webServer: [
  { command: 'node scripts/serve-export.mjs', url: 'http://localhost:8100', env: { RUMMAGE_DATA: 'fixture', PORT: '8100' }, reuseExistingServer: !process.env.CI },
  // COOP/COEP on, like Traefik; a copy of dist/ so the update test can change sw.js
  { command: 'node scripts/serve-export.mjs', url: 'http://localhost:8101', env: { RUMMAGE_DATA: 'fixture', PORT: '8101', COI: '1', DIST_DIR: 'test-results/pwa-dist' }, reuseExistingServer: false },
],
```
The `DIST_DIR` env and a `globalSetup` that copies `dist/` there are new (current `serve-export.mjs` hard-codes `../dist` [VERIFIED: serve-export.mjs `path.resolve(here, '..', 'dist')`]).

### Offline reload with the SW (verified pattern, Chromium)
```ts
await page.goto('/');
await page.evaluate(() => navigator.serviceWorker.ready);       // app registered it; wait for activation
await page.reload();                                            // controlled page
await context.setOffline(true);                                 // verified to also cut the SW's own network
await page.reload();
await expect(page.getByText('Rummage', { exact: true }).first()).toBeVisible();
expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);   // COEP passes through the SW (COI=1)
```
Source: scratch run: precache cache created, offline cached image `200`, offline uncached image `Failed to fetch`, `crossOriginIsolated` stayed `true` offline.

### Update-flow test
```ts
// new sw.js bytes => installs and waits (verified: waiting=true, active=true), then SKIP_WAITING => controllerchange
fs.appendFileSync(path.join(distCopy, 'sw.js'), `\n// v2 ${Date.now()}`);
await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
await expect(page.getByRole('button', { name: 'A new version is ready. Reload.' })).toBeVisible();
```

### nginx/`check.sh` additions (extend, do not replace)
```sh
fetch "web sw" "$WEB" /sw.js
expect_status "web sw" 200
expect_header "web sw" content-type javascript
expect_header "web sw" cache-control no-cache
grep -q 'SKIP_WAITING' "$TMP/b" || fail "web sw" "sw.js has no SKIP_WAITING listener"
pass "web sw.js: 200 javascript, no-cache, update listener present"
# in the --live block: expect_edge "live web sw"   (COOP/COEP on the worker script too)
```
The existing `location ~ ^/(sw|service-worker)\.js$ { add_header Cache-Control "no-cache" always; try_files $uri =404; }` [VERIFIED: nginx.conf:61-64 region] already guarantees a missing SW is a 404, never the HTML fallback.

## OFFL-01 state of play

[VERIFIED: read `app/public/index.html` and `manifest.webmanifest`; `file app/public/*.png`]
- `index.html` already has `viewport-fit=cover`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style` = `black-translucent`, `apple-mobile-web-app-title`, `theme-color`, `<link rel="manifest">`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`.
- Icons: `apple-touch-icon.png` 180×180, `icon-192.png`, `icon-512.png` (placeholder ring mark; `make-icons.py` says "Phase 5 (OFFL-01) owns the final PWA icons").
- Manifest has `start_url` `/`, `scope` `/`, `display` `standalone`, colours `#111214`.
- Small hardening within discretion: add `"id": "/"` and `"orientation"` to the manifest; optionally a `purpose: "maskable"` 512 icon for Android; optionally `<meta name="mobile-web-app-capable" content="yes">` next to the Apple tag [ASSUMED: harmless, newer name]. Keep "LEGO" out of every string.
- iOS 26 changed Add to Home Screen: sites open as web apps by default, and users can switch "Open as Web App" off [CITED: webkit.org WWDC25 notes via search; idownloadblog.com/?p=1042117]. The install banner's "Open as Web App" caveat is worth one line in the device checklist: the toggle must stay on.
- Safe areas: `react-native-safe-area-context` is used throughout (`useSafeAreaInsets`); OFFL-01's remaining work is a device check of top/bottom insets in the installed app (status bar `black-translucent` puts content under the status bar).

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `window.navigator.storage` unsupported on iOS | Storage API (`estimate`, `persist`, `persisted`) supported since Safari 17 / iOS 17; quota 60% of disk per origin in a browser app, same for a Home Screen web app | Safari 17.0 (2023) | `persist()` can be called; WebKit grants by heuristics such as being a Home Screen app [CITED: webkit.org/blog/14403/]. |
| ITP 7-day cap on script-writable storage (IndexedDB, Cache, SW registrations) in Safari | Home Screen web apps have their own days-of-use counter and are not expected to be wiped | 2020 (ITP 2.x) | Basis of the install banner text [CITED: webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/]. |
| Add to Home Screen only for sites with a manifest | iOS 26: every site can open as a web app (toggle) | iOS 26 (2025) | Checklist step: keep "Open as Web App" on. |
| Workbox `generateSW` default `skipWaiting` true in old versions | v7: `skipWaiting: false` default, message listener added | Workbox 5+ | Matches D-10 without extra code. |

**Deprecated/outdated:** do not use `workbox-cli wizard`/`workbox-webpack-plugin` (no Webpack in this build); do not use `workbox-sw` CDN importScripts (offline install risk and an extra third-party host).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `apple-mobile-web-app-capable` is still honoured on iOS 26 and adding `mobile-web-app-capable` is harmless | OFFL-01 | Cosmetic: banner/standalone chrome differs; caught by the device check. |
| A2 | React Native Web's `<Image>` (div background plus hidden `<img>`) requests go through the SW `fetch` handler as normal image requests in WebKit | Pattern 3 / SW routes | Offline tiles would show placeholders; verified in Chromium e2e, confirmed in OFFL-06. |
| A3 | iOS keeps the installed app's SW registration, precache and cache storage across force-quit and reboot | OFFL-06 | This is exactly what OFFL-06 verifies; failure = phase gap. |
| A4 | A resumed iOS standalone app does not check for a new SW on its own (needs `reg.update()` on visibility) | Pitfall 8 | Update banner arrives late; extra `update()` call is harmless anyway. |
| A5 | Family devices share one public IP (one nginx rate-limit bucket) | Pitfall 2 | If wrong, pacing is merely conservative. |
| A6 | Throttle numbers (concurrency 6, about 80 ms start gap, 3 attempts, 250 ms progress) are good tunings | Pattern 3 | Slower or flakier downloads; tune on staging with the largest set. |
| A7 | Only 404 is a permanent "no image" (403/410/other 4xx stay retryable) | Pattern 3 | A permanent 403 would show "1 image not saved" forever; consider treating 410 like 404. |
| A8 | `persist()` returns true for an installed Home Screen app on current iOS | OFFL-04 | Row reads "Not protected" even installed; the UI-SPEC already has copy for it. WebKit only says "heuristics like whether the website is opened as a Home Screen Web App", and a 2024 bug report says `persist()` returned false in some case [CITED: bugs.webkit.org/show_bug.cgi?id=271401, status unconfirmed]. |
| A9 | Average image is about 5 KB (one sample: 4,663 bytes), so 1,750 images ≈ 9 MB, far below quota | Storage | If images were 10× bigger, quota messaging matters more; QuotaExceeded handling is in place regardless. |

## Open Questions

1. **Add `workbox-build` (devDependency, 215 packages, about 78 MB, 3 moderate advisories in `glob`/`minimatch`)?**
   - Known: needed by OFFL-02's wording; build-time only; cannot block native builds.
   - Unclear: the user's tolerance ("ask before adding large ones").
   - Recommendation: the plan opens with a `checkpoint:decision` task; default yes. Fallback: zero-dependency hand-written SW (see Alternatives).
2. **Should `403` count as "no image" like 404?** Our nginx caches 403 for 10 min and returns 404 for non-matching paths. Recommendation: only 404 (D-02 text) and note 410; revisit if staging shows 403s.
3. **Call `persist()` only once or until granted?** D-15 says "on first start". Recommendation (inside discretion): call on every cold start while `persisted()` is false, because WebKit's grant is heuristic and may flip after the user starts using the installed app; it never prompts.
4. **Offline and a set with missing images at start:** the card will show the missing line and Retry (no network attempt). Confirm that this wording is acceptable for a legacy set that has simply never downloaded (UI-SPEC says offline is never an error; the missing line is not an error colour, so likely fine).
5. **How is the SW's state visible on a real device without a Mac?** The Settings build row proves the build; there is no SW indicator. Recommendation: no new UI; the checklist relies on observable behaviour (airplane-mode cold start).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | build script, Jest, Playwright | yes | v24.13.0 (repo needs `>=22.13`; CI uses 22) | — |
| npm | install `workbox-build` | yes | 11.6.2 | — |
| `workbox-build` | OFFL-02 | not yet installed in `app/` | 7.4.1 on registry | hand-written SW |
| Playwright + Chromium | e2e | yes | 1.65.1, chromium-1208/1255 | — |
| Playwright WebKit | iOS-like testing | no (only chromium installed; CI installs chromium only) | — | Chromium with iPhone/iPad user-agent + `hasTouch`; stub `navigator.standalone` via `addInitScript`. Real WebKit only on devices. |
| Docker | `deploy/smoke.sh` image check | yes | 29.10.1 | CI runs it anyway |
| HTTPS host for device tests | OFFL-06 | yes | staging `rummage-staging.infinite-sidequests.dev` reachable, COOP/COEP present, `/sw.js` 404 until this phase ships | — |
| Real iPhone and iPad | OFFL-06 | user-owned | — | none: this is a human check |

**Missing dependencies with no fallback:** real devices (human verification task; `human_verify_mode: end-of-phase` in config).
**Missing dependencies with fallback:** `workbox-build` (above); WebKit in Playwright.

## Validation Architecture

> `workflow.nyquist_validation` is `false` in `.planning/config.json`, but the invoking request asks for this section, so it is included.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Jest 30 (`jest-expo`, platform ios/native resolution) for logic; Playwright 1.65.1 (Chromium) for the exported build |
| Config file | `app/package.json` `jest` block; `app/playwright.config.ts` (to be extended) |
| Quick run command | `cd app && npx jest src/offline src/data src/sorting --ci` |
| Full suite command | `cd app && npm run lint && npm run typecheck && npm test && npm run export:test && npm run e2e` (plus `sh deploy/smoke.sh` for the image) |

Jest resolves `*.native.ts` before `*.web.ts`, so platform-neutral cores (`imageDownloader.ts`, `imageUrls.ts`, `queueRegistry.ts`) carry the logic and take injected stores/fetch; the `.web.ts` files stay thin and are covered by Playwright.

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| OFFL-01 | Manifest fields valid, icons exist at declared sizes, Apple meta tags present in `dist/index.html`, no "LEGO" in manifest/index | unit (reads `app/public` + built `dist`) | `npx jest src/offline/__tests__/pwaAssets.test.ts` | Wave 0 |
| OFFL-01 | Safe-area insets in the installed app | manual (device) | OFFL-06 checklist | manual |
| OFFL-02 | `sw.js` exists after export, lists `index.html`, every `_expo/static/js/web/*.js`, fonts; excludes `build.txt`, `metadata.json`; has `SKIP_WAITING`; route names equal `cacheNames.ts` | unit/script | `npx jest src/offline/__tests__/swBuild.test.ts` (after `npm run export:test`) | Wave 0 |
| OFFL-02 | Offline reload of the app shell, set opens, COEP preserved; `/img/` cached image served offline, uncached fails cleanly | e2e (pwa project) | `npx playwright test --project=pwa e2e/pwa/offline.spec.ts` | Wave 0 |
| OFFL-02 | New `sw.js` waits, banner shows, tap drains the queue then reloads to the same set and pile | e2e (pwa project) | `npx playwright test --project=pwa e2e/pwa/update.spec.ts` | Wave 0 |
| OFFL-02 | `/sw.js` served `no-cache`, JS content type, COOP/COEP live | deploy check | `sh deploy/smoke.sh` (and `check.sh --live` after deploy) | extend `deploy/check.sh` |
| OFFL-03 | Adding a set puts every distinct validated `/img/` URL (parts + set image) in `rummage-img-v1`; each URL fetched once; non-`/img/` URLs ignored | unit (downloader) + e2e | `npx jest src/offline/__tests__/imageDownloader.test.ts`; `npx playwright test e2e/offline-prefetch.spec.ts` | Wave 0 |
| OFFL-03 | Pacing: never more than N starts per second; 429 backs off; 3 attempts then missing; 404 → `image_gone`; QuotaExceeded stops | unit with fake clock/fetch/store | same jest file | Wave 0 |
| OFFL-04 | `persist()` called once per start while unprotected; Storage row shows Protected / Not protected / Unknown / Checking… as text with the right hint | unit (persistence core) + e2e with `addInitScript` stubbing `navigator.storage` | `npx jest src/offline/__tests__/persistence.test.ts`; `npx playwright test e2e/storage-row.spec.ts` | Wave 0 |
| OFFL-05 | Banner shows for iPhone UA, iPad (Macintosh UA + `maxTouchPoints>1`), generic touch; hidden on desktop and when `navigator.standalone` is true; dismissal hides 7 days then returns (fake clock via stored timestamp) | unit (installState core) + e2e (Chromium UA overrides, `addInitScript`) | `npx jest src/offline/__tests__/installState.test.ts`; `npx playwright test e2e/install-banner.spec.ts` | Wave 0 |
| OFFL-06 | Airplane mode, force-quit, reboot on a real iPhone and iPad as installed apps | manual checklist (below) | none possible | manual |
| SETS-04 | Card shows "Saving for offline · done / total" + progressbar role with values, updates throttled, set openable meanwhile, quiet when done; missing line + Retry; Retry tap does not open the set | e2e (default project, SW blocked, `page.route` for 404/failure) | `npx playwright test e2e/offline-prefetch.spec.ts` | Wave 0 |
| SETS-04 | Resume/backfill on start for a set with uncached images, no UI | unit (bootstrap with injected repos) + e2e (seed set, reload) | `npx jest src/offline/__tests__/bootstrap.test.ts` | Wave 0 |
| SETS-05 | `removeSet` deletes counts/history/ui_state, keeps a tombstone, re-add starts at zero; shared images kept, unique images deleted | repository contract (Dexie + Memory) | `npx jest src/data --ci` | extend `src/data/contract/cases.ts` |
| SETS-05 | Header "…" menu, confirm dialog (focus on Cancel, counts in text, failure line), Sets screen empty state after the last removal, download cancelled on removal | e2e | `npx playwright test e2e/remove-set.spec.ts` | Wave 0 |
| (cross) | Existing suite unaffected | e2e default project with SW blocked | `npm run e2e` | exists |

### Sampling Rate
- **Per task commit:** `cd app && npx jest <touched dirs> --ci` plus `npm run lint && npm run typecheck`.
- **Per wave merge:** full Jest + `npm run export:test && npm run e2e` (both projects).
- **Phase gate:** full suite green, `sh deploy/smoke.sh` green, `check.sh --live` green on staging, then the OFFL-06 device checklist, before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `app/playwright.config.ts`: `serviceWorkers: 'block'` default project, `pwa` project, second `webServer` (COI=1, `DIST_DIR` copy) and a `globalSetup` copying `dist/`.
- [ ] `app/scripts/serve-export.mjs`: `/img/` stub (200 tiny PNG; 404 for paths containing `missing`; the e2e currently gets 404 for every image), `DIST_DIR` env, `Cache-Control: no-cache` for `sw.js`/`index.html`/manifest to mimic nginx.
- [ ] `app/scripts/sw-config.js` + `src/offline/__tests__/swBuild.test.ts` (cache-name parity).
- [ ] `e2e/pwa/offline.spec.ts`, `e2e/pwa/update.spec.ts`, `e2e/offline-prefetch.spec.ts`, `e2e/install-banner.spec.ts`, `e2e/storage-row.spec.ts`, `e2e/remove-set.spec.ts`.
- [ ] Jest files listed above; contract cases for `removeSet`, tombstone re-add and `getSet`-null; `MemoryRepositories` parity.
- [ ] Framework install: only `workbox-build` (after approval); nothing else.
- Fixtures to use: small sets from the golden fixture so pacing does not slow e2e (e.g. `65415-1`: 18 parts, `4186868-1`: 58 parts all with images, `1403-1`: 3 parts with one `imgUrl: null`) [VERIFIED: parsed the fixture JSON].

### OFFL-06 device checklist (manual, end-of-phase)
1. Deploy to staging; confirm `sh deploy/check.sh --live ...` passes including the `/sw.js` checks.
2. iPhone, Safari, staging URL: install banner visible with iPhone steps and the "7 days" sentence; Add to Home Screen with "Open as Web App" on. Repeat on iPad (steps say top right).
3. Open the **installed icon**, online. Add a mid-size set. Watch the card go from "Saving for offline" to nothing. Settings shows Storage text and the build id.
4. Airplane mode on. Force-quit. Open the icon: Sets list, the set, piles, tile images, tapping a count all work.
5. Reboot the device with airplane mode still on; repeat step 4.
6. Remove the set: confirm dialog names it and the counts; removal returns to Sets; re-add (online) starts at zero.
7. Deploy a second build; reopen online: banner "A new version is ready · Reload" appears (allow for resume check); tap: lands on the same set and pile, build id changed.

## Security Domain

`security_enforcement` is `false` in `.planning/config.json`; ASVS checks are not enforced, but the phase adds a few trust boundaries worth one line each.

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2/V3/V4 Authentication, session, access | no (no new auth; sync is Phase 6) | — |
| V5 Input Validation | yes | Validate every image URL taken from set data: same-origin, path starts with `/img/` (reuse the allow-pattern idea of the nginx location); `isValidSetNum` already guards set files. |
| V6 Cryptography | no | — |
| V12 Files/Resources | yes | Cache only `status === 200` responses from our own origin. |

### Known Threat Patterns for this stack
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Poisoned set file points `imgUrl` at a third-party host | Information disclosure / SSRF-like | Origin + `/img/` prefix check before any fetch; the SW route only matches `/img/`. |
| Cache poisoning via a bad upstream response | Tampering | nginx already verifies TLS to the CDN and caches under our key; SW stores only 200s; `nosniff` + `sandbox` CSP are on `/img/` responses [VERIFIED: nginx.conf and live headers]. |
| Download hammering the proxy and the VPS | Denial of service | Client pacing plus the server limit; per-set and user-triggered only. |
| Service worker scope abuse | Elevation | `sw.js` at the origin root only; nginx returns 404 for a missing SW (never HTML); `no-cache` so a bad SW can be replaced on next open. |
| Sync key leak into logs | Information disclosure | Not touched here; the SW must not log request headers and `check.sh` canary stays as is. |

## Sources

### Primary (HIGH confidence)
- Scratch experiments in this session (workbox-build 7.4.1 `injectManifest` vs `generateSW` on the real `app/dist`; Playwright 1.65.1 Chromium: install, offline reload with COI=1, `page.route` vs SW, update/`SKIP_WAITING` sequence).
- Repo files read: `deploy/web/nginx.conf`, `deploy/web/Dockerfile`, `deploy/check.sh`, `app/package.json`, `app/playwright.config.ts`, `app/scripts/serve-export.mjs`, `app/src/data/repositories.ts`, `engines/dexie/DexieEngine.ts`, `engines/dexie/schema.ts`, `sorting/writeQueue.ts`, `sorting/createSorting.ts`, `components/PartImage.tsx`, `app/public/*`, `docs/storage-spike.md`, 04-CONTEXT.md, 05-CONTEXT.md, 05-UI-SPEC.md.
- npm registry + `gsd-tools query package-legitimacy check` for `workbox-build`, `workbox-window`.
- One GET of a staging `/img/` URL and `/sw.js` (our own host) for headers.

### Secondary (MEDIUM confidence)
- https://developer.chrome.com/docs/workbox/handling-service-worker-updates (waiting + `SKIP_WAITING` flow; `generateSW` adds the listener when `skipWaiting` is false).
- https://developer.chrome.com/docs/workbox/modules/workbox-build (generateSW options and defaults).
- https://webkit.org/blog/14403/updates-to-storage-policy/ (quotas 60% / 15%, Home Screen apps same as browser app, `persist()` heuristics, QuotaExceeded advice).
- https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ (7-day cap on script-writable storage; Home Screen apps have their own counter).

### Tertiary (LOW confidence)
- https://bugs.webkit.org/show_bug.cgi?id=271401 (`persist()` returning false report, status not confirmed); iOS 26 "Open as Web App" coverage (idownloadblog, MacRumors via search, WebKit WWDC25 notes).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH, `generateSW` built and run against the real export; legitimacy check OK.
- Architecture: HIGH for build/SW/page-side design (exercised in Chromium); MEDIUM for pacing numbers (A6).
- iOS storage/persist/update behaviour: MEDIUM, from WebKit posts only; needs OFFL-06.
- Pitfalls: HIGH for the five verified here (injectManifest, `page.route` vs SW, `clientsClaim` event, tombstone/addSet, missing queue drain); MEDIUM for A2, A4, A5.

**Research date:** 2026-11-30
**Valid until:** 2026-12-30 (Workbox and WebKit move slowly; re-check iOS release notes if a new iOS point release ships before the device pass).
