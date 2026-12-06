# Requirements: Rummage

**Defined:** 2026-11-28
**Core Value:** Pile-by-pile sorting that is fast and never loses a count.

Details for every requirement are in the root spec [`/PROJECT.md`](../PROJECT.md); the section is named in brackets.

## v1 Requirements

### Pipeline [Spec Part 1]

- [x] **PIPE-01**: Pipeline reads the Rebrickable CSV dumps (sets, inventories, inventory_parts, inventory_minifigs, inventory_sets, parts, part_categories, colors, elements) from a local directory and fails clearly if an expected column is missing
- [x] **PIPE-02**: A set's inventory uses its highest inventory version
- [x] **PIPE-03**: Parts of minifigs and sub-sets are expanded into the set's inventory
- [x] **PIPE-04**: Rows with the same `(part_num, color_id)` are merged with summed quantities, and spare parts go to a separate `spares` list
- [x] **PIPE-05**: Each part carries a deterministic element ID (highest numeric when several) or null
- [x] **PIPE-06**: Every colour maps to one of the 14 colour families via `color_families.toml` (transparent colours → Transparent); an unmapped colour fails the run; each family has a sort order and swatch hex
- [x] **PIPE-07**: Pipeline writes `meta.json`, `families.json`, `categories.json`, `sets/index.json` (newest first) and one `sets/{setNum}.json` per set, minified, with image URLs rewritten to `/img/...`
- [x] **PIPE-08**: Output is written atomically (temp directory, then swap)
- [x] **PIPE-09**: Unit tests cover version picking, expansion, merging, spares, family coverage and URL rewriting; golden-file tests build 2–3 sets from a CSV fixture

### App foundation [Spec Part 2: Stack, Local storage, Data model]

- [x] **APP-01**: Expo Router app with Sets, Shopping list and Settings tabs builds as a static single-page web export
- [x] **APP-02**: All data access goes through `SetsRepository`, `ProgressRepository` and `SyncStateRepository`; platform-specific code lives in `*.web.ts` / `*.native.ts` files
- [x] **APP-03**: A storage spike compares `expo-sqlite` on web and Dexie on a real installed iPhone and iPad, records results in `/docs/storage-spike.md`, and the user picks one before it is adopted
- [x] **APP-04**: The chosen storage writes a tap in under 16 ms, loads a 1,500-part set in under 300 ms, and keeps data across app close, reboot and app update
- [x] **APP-05**: The UI follows `/docs/design/DESIGN.md` with an original look, dark mode first (light mode deferred to v2, Phase 2 decision D-09/D-10)

### Sets [Spec Part 2: Screens 1]

- [x] **SETS-01**: User sees their sets with name, set number, part count and a progress ring with percentage found
- [ ] **SETS-02**: Each set card shows its state: pile in progress with parts left in it, number of parts on the shopping list, or "Ready to build"
- [x] **SETS-03**: User can search all sets by number or name and add one
- [x] **SETS-04**: Adding a set downloads its data and all part images with visible progress; afterwards the set works fully offline
- [x] **SETS-05**: User can remove a set; cached images no other set uses are deleted

### Sorting [Spec Part 2: Screens 2, Responsive grid]

- [x] **SORT-01**: The set screen shows one colour pile at a time, with a header showing back, set name, set number, parts still to find and an overall progress ring
- [x] **SORT-02**: A pile rail shows each colour family as a chip (swatch in a progress ring, name, "N left" or "Done"); unfinished piles come first, finished ones move to the end with a different ring colour, and the selected chip is clearly highlighted
- [x] **SORT-03**: The screen opens on the pile last worked on, otherwise on the family with the most parts left
- [x] **SORT-04**: The pile view shows the pile name, "N to find · M found" and a "Hide found" switch (`role="switch"`)
- [x] **SORT-05**: Each part tile shows image, part name, colour name, part number and a stepper (−, "found / required" with "N to find" or "All found", +) with buttons at least 44×44 px
- [x] **SORT-06**: A completed part disables +, gets a "complete" border and moves to the end of the pile (or is hidden with "Hide found"); tiles are sorted by part category, then size
- [x] **SORT-07**: The footer shows "N left in <pile>", notes that missing parts go to the shopping list automatically, and has a "Next: <pile>" button to the next pile with parts left
- [x] **SORT-08**: The grid's column count follows window width (tiles about 160–180 px: 2 columns on a phone, 4–6 on an iPad) and recalculates on rotation and split view; in iPad landscape the rail can be a vertical side column
- [x] **SORT-09**: The largest pile of a 1,500-part set scrolls smoothly in Safari on a mid-range iPhone (virtualised rows, only the selected pile rendered)
- [x] **SORT-10**: Steppers and progress rings have accessible labels, colour names always appear as text, and status is never shown by colour alone

### Deployment [Spec Part 4]

- [x] **DEPL-01**: The app fits into the server's existing reverse proxy without a second edge proxy (verified as Traefik v3.7 with a `letsencrypt` resolver and a shared `edge` network), with a `compose/rummage.yml` stack added in the `hetzner-deployment` repo
- [x] **DEPL-02**: An nginx web container serves the app (SPA fallback, long cache on hashed bundles, `no-cache` on `index.html`, manifest and service worker) and `/data/v1/` (long cache on set files, short on `meta.json`, gzip/brotli)
- [x] **DEPL-03**: `/img/` is a caching proxy to the Rebrickable image CDN if their terms allow it; otherwise the pipeline downloads the needed images and serves them as static files
- [x] **DEPL-04**: Staging runs on its own subdomain over HTTPS through the existing ACME resolver, with separate staging and production routers and an Uptime Kuma monitor
- [x] **DEPL-05**: CI runs lint (ESLint + Prettier, clippy + rustfmt) and tests for app and server plus a web-export build on every push
- [x] **DEPL-06**: A nightly workflow downloads the dumps, runs the pipeline and publishes the output through the image-based deploy flow (no rsync); on failure the old data stays in place
- [x] **DEPL-07**: Pushing to `main` builds the web image (and the sync image once it exists), pushes to GHCR and dispatches the deploy through the `hetzner-deployment` reusable workflow; this repo never uses SSH or rsync
- [x] **DEPL-08**: `/docs/operations.md` documents deploy, backup restore and log rotation

### Offline / PWA [Spec Part 2: Offline]

- [x] **OFFL-01**: The app is installable to the home screen (manifest, `apple-touch-icon`, status-bar meta tags) and respects safe-area insets
- [x] **OFFL-02**: A Workbox service worker precaches the app shell, serves set files and images cache-first and `meta.json` network-first, and is itself served with `no-cache`
- [x] **OFFL-03**: Part images are put into the image cache when a set is added, not only when first viewed
- [x] **OFFL-04**: The app calls `navigator.storage.persist()` on first start and shows the result in Settings
- [x] **OFFL-05**: When not running as an installed app, a dismissible banner explains "Add to Home Screen" for iOS Safari and why (data is deleted after 7 days unused in a Safari tab)
- [x] **OFFL-06**: Verified on a real iPhone and iPad as installed apps: sets work in airplane mode, including after a reboot

### Sync [Spec Part 3]

- [x] **SYNC-01**: On first start the app generates a 128-bit random sync key, shown in Crockford base32 groups; sync is on by default
- [x] **SYNC-02**: Settings shows the key as text with a copy button and as a QR code, with a note to keep it somewhere safe
- [x] **SYNC-03**: User can enter an existing key inside the installed app; the server state is pulled and merged
- [x] **SYNC-04**: User can generate a new key (new empty sync state) after confirming
- [x] **SYNC-05**: The sync service provides `GET` and `PUT /api/v1/progress` (key only in `Authorization: Bearer`; `PUT` merges and returns the merged document; unknown key → 404 on `GET`, created on `PUT`) and `GET /api/v1/health`
- [x] **SYNC-06**: Merging is last-write-wins per set by `updatedAt`, with tombstones (dropped after 90 days) and rejection of client clocks more than 5 minutes ahead; the same pure merge function exists on server and client and is tested with shared fixtures
- [x] **SYNC-07**: A synced set not yet on the device is downloaded with its images, then its counts are applied, clamped to the local required quantity, ignoring unknown parts
- [x] **SYNC-08**: The client syncs on start, about 5 s after the last change, when going to the background (`keepalive`) and when coming back online; being offline is not an error; Settings shows last synced time and last error
- [x] **SYNC-09**: The service validates input strictly (`deny_unknown_fields`, 512 KB body limit, limits on sets and parts, set-number format) and rate-limits new-key PUTs and failed GETs per IP
- [ ] **SYNC-10**: The key and `Authorization` header are never logged (only the first 8 characters of the key hash), including in Traefik and nginx access logs; only the SHA-256 key hash is stored; the service is reachable only through the proxy on the internal network
- [ ] **SYNC-11**: Documents unused for 18 months are deleted daily, and a nightly `VACUUM INTO` backup keeps 14 days and is picked up by the existing restic backup to Cloudflare R2
- [ ] **SYNC-12**: Integration tests cover create, merge, unknown key, oversized body, unknown fields and rate limit; restore on a freshly installed app and iPhone ↔ iPad sync are verified on devices

### Settings [Spec Part 2: Screens 4]

- [x] **SETT-01**: Settings shows sync status, storage used, data version and Rebrickable attribution

### Shopping list [Spec Part 2: Screens 3]

- [ ] **SHOP-01**: The shopping list is always current from the found counts, with no "I'm finished" step
- [ ] **SHOP-02**: A switch per set controls whether its missing parts are on the list; a set switches on automatically once every pile has been gone through at least once
- [ ] **SHOP-03**: Parts are grouped by colour family, and the same part in the same colour from several sets is one row naming those sets
- [ ] **SHOP-04**: The header shows "N parts · M kinds · from K sets"
- [ ] **SHOP-05**: User can export a BrickLink wanted-list XML and a CSV, shared through the Web Share API with files, falling back to a download
- [ ] **SHOP-06**: A link opens the manufacturer's official replacement-parts service using element IDs, without trademarks in the link text

### Data refresh [Spec Part 2: Data updates]

- [ ] **REFR-01**: On start, when online, the app fetches `meta.json` and offers to refresh sets whose data version is older
- [ ] **REFR-02**: A refresh keeps found counts, matched on `(partNum, colorId)` and clamped to the new required quantity

## v2 Requirements

Deferred. Tracked but not in the current roadmap.

- **NATV-01**: Android APK from the same codebase, using `expo-sqlite` and the document directory behind the existing interfaces
- **NATV-02**: iOS/iPadOS build sideloaded with SideStore and a free Apple ID (unsigned IPA)
- **NATV-03**: Decide whether native builds get sync (open question)
- **POOL-01**: "Bricks": one pool of loose parts shared by all sets

## Out of Scope

| Feature | Reason |
|---------|--------|
| Camera, scanner, image recognition | Not the problem being solved |
| Build suggestions | Not the problem being solved |
| User accounts (login, email, passwords) | The anonymous sync key covers backup and multiple devices |
| Per-part merging or CRDTs | Last-write-wins per set is enough for one person on two devices |
| Rebrickable API calls from the app | Rate-limited, and would expose the API key |
| App Store distribution | No paid Apple Developer account |
| "LEGO" in name, icon, manifest or branding | Trademark |
| Public launch and growth features | The audience is me and my family |

## Traceability

Which phases cover which requirements. Filled in during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| PIPE-01 | Phase 1 | Complete |
| PIPE-02 | Phase 1 | Complete |
| PIPE-03 | Phase 1 | Complete |
| PIPE-04 | Phase 1 | Complete |
| PIPE-05 | Phase 1 | Complete |
| PIPE-06 | Phase 1 | Complete |
| PIPE-07 | Phase 1 | Complete |
| PIPE-08 | Phase 1 | Complete |
| PIPE-09 | Phase 1 | Complete |
| APP-01 | Phase 2 | Complete |
| APP-02 | Phase 2 | Complete |
| APP-03 | Phase 2 | Complete |
| APP-04 | Phase 2 | Complete |
| APP-05 | Phase 2 | Complete |
| SETS-01 | Phase 2 | Complete |
| SETS-02 | Phase 3 | Partial (shopping-list state completes in Phase 7) |
| SETS-03 | Phase 2 | Complete |
| SETS-04 | Phase 5 | Complete |
| SETS-05 | Phase 5 | Complete |
| SORT-01 | Phase 3 | Complete |
| SORT-02 | Phase 3 | Complete |
| SORT-03 | Phase 3 | Complete |
| SORT-04 | Phase 3 | Complete |
| SORT-05 | Phase 3 | Complete |
| SORT-06 | Phase 3 | Complete |
| SORT-07 | Phase 3 | Complete |
| SORT-08 | Phase 3 | Complete |
| SORT-09 | Phase 3 | Complete (verified on Phase 4 staging, plan 04-05) |
| SORT-10 | Phase 3 | Complete |
| DEPL-01 | Phase 4 | Complete |
| DEPL-02 | Phase 4 | Complete |
| DEPL-03 | Phase 4 | Complete |
| DEPL-04 | Phase 4 | Complete |
| DEPL-05 | Phase 4 | Complete |
| DEPL-06 | Phase 4 | Complete |
| DEPL-07 | Phase 4 | Complete |
| DEPL-08 | Phase 4 | Complete |
| OFFL-01 | Phase 5 | Complete |
| OFFL-02 | Phase 5 | Complete |
| OFFL-03 | Phase 5 | Complete |
| OFFL-04 | Phase 5 | Complete |
| OFFL-05 | Phase 5 | Complete |
| OFFL-06 | Phase 5 | Complete |
| SYNC-01 | Phase 6 | Complete |
| SYNC-02 | Phase 6 | Complete |
| SYNC-03 | Phase 6 | Complete |
| SYNC-04 | Phase 6 | Complete |
| SYNC-05 | Phase 6 | Complete |
| SYNC-06 | Phase 6 | Complete |
| SYNC-07 | Phase 6 | Complete |
| SYNC-08 | Phase 6 | Complete |
| SYNC-09 | Phase 6 | Complete |
| SYNC-10 | Phase 6 | Pending |
| SYNC-11 | Phase 6 | Pending |
| SYNC-12 | Phase 6 | Pending |
| SETT-01 | Phase 6 | Complete |
| SHOP-01 | Phase 7 | Pending |
| SHOP-02 | Phase 7 | Pending |
| SHOP-03 | Phase 7 | Pending |
| SHOP-04 | Phase 7 | Pending |
| SHOP-05 | Phase 7 | Pending |
| SHOP-06 | Phase 7 | Pending |
| REFR-01 | Phase 8 | Pending |
| REFR-02 | Phase 8 | Pending |

**Coverage:**
- v1 requirements: 64 total
- Mapped to phases: 64
- Unmapped: 0 ✓

---
*Requirements defined: 2026-11-28*
*Last updated: 2026-11-28 after roadmap creation (traceability filled in; DEPL and SYNC-11 wording adapted to the verified Traefik and image-based deploy setup)*
