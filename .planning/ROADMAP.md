# Roadmap: Rummage

## Overview

Rummage is built in the order the spec lays out, one phase per milestone, because each phase unblocks the next. First the data exists (the Rust pipeline turns Rebrickable CSV dumps into static JSON). Then the app can add a set into local storage, with the storage engine chosen on evidence from a real device. Then the pile-by-pile sorting screen, the heart of the product, gets built and tuned for speed. Staging deployment follows, because everything after it (installing as a home-screen app, offline, sync) can only be tested on a real iPhone and iPad over HTTPS. Then come offline support, sync between devices, the shopping list and finally data refreshes. The full specification is [`/PROJECT.md`](../PROJECT.md); requirement details are in [`REQUIREMENTS.md`](REQUIREMENTS.md).

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Pipeline MVP** - Rust CLI turns Rebrickable CSV dumps into static JSON, with golden tests (completed 2026-11-28)
- [x] **Phase 2: App Skeleton and Storage Spike** - Expo Router tabs, repositories, storage chosen from a real-device spike, add a set from pipeline data (completed 2026-11-29)
- [x] **Phase 3: Sorting Screen** - Pile rail, pile view with steppers, "Next pile" footer, fast responsive grid (completed 2026-11-30)
- [x] **Phase 4: Staging Deployment** - App, data and image route live over HTTPS on the existing Traefik server, with CI, nightly data and image-based deploy (completed 2026-11-30)
- [x] **Phase 5: PWA and Offline** - Installable home-screen app whose sets, images included, work in airplane mode (completed 2026-12-02)
- [ ] **Phase 6: Sync** - Anonymous sync key, Rust sync service, client sync triggers and the Settings screen
- [ ] **Phase 7: Shopping List** - Always-current missing-parts list grouped by colour family, with BrickLink XML and CSV export
- [ ] **Phase 8: Data Refresh** - Newer Rebrickable data offered on start, found counts kept

## Phase Details

### Phase 1: Pipeline MVP
**Goal**: One command turns Rebrickable CSV dumps into the static JSON every later phase reads, and the output is provably correct.
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: PIPE-01, PIPE-02, PIPE-03, PIPE-04, PIPE-05, PIPE-06, PIPE-07, PIPE-08, PIPE-09
**Success Criteria** (what must be TRUE):
  1. Running the CLI against a local directory of Rebrickable CSVs writes `meta.json`, `families.json`, `categories.json`, `sets/index.json` (newest year first) and one minified `sets/{setNum}.json` per set, with all image URLs rewritten to `/img/...`
  2. A set file reflects the rules: highest inventory version only, minifig and sub-set parts folded in, rows with the same `(partNum, colorId)` merged with summed quantities, spare parts in a separate `spares` list, and an element ID that is the highest numeric one or null
  3. Every colour in `colors.csv` lands in one of the 14 families (transparent colours in Transparent); a colour missing from `color_families.toml`, or a CSV with a missing expected column, makes the run fail with a message that names the problem
  4. A failed run leaves the previous output untouched, because output is written to a temp directory and then swapped in
  5. `cargo test` passes, including unit tests for each rule and golden-file tests that build 2-3 known sets from a small CSV fixture
**Notes**: Check the real CSV headers before relying on any column; the spec's names are from memory. Check Rebrickable's current data terms while looking at the dumps. The fixture sets and output from this phase are what Phase 2 loads.
**Plans**: 5/5 plans complete

Plans:
**Wave 1**
- [x] 01-01-PLAN.md — Walking skeleton: Rust toolchain, `/server` workspace, `pipeline build` writes categories.json + meta.json atomically, named CSV errors, crash-safe swap, server CI

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-02-PLAN.md — Colour families: color_families.toml for every colour, fail-loud validation, families.json; user confirms family ids, borderline colours and A2-A4 (checkpoint)
- [x] 01-03-PLAN.md — `pipeline fetch` (streamed, atomic, once a day) and the sliced golden fixture with an independent Python oracle

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 01-04-PLAN.md — Set files and index.json: highest version, minifig/sub-set expansion, merging, spares, element IDs, `/img/` URLs, listing rules

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 01-05-PLAN.md — sizeKey parser, byte-exact golden tests and shuffle determinism, full real-data run report (D-15)

### Phase 2: App Skeleton and Storage Spike
**Goal**: The app runs as a static web export, users can find a set and add it into local storage, and the storage engine is picked from real-device measurements rather than guesswork.
**Mode:** mvp
**Depends on**: Phase 1 (pipeline output supplies the set index and set files)
**Requirements**: APP-01, APP-02, APP-03, APP-04, APP-05, SETS-01, SETS-03
**Success Criteria** (what must be TRUE):
  1. The Expo web export builds as a static single-page app with Sets, Shopping list and Settings tabs, in dark mode first (light mode deferred to v2, D-09/D-10), following `/docs/design/DESIGN.md`
  2. User can search the set index by number or name, add a set, and see it in the Sets list with name, set number, part count and a progress ring; it is still there after closing and reopening the app
  3. All data access goes through `SetsRepository`, `ProgressRepository` and `SyncStateRepository`, with platform-specific code in `*.web.ts` / `*.native.ts` files, so the storage engine can be swapped without touching screens
  4. `/docs/storage-spike.md` records `expo-sqlite` on web against Dexie, measured on a real installed iPhone and iPad, and the user has chosen one before it is adopted
  5. The chosen storage writes a tap in under 16 ms, loads a 1,500-part set in under 300 ms, and keeps its data across closing the app, rebooting and an app update
**Open decisions (ask first)**: Which storage option, after the spike results are in. Do not adopt either option before the user picks. If `expo-sqlite` on web wins, COOP/COEP headers are needed on every route (Phase 4 sets them in one Traefik middleware).
**Notes**: Real-device testing as an installed app needs HTTPS, but staging does not exist until Phase 4. Use a tunnel for the spike, and ask before installing any tooling for it. Check `expo-sqlite` web maturity and header needs as part of the spike. Settings and Shopping list tabs may be placeholders here; their content arrives in Phases 5-7.
**Plans**: 8/8 plans complete

Plans:
**Wave 1**
- [x] 02-01-PLAN.md — App shell: dependency approval (checkpoint), static export with three themed tabs, /data/v1/ dev and test serving, fonts, icons, ESLint guards, Jest, Playwright, CI app job

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 02-02-PLAN.md — Add a set: repository interfaces, memory repositories, shared contract cases, catalog fetch/validate/search, Add set modal, Sets list
- [x] 02-03-PLAN.md — Spike image: Dockerfile + nginx with COOP/COEP, local header checks; user picks route, hostname and data commit (checkpoint); route setup

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 02-04-PLAN.md — Sets screen look: ProgressRing, SetCard, empty state, set screen
- [x] 02-05-PLAN.md — Storage candidates: Dexie and expo-sqlite spike engines, /spike benchmark, contract, survival and Markdown export

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 02-06-PLAN.md — Spike live: synthetic 1,500-row set and spike data, go-live (human action), device round 1 on iPhone 14 and iPad A16 (human action)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 02-07-PLAN.md — docs/storage-spike.md round 1 and the update build, device round 2 (update, reboot), user picks the engine (checkpoint)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 02-08-PLAN.md — Adopt the pick: engine behind createRepositories, persistence e2e, full contract and migrations, loser deleted, final spike record
**UI hint**: yes

### Phase 3: Sorting Screen
**Goal**: Users can sort a set pile by pile, tapping counts that feel instant and are never lost.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: SORT-01, SORT-02, SORT-03, SORT-04, SORT-05, SORT-06, SORT-07, SORT-08, SORT-09, SORT-10, SETS-02
**Success Criteria** (what must be TRUE):
  1. User opens a set and sees one colour pile at a time: a header with back, set name, set number, parts still to find and an overall progress ring, plus a pile rail of family chips (swatch in a progress ring, name, "N left" or "Done"), unfinished piles first, finished piles at the end with a different ring colour, the selected chip clearly highlighted; it opens on the pile last worked on, or the one with the most parts left
  2. User sees the pile name, "N to find · M found" and a "Hide found" switch, and part tiles with image, part name, colour name, part number and a stepper (−, "found / required" with "N to find" or "All found", +) whose buttons are at least 44×44 px; a completed part disables +, gets a "complete" border and moves to the end of the pile (or disappears with "Hide found"); tiles are ordered by part category, then size
  3. The footer shows "N left in <pile>", says that missing parts go to the shopping list automatically, and its "Next: <pile>" button jumps to the next pile with parts left; back on the Sets list, the set's card shows the pile in progress with the parts left in it, or "Ready to build" when everything is found, and its ring shows the current percentage
  4. The tile grid sets its column count from window width (about 160-180 px tiles: 2 columns on a phone, 4-6 on an iPad), recalculates on rotation and split view, and on an iPad in landscape the rail can be a vertical side column
  5. The largest pile of a 1,500-part set scrolls smoothly in Safari on a mid-range iPhone; steppers and progress rings have accessible labels, every part shows its colour name as text, and no status is shown by colour alone
**Notes**: The set card's third state, the number of parts on the shopping list (part of SETS-02), can only show once the shopping list exists, so it is completed in Phase 7. Check FlashList's current web support; if it is weak, use a web virtualisation fallback behind the same list component. Part images use `/img/...` URLs that nothing serves until Phase 4, so use a development stand-in and placeholders for now. The flattening function takes the column count as a parameter and is unit-tested at several widths.
**Plans**: 10/10 plans complete

Plans:
**Wave 1**
- [x] 03-01-PLAN.md — Storage v2 (change_log, catalog, per-pile totals with a tested v1 upgrade), cached families/categories, and the Sets card's live state line (SETS-02 minus the Phase 7 pill)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 03-02-PLAN.md — Tap to count: one pile as a virtualised FlatList grid, optimistic stepper taps with a per-part write queue, applyChange (count, totals, history in one transaction), revert and retry banner, placeholders and dev-only sample images

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 03-03-PLAN.md — Pile view: category headings by sortOrder, "Found (N)" section, pause-then-move of completed parts, per-set Hide found switch

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 03-04-PLAN.md — Move between piles: sorting header, pile rail chips, footer Next, remembered pile, pile-done moment, iPad side rail

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 03-05-PLAN.md — Recent changes sheet with the last 10 steps and Undo (D-05 to D-07 scope addition)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 03-06-PLAN.md — Resize anchor, big-pile virtualisation guard, keyboard focus and DOM accessibility checks, end-of-phase device check (FlashList documented as the fallback)

**Cross-cutting constraints:** <!-- gsd:generated -->
- UI-SPEC S3 partial: partial counts show '<found> / <required>' and 'N to find'; complete shows 'All found' with successBorder and a disabled +
- UI-SPEC S4 error: a failed write reverts the count to the stored value and shows the save-failure banner
- UI-SPEC S4 partial: at 0 found − is disabled; at required + and the count button are disabled; the rest follow the optimistic count
- UI-SPEC S4 interaction: ten fast taps are ten steps; rapid taps never zoom the page (touch-action: manipulation on the controls)
- UI-SPEC S4 loading: no loading state by design; writes are optimistic and never block the control
- UI-SPEC S7 overflow: the failure banner text wraps at 320 px width without clipping and does not cover a tile. Needs a visual check at a narrow viewport
- UI-SPEC S1 partial: a part completing stays in place for 1,000 ms after the last tap, then moves; a − within the pause keeps it; pending tiles show 'All found' while still in the open section

**Gap closure** *(from 03-VERIFICATION.md and 03-REVIEW.md)*
**Wave 1**
- [x] 03-07-PLAN.md — Never lose a count: failures resolved per change (another part's save never clears them), exact retry, move timer after a revert, one store per set visit (CR-01, WR-02, WR-04)
- [x] 03-08-PLAN.md — Grid inside the landscape safe area (one padding rule for grid, banner and footer) and a bounded anchor scroll retry (WR-03, IN-04)

**Wave 2** *(blocked on Wave 1 completion; shares the Playwright port with 03-07)*
- [x] 03-09-PLAN.md — A stored set and Add set get past a catalog download that never answers (10 s deadline, WR-01)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 03-10-PLAN.md — Stacked stepper so "found / required" is fully visible at 320 and 390 px with 3- and 4-digit counts (SORT-05 gap), UI-SPEC Deviation 6, whole CI suite, review dispositions
**UI hint**: yes

### Phase 4: Staging Deployment
**Goal**: The app, its data and part images run on the real Hetzner server over HTTPS, behind the existing Traefik, deployed through the infra repo's image-based flow, so every later phase can be tested on a real iPhone and iPad.
**Mode:** mvp
**Depends on**: Phase 3 (needs the pipeline from Phase 1 and a web export from Phase 2; sits after sorting so the real sorting screen is what gets tested on devices)
**Requirements**: DEPL-01, DEPL-02, DEPL-03, DEPL-04, DEPL-05, DEPL-06, DEPL-07, DEPL-08
**Success Criteria** (what must be TRUE):
  1. Rummage joins the server's existing Traefik without a second edge proxy and is reachable over HTTPS on its own staging subdomain, with separate staging and production routers and an Uptime Kuma monitor on the public URL
  2. Opening the staging URL on an iPhone loads the app, deep links fall back to `index.html`, hashed bundles have long cache headers, `index.html`, the manifest and the service worker are `no-cache`, and `/data/v1/` serves set files with long cache and `meta.json` with a short one, compressed
  3. Part images load from the app's own `/img/` path: through a caching proxy to the Rebrickable image CDN if their terms allow it, otherwise from static files the pipeline downloaded
  4. Every push runs lint (ESLint + Prettier, clippy + rustfmt), tests and a web-export build; a push to `main` builds the web image, pushes it to GHCR and dispatches the deploy through the infra repo's reusable workflow, with no SSH or rsync from this repo; `/docs/operations.md` explains deploy and log rotation
  5. The nightly workflow downloads the dumps, runs the pipeline and publishes the new data through the same image-based flow; if the pipeline fails, the old data stays live
**Open decisions (ask first)**:
  - Domain: the server's domains are subdomains of `infinite-sidequests.dev`, so `rummage.infinite-sidequests.dev` plus a staging subdomain is the natural pick; confirm with the user.
  - Where the nightly pipeline output lives, now that nothing is rsynced: a data image rebuilt nightly and dispatched, a volume, or something else. Weigh the size of the full per-set JSON catalogue. Decide in this phase.
  - Rebrickable image terms (proxying and hotlinking): check them first; if proxying is not allowed, the pipeline downloads the images instead.
  - If the Phase 2 spike chose `expo-sqlite` on web: COOP/COEP headers in one Traefik `headers` middleware.
  - Ask before editing the shared `edge` stack or anything the other stacks (foundry, monitoring, careshift) depend on.
**Notes**: The reverse-proxy question is answered. The host runs Traefik v3.7 (`compose/edge.yml`) with a `letsencrypt` HTTP-challenge resolver, the shared `edge` network, `exposedByDefault=false` and access logs on. The server repo `~/Coding/hetzner-deployment` is the single source of truth for the VPS (Hetzner CX22, Ubuntu 24.04, Podman). This phase spans two repos. In rummage: Dockerfiles for the nginx web image (and the data image if chosen), CI and the deploy workflow that calls the infra repo's `.github/workflows/build-and-deploy.yml` (inputs `image`, `context`, `dockerfile`, `service`, `build-args`; secret `INFRA_DISPATCH_TOKEN`; images pushed as `:latest` and `:sha-<short>`). In `hetzner-deployment`, per `docs/ONBOARDING-NEW-APP.md`: `compose/rummage.yml` with its own bridge network plus `edge`, Traefik labels (catch-all frontend router at priority 1, higher-priority `PathPrefix` routers for `/api`), `secrets/rummage_*.txt.example`, DNS, the Makefile `STACK` entry and the Uptime Kuma monitors. How staging and production map onto services and tags in the dispatch flow needs working out in planning. Keep nginx and Traefik access logs from recording the `Authorization` header from the start (Phase 6 depends on it). The sync container and the backup-restore documentation arrive in Phase 6, which completes DEPL-07 and DEPL-08. **Carried from Phase 3 (deferred UAT test 1, 2026-11-30):** once staging is live, fling-scroll the biggest pile of the 1,500-part set in Safari on a real iPhone and confirm smooth scrolling with no blank rows; this closes SORT-09, which stays unchecked until then.
**Plans**: 7/7 plans complete

Plans:
**Wave 1**
- [x] 04-01-PLAN.md — Web and data images (cache rules, /img/ caching proxy), check and smoke scripts, dispatch helper, CI with Prettier, production export and image smoke
- [x] 04-02-PLAN.md — Infra repo: compose/rummage.yml with four services, STACK entries, env example, prune line, monitor rows; user signs and pushes, DNS records (checkpoint)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 04-03-PLAN.md — Deploy workflow (push to main, CI, staging, live check) and Promote workflow (staging-tested tags to production, no rebuild); CI as workflow_call
- [x] 04-04-PLAN.md — Nightly data: checksum gate, pipeline, smoked data image, GHCR, staging dispatch; tested retention (dry run first); CR-01 swap fix

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 04-05-PLAN.md — docs/operations.md, first publish to staging (checkpoint), SORT-09 device check on 75419-1 (blocking checkpoint, gates the teardown)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 04-06-PLAN.md — Spike teardown in both repos, first Promote to production, Kuma monitors, VPS log facts, retention mode, SORT-09 records (checkpoint)

**Gap closure** *(from 04-UAT.md)*
**Wave 1**
- [x] 04-07-PLAN.md — GHCR retention keeps the 2 newest data versions plus the four alias tags (G-04-2): script default and tests, nightly comment, operations doc, D-07 amended

### Phase 5: PWA and Offline
**Goal**: A set added on an iPhone or iPad works fully offline as an installed home-screen app, images included, and survives a reboot.
**Mode:** mvp
**Depends on**: Phase 4 (service workers and installation need HTTPS, and the staging deployment provides it)
**Requirements**: OFFL-01, OFFL-02, OFFL-03, OFFL-04, OFFL-05, OFFL-06, SETS-04, SETS-05
**Success Criteria** (what must be TRUE):
  1. User can install the app from Safari with "Add to Home Screen" and gets a proper icon, status-bar styling and safe-area-respecting layout; when the app is running in a plain Safari tab instead, a dismissible banner explains how to install and why (iOS deletes a Safari tab's data after 7 days unused)
  2. Adding a set downloads its data and every part image with visible progress, and afterwards that set opens and works with no connection
  3. A Workbox service worker precaches the app shell, serves set files and images cache-first and `meta.json` network-first, and is itself served `no-cache` so a new app version reaches the device
  4. Removing a set deletes the cached images no other set uses, and Settings shows whether persistent storage was granted by the `navigator.storage.persist()` call made on first start
  5. On a real iPhone and iPad running the installed app, a previously added set works in airplane mode, including after rebooting the device
**Notes**: The installed home-screen app has its own storage, separate from Safari; data added in a Safari tab does not carry over, which is the case sync (Phase 6) solves. Respect the outcome of the Rebrickable image-terms decision from Phase 4 when prefetching images. Settings content is built up across phases; this phase adds the persistence result.
**Plans**: 9/9 plans complete
**UI hint**: yes

Plans:
**Wave 1**
- [x] 05-01-PLAN.md — Workbox service worker after every export (workbox-build checkpoint), registration, pwa Playwright project with offline reload, Docker and /sw.js live checks
- [x] 05-02-PLAN.md — Remove set: "…" menu, confirm dialog, tombstone and fresh re-add in both engines, unused-image reference check; shared icons and tokens

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 05-03-PLAN.md — Per-set image prefetch into the Cache API on add, paced for the proxy, with progress, missing count and Retry on the set card
- [x] 05-04-PLAN.md — "A new version is ready · Reload": waiting worker, write-queue drain, reload to the same set and pile
- [x] 05-05-PLAN.md — iOS install banner on the Sets tab (iPhone, iPad, generic, 7-day dismissal) and the Settings Storage row with persist() on start

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 05-06-PLAN.md — Resume and backfill on start, persisted "no image" marks (Dexie v3), removal cancels the download and deletes unused images, start-up sweep

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 05-07-PLAN.md — Final icon (checkpoint), manifest and Apple tags under test, full phase gate, the offline device check runbook and iPhone/iPad UAT

**Gap closure** *(from 05-UAT.md)*
**Wave 1**
- [x] 05-08-PLAN.md — One shared top-clearance rule (topClearance tokens, useScreenTopPadding, statusBarBand web/native seam) with Jest and e2e coverage; the three tab screens clear the iOS status-bar band when installed, browser tabs and native unchanged (G-05-3)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 05-09-PLAN.md — Add set, the set screen header and the sorting header on the same rule; header constants and spike copies removed; DESIGN.md rule, runbook step and the UAT test 3 device re-check (G-05-3)

### Phase 6: Sync
**Goal**: Found counts survive iOS storage wipes and move between iPhone and iPad, with no account and no lost taps.
**Mode:** mvp
**Depends on**: Phase 5 (installed-app storage, offline set downloads and the HTTPS staging environment)
**Requirements**: SYNC-01, SYNC-02, SYNC-03, SYNC-04, SYNC-05, SYNC-06, SYNC-07, SYNC-08, SYNC-09, SYNC-10, SYNC-11, SYNC-12, SETT-01
**Success Criteria** (what must be TRUE):
  1. On first start the app generates a 128-bit key shown in Crockford base32 groups with sync on by default; Settings shows the key as text with a copy button and as a QR code with a note to keep it safe, plus sync status (last synced, last error), storage used, data version and the Rebrickable attribution
  2. User can type or paste an existing key inside the installed app and the server state is pulled and merged: sets not yet on the device are downloaded with their images and their counts applied (clamped to the local required quantity, unknown parts ignored); a freshly installed app restored with the key shows the previous progress; "Generate a new key" starts an empty sync state after confirmation
  3. Counts changed on an iPhone appear on an iPad: the client syncs on start, about 5 s after the last change, when going to the background and when coming back online; being offline is never shown as an error; the newer `updatedAt` wins per set, a deleted set does not come back, and a client clock more than 5 minutes ahead is rejected with a clear error
  4. The sync service answers `GET` and `PUT /api/v1/progress` and `GET /api/v1/health` as specified (key only in `Authorization: Bearer`, unknown key 404 on `GET` and created on `PUT`), rejects oversized bodies, unknown fields and bad set numbers, rate-limits new-key PUTs and failed GETs per IP, and its integration tests cover create, merge, unknown key, oversized body, unknown fields and rate limit
  5. The key and `Authorization` header never appear in any log (service, Traefik or nginx; only the first 8 characters of the key hash are logged), only the SHA-256 key hash is stored, the service is reachable only through the proxy on the internal network, documents unused for 18 months are deleted daily, and a nightly `VACUUM INTO` backup keeps 14 days and is picked up by the existing restic backup to Cloudflare R2
**Notes**: The merge function is pure and exists on both server and client, tested against the same JSON fixtures. Restore must work by typing the key inside the installed app, never through links (links open in Safari, which has separate storage). Ask before adding large dependencies, such as a QR-code library. Server side: the sync container goes through the same image-based flow as Phase 4 (this completes DEPL-07), `/api` gets its own higher-priority Traefik router, an Uptime Kuma monitor watches `/api/v1/health`, and the backup path follows `docs/ONBOARDING-NEW-APP.md` step 11 (a native backup procedure documented in the infra repo's `docs/BACKUPS.md`, or a mount added to `compose/backup.yml`); run one manual backup and confirm it lands in R2. Add backup restore to `/docs/operations.md` (this completes DEPL-08). Traefik's access log is on in the shared edge stack: confirm it drops the `Authorization` header (`accessLog.fields.headers`), and ask before changing the shared edge. Whether native builds ever get sync stays open (v2, NATV-03). Verification on real devices: restore on a freshly installed app, and iPhone to iPad.
**Plans**: 12/15 plans executed
**UI hint**: yes

Plans:
**Wave 1**
- [x] 06-01-PLAN.md — Sync service core: server/sync crate (Axum + rusqlite), health and GET/PUT progress with the key hash, pure merge pinned by shared JSON fixtures, MSRV job scoped to the pipeline (D-22)
- [x] 06-02-PLAN.md — Part detail modal from the tile body with the same stepper (D-19)
- [x] 06-03-PLAN.md — Undo removes the step, legacy undo rows hidden, Show older paging (D-16, D-17)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 06-04-PLAN.md — Service hardening: 1 MB body limit, strict validation, outcome-based per-IP rate limits, key-free access log with canary, concurrency
- [x] 06-05-PLAN.md — First client sync: key on first start, push on start, transaction-safe apply (no lost taps), TS merge on the shared fixtures, sync fake for e2e

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 06-06-PLAN.md — Pile sort options per set: most left, fewest left, catalog, A to Z (D-18)
- [x] 06-07-PLAN.md — Sync container image, smoke and live checks, 18-month cleanup and nightly VACUUM INTO backup
- [x] 06-08-PLAN.md — Sync triggers: 5 s debounce with 30 s ceiling, background keepalive push, resume pull, online (D-21)
- [x] 06-09-PLAN.md — Settings Sync & backup card (switch, status, Sync now, key box, Copy), Sets-screen notice, live list

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 06-10-PLAN.md — Restore sets not on the device (atomic restoreSet, restoring cards, Retry) and removals from other devices (D-12)
- [x] 06-11-PLAN.md — Settings Storage used and Data version rows (SETT-01, D-20)
- [x] 06-12-PLAN.md — Deploy chain for the sync image (Deploy, Promote, dispatch), /api/ guards, infra verifier, operations runbook with backup restore

**Wave 5** *(blocked on Wave 4 completion)*
- [ ] 06-13-PLAN.md — Key flows: enter an existing key (Settings and empty Sets), generate a new key, QR code (D-01 to D-10)
- [ ] 06-14-PLAN.md — Live merge into the open set and the "Synced from another device" history entry (D-14, D-15)

**Wave 6** *(blocked on Wave 5 completion)*
- [ ] 06-15-PLAN.md — Go live: user-signed infra wiring, staging and production deploys, Traefik canary, monitors, first backup in R2, iPhone and iPad checks (checkpoint)

### Phase 7: Shopping List
**Goal**: Whatever is still missing is always one up-to-date shopping list that can be exported straight into BrickLink.
**Mode:** mvp
**Depends on**: Phase 6 (found counts from Phase 3; the per-set shopping-list switch is part of the synced document from Phase 6)
**Requirements**: SHOP-01, SHOP-02, SHOP-03, SHOP-04, SHOP-05, SHOP-06
**Success Criteria** (what must be TRUE):
  1. The Shopping list tab always shows the missing parts computed from the current found counts, with no "I'm finished" step; changing a count on the sorting screen changes the list
  2. A switch per set at the top controls whether that set's missing parts are on the list; a set switches on automatically once every pile has been gone through at least once, and the user can change any switch at any time
  3. Parts are grouped by colour family, the same part in the same colour from several sets is one row whose meta line names the sets, and the header reads "N parts · M kinds · from K sets"
  4. User can export a BrickLink wanted-list XML and a CSV, shared through the Web Share API with files (after `navigator.canShare`) and falling back to a download
  5. A link opens the manufacturer's official replacement-parts service using element IDs, with no trademark in the link text
**Open decisions (ask first)**: Check the replacement-parts service's current URL format before building the link. Decide what "gone through at least once" means in data terms; the spec's data model has no field for it, and whatever is chosen must fit the sync document.
**Notes**: This phase also completes SETS-02 by adding the third set-card state, the number of parts on the shopping list.
**Plans**: TBD
**UI hint**: yes

### Phase 8: Data Refresh
**Goal**: When Rebrickable publishes newer data, users can bring their sets up to date without losing a single count.
**Mode:** mvp
**Depends on**: Phase 7 (sequential; technically needs Phases 5 and 6 for image caching and sync)
**Requirements**: REFR-01, REFR-02
**Success Criteria** (what must be TRUE):
  1. On start, when online, the app fetches `meta.json` and offers to refresh any set whose data version is older; when offline or already current, nothing is offered
  2. After a refresh the user's found counts are intact: parts are matched on `(partNum, colorId)` and each count is clamped to the new required quantity, with removed parts gone and new parts starting at zero
  3. A refreshed set still works fully offline, including images for any newly added parts
**Plans**: TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Pipeline MVP | 5/5 | Complete    | 2026-11-28 |
| 2. App Skeleton and Storage Spike | 8/8 | Complete    | 2026-11-29 |
| 3. Sorting Screen | 10/10 | Complete    | 2026-11-30 |
| 4. Staging Deployment | 7/7 | Complete    | 2026-11-30 |
| 5. PWA and Offline | 9/9 | Complete    | 2026-12-02 |
| 6. Sync | 12/15 | In Progress | - |
| 7. Shopping List | 0/TBD | Not started | - |
| 8. Data Refresh | 0/TBD | Not started | - |

## Backlog

### Phase 999.1: Follow-up — Phase 04 deferred UAT follow-up: Test 1 (BACKLOG)

**Goal:** Resolve the UAT checkpoint deferred during Phase 04 verification
**Source phase:** 04
**Deferred at:** 2026-11-30 during /gsd-verify-work 4 session completion
**Follow-ups:**
- [ ] Test 1: defer — create the four Uptime Kuma monitors from hetzner-deployment docs/MONITORING.md (staging and production web root, and /data/v1/meta.json with keyword dataVersion, Discord notification ticked); completes DEPL-04 (deferred 2026-11-30)

### Phase 999.2: Follow-up — Phase 04 deferred UAT follow-up: Test 3 (BACKLOG)

**Goal:** Resolve the UAT checkpoint deferred during Phase 04 verification
**Source phase:** 04
**Deferred at:** 2026-11-30 during /gsd-verify-work 4 session completion
**Follow-ups:**
- [ ] Test 3: dns entries will be deleted — remove spike leftovers: rummage-spike DNS record, rummage-spike GHCR package, Safari website data and home-screen icon on iPhone and iPad (deferred 2026-11-30)
