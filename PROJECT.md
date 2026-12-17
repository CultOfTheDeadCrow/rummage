# Project: Rummage – a parts checklist for brick sets

**Name:** Rummage (for now). Use `rummage` for package names, container names, the Cargo workspace and the repository. In store-like contexts (the manifest's `name`, page title) use "Rummage – Parts Checklist", because "rummage" alone makes people think of yard sales. The manifest's `short_name` is "Rummage".

## What we're building

An app for people who want to rebuild a brick set from loose parts. The user adds a set by its set number. The app loads the set's full parts inventory, the user goes through their bricks, and the app tracks how many of each part they have found. Whatever is still missing at the end turns into a shopping list.

The app has to work offline (people sort bricks on the floor with bad signal) and stay fast for sets with 1,000+ parts.

**Platform strategy:**

- **The first target is a PWA** (installable web app), mainly for iPhone and iPad. It's built with Expo's web export and installed via "Add to Home Screen".
- There is no paid Apple Developer account, and the App Store isn't involved.
- Native builds (Android APK, iOS via sideloading) come **later** from the same codebase. Don't build them now, but don't make choices that rule them out.

**Not in scope:** a camera or scanner, image recognition, build suggestions, user accounts (login, email, passwords). Don't add these unless asked. Sync exists, but works with an anonymous sync key (see Part 3).

## Architecture overview

```
Rebrickable CSV dumps ──(nightly)──> pipeline (Rust) ──> static JSON ──┐
                                                                       │
Rebrickable image CDN <──(proxy + cache)── nginx (behind Traefik) ─────┤  one domain,
                                                                       │  same origin
PWA (Expo web export, static files) ───────────────────────────────────┤
                                                                       │
Sync service (Rust, Axum + SQLite) <── /api ───────────────────────────┘

Device: PWA with a local database = working copy (works offline)
        Server sync = backup + sync between devices
```

- **Set data:** set data only changes when Rebrickable publishes new dumps. A nightly job pre-builds one JSON file per set, and nginx serves them as static files.
- **User progress:** lives in a **local database on the device**, which is the working copy, so the app works offline. It is **also synced to a small server service**, so it survives iOS clearing browser storage and can be shared between iPhone and iPad.
- **Same origin:** everything runs under one domain on one Hetzner server: app, set data, image proxy and sync API. That means no CORS, and the service worker can cache everything.

## Repository layout

```
/app        Expo app (TypeScript), web-first
/server     Cargo workspace
  /pipeline   Rust CLI: Rebrickable CSVs → static JSON
  /sync       Rust service: progress sync (Axum + SQLite)
/deploy     Traefik labels/config, nginx config, Podman/compose files, deploy scripts
/docs       install and operations notes
/.github    workflows (CI, nightly pipeline, deploy)
```

## Part 1: Data pipeline (`/server/pipeline`, Rust)

A Rust CLI that runs once a night, reads the Rebrickable CSV dumps and writes the static JSON output.

### Input

Use the Rebrickable bulk downloads (https://rebrickable.com/downloads/), not their API. The API is rate-limited, and calling it from the app would expose the API key. Files needed:

- `sets.csv`
- `inventories.csv`
- `inventory_parts.csv`
- `inventory_minifigs.csv`
- `inventory_sets.csv`
- `parts.csv`
- `part_categories.csv`
- `colors.csv`
- `elements.csv`

Before relying on any column, check the actual CSV headers. The column names below are from memory.

### Rules for building a set's inventory

- A set can have several inventory versions. Always use the highest `version`.
- **Expand minifigs:** a minifig in `inventory_minifigs` has its own inventory. Its parts count toward the set.
- **Expand sub-sets:** follow `inventory_sets` and include the parts of each sub-set.
- **Merge duplicates:** combine rows with the same `(part_num, color_id)` by adding up their quantities.
- **Spare parts** (`is_spare = true`) go in a separate `spares` list. They don't count toward "missing".
- **Element IDs:** look up the element ID for each `(part_num, color_id)` in `elements.csv`. If there are several, pick one deterministically (the highest numeric ID). The value can be null; the app must handle that.

### Color families

The app groups parts by **color family**, not by individual color. Keep the mapping from Rebrickable `color_id` to family in a hand-maintained file at `/server/pipeline/data/color_families.toml`.

Families:

- Reds
- Oranges
- Yellows and tans
- Greens
- Blues
- Purples and pinks
- Browns
- Whites
- Light grays
- Dark grays
- Blacks
- Transparent
- Metallic and special
- No color

Rules for the mapping:

- Every color with `is_trans = true` goes into Transparent.
- Every color in `colors.csv` must be mapped. If a color is missing from the mapping, the pipeline **fails loudly**, so new Rebrickable colors can't slip through.
- Each family has a sort order and a representative hex value for its swatch.

### Output

All files are written to `/out/v1/`, and nginx serves them under `/data/v1/`:

- **`meta.json`**
  - `dataVersion` (date of the dumps)
  - `generatedAt`
- **`families.json`**: one entry per color family
  - `id`, `name`, `swatchHex`, `sortOrder`
- **`categories.json`**: one entry per part category
  - `id`, `name`
- **`sets/index.json`**: the search index for all sets
  - `setNum`, `name`, `year`, `numParts`, `imgUrl`
  - Sort by year, newest first.
  - Watch the file size and keep the field names short if needed.
- **`sets/{setNum}.json`**: one file per set. The set number (e.g. `10283-1`) is URL-safe as it is.

**Image URLs** in all files are rewritten to the same-origin proxy path (`/img/...`), not the Rebrickable CDN. See Part 4.

Shape of a set file:

```json
{
  "setNum": "10283-1",
  "name": "...",
  "year": 2021,
  "imgUrl": "/img/...",
  "dataVersion": "2026-11-28",
  "parts": [
    {
      "partNum": "3023",
      "colorId": 71,
      "colorName": "Light Bluish Gray",
      "colorHex": "A0A5A9",
      "isTrans": false,
      "familyId": "light-grays",
      "categoryId": 14,
      "elementId": "4211063",
      "quantity": 12,
      "imgUrl": "/img/..."
    }
  ],
  "spares": []
}
```

Write the output gzip-friendly (no pretty-printing in production) and use atomic writes: write to a temp directory, then swap it in.

### Tests

- **Unit tests** for:
  - picking the inventory version
  - expanding minifigs and sub-sets
  - merging duplicate rows
  - separating spares
  - checking that the color-family mapping covers every color
  - rewriting image URLs
- **Golden-file tests:** build 2–3 known sets from a small CSV fixture and compare against expected JSON.

## Part 2: App (`/app`, Expo + TypeScript, web first)

### Stack

| Purpose | Choice |
|---|---|
| Framework | Expo with **web export** (`web.output: "single"`, a single-page app served as static files) |
| Language | TypeScript in `strict` mode |
| Navigation | Expo Router |
| Local database | **To be decided in a spike (milestone 2)**, behind a repository interface. See "Local storage" below. |
| Lists | **FlashList** (`@shopify/flash-list`). **Check its current web support.** If it's weak, use a web virtualization fallback behind the same list component. |
| Images | `expo-image` for display. Offline caching through the service worker (see "Offline"). |
| PWA | Web app manifest plus a service worker built with **Workbox** (precached app shell, runtime caching). Expo doesn't generate a service worker. Add it as a step after `expo export`. |
| State | Keep it simple: use the DB as the store, React Query or plain hooks on top. No Redux. |
| Tests | Jest for logic (grouping, flattening, counting, sync merging, export formats). Playwright for a smoke test of the web build. |

**Keep the code native-compatible:**

- Put platform-specific code behind interfaces, in `*.web.ts` / `*.native.ts` files: storage, image cache, sharing, haptics.
- The UI and logic layers must not use browser-only APIs directly.

### Local storage

The local database is the working copy. All reads and writes go through a **repository interface** (`SetsRepository`, `ProgressRepository`, `SyncStateRepository`).

**Spike in milestone 2.** Compare the two options below on a real iPhone/iPad as an installed home-screen web app. Write the results in `/docs/storage-spike.md` and **ask before committing to one**.

1. **`expo-sqlite` on web:**
   - Check how mature it is right now.
   - Check which headers it needs. It may need `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy`. With `require-corp`, every resource loaded must be same-origin or send CORP/CORS headers. The same-origin setup is designed for that, but check it anyway.
   - Its benefit: the same SQL and Drizzle schema would also work on native later.
2. **IndexedDB via Dexie:**
   - Mature and needs no special headers.
   - Native would later need a second implementation of the repository interface.

Criteria:
- writes per tap under 16 ms
- loading a 1,500-part set under 300 ms
- survives closing the app, rebooting the device, and an app update
- correct when offline

### Data model

The **key for a part is `(partNum, colorId)`**, not the element ID, because element IDs can be null. Table names below are for SQLite; use the matching stores for IndexedDB.

- **`sets`**:
  - `setNum` (primary key)
  - `name`, `year`, `imgUrl`
  - `dataVersion`
  - `addedAt`
  - `updatedAt` (changes whenever anything in this set changes; used for sync)
  - `deletedAt` (nullable; a tombstone for sync)
  - `onShoppingList` (boolean; whether this set's missing parts are on the shopping list)
  - `currentPile` (the color family the user last sorted)
- **`set_parts`**:
  - `setNum`, `partNum`, `colorId` (together the primary key)
  - `required` (quantity from the set data)
  - `found` (user count, 0 to `required`)
  - denormalized display fields: color name and hex, `familyId`, `categoryId`, `elementId`, `imgUrl`
- **`ui_state`**: view settings such as "Hide found", per set. This is local only and not synced.
- **`sync_state`**: the sync key, `lastSyncedAt`, `lastError`
- Families and categories are cached from their JSON files.

For the MVP, found counts are stored **per set**. Keep the schema simple, but don't hard-code anything that would make a shared "parts pool" across sets impossible later.

### Screens

**Design reference:** read `/docs/design/DESIGN.md` (tokens, components, layout rules) before building any screen. The mockups it refers to are in `/docs/design/mockups/`; screenshots, if any, are in `/docs/design/screens/`. Use an original look. This app is **not** modeled on the layout or wording of other parts-checklist apps: don't copy their screens, labels or flows.

**1. Sets (home tab)**
- Shows the user's sets: name, set number, number of parts, and a progress ring with the percentage found.
- Each card shows its state:
  - while sorting: which pile is in progress and how many parts are left in it
  - with parts on the shopping list: how many
  - complete: "Ready to build"
- An "Add set" button opens a search over `sets/index.json` by number or name.
- Adding a set:
  - downloads `sets/{setNum}.json`
  - writes it to the local database
  - **downloads all part images** into the offline cache, showing progress
- After that, the set must work fully offline.

**2. Sorting a set (pile by pile)**

The idea: people first sort their loose bricks into piles by color, then go through one pile at a time. The screen shows **one color pile at a time**, not one long list of all parts.

- **Header:** back button, set name, set number with the number of parts still to find, and an overall progress ring.
- **Pile rail:** a horizontally scrolling row of color-family chips under the header.
  - Each chip: a swatch inside a progress ring, the family name, and "N left" (or "Done").
  - Tapping a chip selects that pile. The selected chip is clearly highlighted.
  - Families with parts left come first; finished families move to the end of the rail with a different ring color.
  - Open the pile the user last worked on (`currentPile`); default to the family with the most parts left.
- **Pile view:** the selected pile's name, "N to find · M found", and a **"Hide found"** switch (a real checkbox with `role="switch"`).
- **Part tiles:** in a grid (2 columns on a phone; see "Responsive grid").
  - part image, part name, color name and part number
  - a **stepper**: − button, "found / required" in the middle with "N to find" or "All found" underneath, + button. Both buttons at least 44×44 px.
  - When a part is complete: + is disabled, the tile gets a "complete" border, and it moves to the end of the pile (or disappears with "Hide found").
  - Inside a pile, sort tiles by part category, then by size.
  - No undo bar is needed: − is the undo.
  - Haptics only on native later. iOS Safari doesn't support the Vibration API, so give clear visual feedback instead.
- **Footer:** "N left in <pile>", the note that missing parts go to the shopping list automatically, and a **"Next: <pile>"** button that jumps to the next pile with parts left.
- **Performance:**
  - The tile grid of the selected pile is a virtualized list over a flattened array of "row of up to N tiles" rows.
  - Only the selected pile is rendered.
  - It must scroll smoothly with the largest pile of a 1,500-part set (often black, several hundred parts) in Safari on a mid-range iPhone.

**3. Shopping list (tab)**
- **Always up to date.** There's no "I'm finished" step.
- At the top, a switch per set chooses which sets' missing parts are on the list (`onShoppingList`). Sets turn on automatically once every pile has been gone through at least once; the user can change it at any time.
- Parts are **grouped by color family**. The same part in the same color from several sets is merged into one row, whose meta line names the sets.
- The header shows the total: "N parts · M kinds · from K sets".
- **Exports:**
  - a BrickLink wanted list in XML (`<INVENTORY><ITEM>…`)
  - a CSV
  - Share files with the Web Share API (`navigator.share` with files, after checking `navigator.canShare`). Fall back to a download.
- A link to the manufacturer's official replacement-parts service, which uses element IDs. Check the current URL format before building this. Don't use the manufacturer's trademarks in the link text.

**4. Settings / About**
- Sync status: last synced, errors, the sync key (see Part 3)
- Storage used
- Data version
- Rebrickable attribution

### Responsive grid (iPad)

- Calculate the column count from the window width (`useWindowDimensions`). Aim for tiles about 160–180 px wide, since they hold a stepper. That gives 2 columns on a phone and 4–6 on an iPad.
- On an iPad in landscape, the pile rail can become a vertical side column instead of a horizontal row.
- The function that flattens a pile into rows takes the column count as a parameter. Re-run it when the window width changes (rotation, iPad split view).
- Unit-test the flattening function with different column counts.

### Offline (PWA)

- **Service worker (Workbox):**
  - Precache the app shell (the JS bundle, HTML, fonts, icons).
  - `/data/v1/sets/*.json`: cache-first. The local database is the source of truth anyway.
  - `/data/v1/meta.json`: network-first.
  - `/img/*`: cache-first in a dedicated cache. Images are put into this cache **explicitly when a set is added**, not only when they're first viewed.
  - Removing a set deletes the cached images no other set uses.
  - The service worker file itself is served with `Cache-Control: no-cache`, so updates arrive.
- **Persistent storage:** call `navigator.storage.persist()` on the first start and show the result in Settings.
- **Install prompt:** if the app isn't running as an installed app (check `display-mode: standalone`, and `navigator.standalone` on iOS), show a dismissible banner with "Add to Home Screen" instructions for iOS Safari. Explain why in one sentence: in a normal Safari tab, iOS deletes the data after 7 days without use.
- **iOS details:**
  - The installed home-screen app has **its own storage, separate from Safari**. Data entered in a Safari tab doesn't carry over to the installed app. Sync covers this case.
  - Respect the safe-area insets.
  - Set the `apple-touch-icon` and status-bar meta tags.
- **Testing on devices needs HTTPS** (service workers only work in a secure context). Use the staging deployment or a tunnel. A LAN IP is not enough.

### Data updates

On app start, when online, fetch `meta.json`. If a set's `dataVersion` is older, offer to refresh it. **A refresh keeps the user's `found` counts:** match parts on `(partNum, colorId)`, and limit each count to the new `required`.

## Part 3: Progress sync (`/server/sync`, Rust)

**Purpose:** a backup in case iOS clears the web app's storage, and sync between devices (iPhone ↔ iPad). The local database stays the working copy, and the app works fully without the server.

### Identity: an anonymous sync key, no accounts

- On first start, the app generates a **128-bit random key** (`crypto.getRandomValues`), encoded in Crockford base32 and shown in groups. Sync is **on by default** with this key.
- **The key is the only credential.** Anyone who has it can read and change that progress.
- **Settings** shows:
  - the key as text, with a copy button
  - the key as a QR code, so another device can scan it and copy the text
  - a note to keep the key somewhere safe, e.g. in a password manager. Without the key, a backup can't be recovered.
- **"Use an existing sync key"** (restore, or setting up a second device): the user pastes or types the key **inside the installed app**.
  - Don't build the restore around links. On iOS, a link opens in Safari, not in the installed home-screen app, and that app has separate storage.
  - After the key is entered, the server state is pulled and merged.
- **"Generate a new key"** starts a new, empty sync state. Ask for confirmation first.

### API

**The key is sent in the header `Authorization: Bearer <key>`, never in the URL**, so it doesn't end up in access logs or the browser history.

- `GET /api/v1/progress`
  - Returns the stored document.
  - Returns 404 if the key is unknown.
- `PUT /api/v1/progress`
  - The client sends its full document.
  - The server **merges** it with the stored one (see below), stores the result and returns the merged document.
  - The client applies the merged result locally.
  - If the key is unknown, the server creates it, but only with a valid `X-Invite-Code` header and while below the global caps.
- `GET /api/v1/health`: a health check.

Document:

```json
{
  "schemaVersion": 1,
  "sets": {
    "10283-1": {
      "updatedAt": "2026-11-28T07:15:00Z",
      "deletedAt": null,
      "dataVersion": "2026-11-28",
      "onShoppingList": false,
      "currentPile": "reds",
      "found": [["3023", 71, 8], ["3001", 0, 2]]
    }
  }
}
```

- `found` only lists parts with `found > 0`, as `[partNum, colorId, count]`.
- `ui_state` is not synced.

### Merge rules

- **Per set, last write wins by `updatedAt`.** The entry with the newer `updatedAt` replaces the other one completely.
- A live set entry with no progress (nothing found, not on the shopping list, no current pile) never replaces a live entry that has progress, whatever the timestamps, so adding a set again before its counts arrive cannot wipe them; the reverse always replaces it. Everything else is last write wins.
- This is good enough for one person with two devices. Don't build per-part merging or CRDTs.
- **Deletions are tombstones:** `deletedAt` is set and the entry is kept, so a deleted set doesn't come back from another device. Tombstones older than 90 days can be dropped.
- If a synced set isn't on the device yet: download the set JSON and images, then apply the counts.
  - Limit each count to the local `required`.
  - Ignore parts the local set data doesn't know.
- The client's clock is trusted. If a client's time is more than 5 minutes in the future, the server rejects it with a clear error.
- The merge logic is a pure function on the server, and the same rules are copied as a pure function on the client. Test both with the same JSON fixtures.

### When the client syncs

- on app start (pull, then merge)
- about 5 s after the last change (debounced)
- when the app goes to the background (`visibilitychange` → hidden, with `fetch` `keepalive`)
- when the device comes back online
- Offline is normal, not an error: there's no queue, the next sync sends the full current state.
- Settings shows "Last synced: …" and the last error.

### Server implementation

- **Axum + SQLite** (`sqlx` or `rusqlite`), a single binary in a Podman container.
- Table `progress`:
  - `key_hash` (primary key, **SHA-256 of the key; the raw key is never stored**)
  - `doc` (JSON text)
  - `created_at`, `updated_at`, `last_access_at`
- **Security (this is an unauthenticated write endpoint, so treat it as such):**
  - **Strict input validation:**
    - serde with `deny_unknown_fields`
    - request body limit (512 KB)
    - limits on the number of sets per document and parts per set
    - check the set number format
  - **Rate limiting** per IP, on PUTs (creating new keys) and on failed GETs (e.g. `tower_governor`).
  - **Invite code and global caps on new keys only:** a new key needs the family invite code (`SYNC_INVITE_CODE`, compared in constant time over SHA-256 digests; missing or wrong gives 403 `invite_required`, fail closed when unset, never logged or echoed). The total number of keys (`SYNC_MAX_KEYS`) and stored bytes (`SYNC_MAX_TOTAL_BYTES`) are capped (507 `capacity_reached`). Existing keys are never affected.
  - **Logging:**
    - never log the `Authorization` header or the key
    - only log the first 8 characters of `key_hash`
    - check that Traefik's and nginx's access logs don't record the `Authorization` header (in Traefik: `accessLog.fields.headers`, default should be `drop`; check)
  - Only reachable through Traefik, on the internal Podman network. Don't publish a host port.
  - HTTPS through Traefik. Same origin, so no CORS configuration.
- **Clean-up:** delete documents not accessed for 18 months (a daily job inside the service).
- **Backups:** nightly `VACUUM INTO` a dated file, keep 14 days. An off-site copy is optional; document how.
- **Tests:**
  - merge-function tests (shared fixtures with the client)
  - API integration tests: create, merge, unknown key, oversized body, unknown fields, rate limit

## Part 4: Hosting and deployment

One Hetzner server and one domain.

**The server already exists and is managed from a separate repo, `~/Coding/hetzner-deployment`.** It is the single source of truth for what runs on the VPS (Hetzner CX22, Ubuntu 24.04, Podman). Fit into it, following its `docs/ONBOARDING-NEW-APP.md`; don't install a second edge proxy.

**Reverse proxy: Traefik v3** (verified: `hetzner-deployment/compose/edge.yml`). It owns ports 80/443, gets certificates through the `letsencrypt` ACME resolver, and routes containers that join the shared `edge` network and opt in with `traefik.enable=true` labels. Uptime Kuma monitoring and restic backups to Cloudflare R2 also already run there. Other apps use subdomains of `infinite-sidequests.dev`.

Split of responsibilities:

- **Traefik** (edge):
  - TLS through its ACME resolver (Let's Encrypt)
  - routing: `/api/` → the sync container, everything else → the web container
  - security headers and, if needed, COOP/COEP through a `headers` middleware
  - rate limiting can additionally be done with Traefik's `ratelimit` middleware, but the sync service keeps its own limits
- **nginx** (a "web" container behind Traefik):
  - serves the static files
  - acts as the **caching image proxy**. Traefik can't serve files and has no response cache, so nginx stays for both jobs.
- **Sync service** (its own container behind Traefik)

Routes:

| Path | Target |
|---|---|
| `/` | PWA static files. Unknown paths fall back to `index.html`. Hashed bundles get long cache headers; `index.html`, the manifest and the service worker get `no-cache`. |
| `/data/v1/` | Pipeline output. Long cache headers on `sets/*.json`, short on `meta.json`. gzip/brotli. |
| `/img/` | **Caching reverse proxy** to the Rebrickable image CDN (`proxy_cache`, long cache time). This keeps images same-origin, which the service worker and any COEP requirement need. **Check Rebrickable's terms first.** If proxying or hotlinking isn't allowed, the pipeline has to download the needed images once and serve them as static files. |
| `/api/` | The sync service. |

- TLS through Traefik's existing ACME setup.
- If the storage spike decides it, set the COOP/COEP headers in a Traefik middleware, in one place for all routes.
- The staging and production routers are separate Traefik routers with their own host rules.
- **Deploy flow (from `hetzner-deployment`):** this repo never SSHes into the server or rsyncs to it, and holds no deploy credentials. Its CI builds container images, pushes them to GHCR (`:latest` and `:sha-<short>`), and calls the infra repo's reusable workflow `.github/workflows/build-and-deploy.yml` (secret: a scoped `INFRA_DISPATCH_TOKEN`). That dispatches `{service, tag}`, and the infra repo pulls and restarts the service. Rollback is a re-dispatch with an older `sha-` tag.
- **In `hetzner-deployment`:** a `compose/rummage.yml` stack with its own bridge network, the web and sync containers joining `edge` with Traefik labels (catch-all web router at priority 1, a higher-priority `PathPrefix(/api)` router for sync), `secrets/rummage_*.txt.example` templates, DNS, the Makefile `STACK` entry, Uptime Kuma monitors (the public HTTPS check plus `/api/v1/health`), and the sync SQLite backups plugged into the existing restic setup.
- **GitHub Actions (this repo):**
  - **CI** on every push: lint and tests for the app and `/server`, and a build of the web export.
  - **Nightly:** download the dumps, run the pipeline, and publish the output through the image flow. **Decide in milestone 4** where the data lives (for example a data image rebuilt nightly and dispatched, or a volume). If the pipeline fails, the old data stays in place.
  - **Deploy** on push to `main`: build the web image (and the sync image once it exists), push to GHCR, and dispatch the deploy.
- **Staging:** a second subdomain on the same server, used for testing on real devices.
- Write operations notes (deploy, backup restore, rotating logs) to `/docs/operations.md`; link to the infra repo's runbooks rather than repeating them.

## Constraints and conventions

- **Trademark:** don't use "LEGO" in the app name, icon, manifest or branding. Factual references in descriptive text are fine.
- **Design:** use an original visual design. Don't copy the look of existing apps in this space.
- **Data license:** Rebrickable data comes with attribution requirements. Check their current terms, and add attribution in About. Check whether proxying or hotlinking images is allowed (see Part 4).
- **Accessibility:** steppers, progress rings and progress bars need accessible labels (e.g. "Found one more Plate 1×2", "82 percent found"). Every part shows its color name in text. Never use color alone to show status, since this is a color-sorting app and some users will be colorblind.
- **Dark mode first;** light mode supported.
- **Code quality:** ESLint + Prettier for the app, `cargo clippy` + `rustfmt` for `/server`. CI runs lint and tests for everything.
- **Dependencies:** keep them few. Ask before adding big dependencies or anything that rules out the later native builds.

## Later (don't build now)

- **Native builds** from the same codebase:
  - Android: an APK, installed directly.
  - iOS/iPadOS: sideloading with SideStore and a free Apple ID, which needs an unsigned IPA (try EAS `withoutCredentials`).
  - Native uses `expo-sqlite` and the document directory for images, both behind the existing interfaces.
  - **Sync is planned for the PWA only for now.** Whether native gets sync is still open.
- "Bricks": one pool of loose parts shared by all sets.

## Milestones

1. **Pipeline MVP:** the CLI builds `families.json`, `categories.json`, `sets/index.json` and the set files from local CSVs, with golden tests.
2. **App skeleton + storage spike:** Expo Router tabs, web export running, repository interfaces, the spike comparing `expo-sqlite` web and Dexie (results in `/docs/storage-spike.md`, **then ask which to use**), add a set from a local fixture JSON.
3. **Sorting screen:** pile rail, pile view with "Hide found", tiles with steppers, "Next pile" footer, responsive grid.
4. **Staging deployment:** onboard Rummage into `hetzner-deployment` (Traefik). Then the web container (nginx) with all routes behind it, HTTPS, nightly pipeline, and the image-based deploy workflow. Needed for testing on real devices.
5. **PWA and offline:** manifest, service worker, image prefetch when a set is added, `persist()`, install banner. Tested on a real iPhone and iPad as installed apps in airplane mode, including after a reboot.
6. **Sync:** the Rust service with tests, the client sync with key handling, the Settings screen. Tested: restore on a freshly installed app with the key, and iPhone ↔ iPad.
7. **Shopping list:** per-set switches, grouping by color family, merging across sets, BrickLink XML and CSV export via Web Share.
8. **Data refresh** that keeps found counts.

## Open questions

Ask before deciding these:

- Which storage option, after the spike in milestone 2?
- Should native builds get sync too, once they exist?
- Which domain? (The name Rummage is decided for now. The domain isn't yet; `rummage.infinite-sidequests.dev` would match the other apps.)
- Where does the nightly pipeline output live in the image-based deploy flow?
- ~~Is the existing reverse proxy on the server Traefik?~~ Yes, Traefik v3 (see Part 4).
