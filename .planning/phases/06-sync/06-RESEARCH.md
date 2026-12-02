# Phase 6: Sync - Research

**Researched:** 2026-12-02
**Domain:** Rust (Axum + SQLite) anonymous-key sync service, last-write-wins merge shared by server and client, PWA sync triggers on iOS Safari, Dexie data layer extensions, image-based deploy and backup of a stateful service
**Confidence:** HIGH on the server stack, the merge design and the in-repo integration points (each one read in the code or compiled in a scratch spike this session); MEDIUM on iOS Safari background behaviour (MDN plus the spec, no device run); the device checks stay SYNC-12.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions, Claude's Discretion, Folded Todos and Operational Gates (verbatim from CONTEXT.md `## Implementation Decisions`)

### Showing the key and QR code (SYNC-01, SYNC-02)
- **D-01:** The QR code is drawn with **`qrcode-generator`** (MIT, about 20 KB minified, no dependencies). It only
  produces the module matrix, and we render that with the existing `react-native-svg` (already in `package.json`),
  so it stays native-compatible. This is the user-approved dependency for the "ask before large dependencies" rule.
  There is no in-app scanner: the other device's camera reads the QR and copies the text.
- **D-02:** The QR code sits behind a **"Show QR code" button** in Settings. It is not visible by default, because the
  key is the only credential and a QR on screen can be photographed from across a room.
- **D-03:** The **key text is always visible** in Settings, in Crockford base32 groups, with a **Copy** button and
  the "keep it somewhere safe" note. It is not masked.

### Entering an existing key (SYNC-03)
- **D-04:** "Use an existing sync key" lives in **Settings**, and is also **offered on the empty Sets screen** when
  the device has no sets yet ("Using Rummage on another device? Enter your sync key"). The offer disappears once any
  set exists. Entering a key always happens inside the app, never through a link.
- **D-05:** Entering a different key on a device that already has progress **merges** (as the spec says): the server
  state is pulled and merged with local sets by `updatedAt`, and the result is pushed under the new key. Nothing
  local is dropped, so the new key's other devices will see this device's sets.
- **D-06:** Typing is **Crockford-lenient**: ignore case, spaces and dashes, and read `O` as `0` and `I`/`L` as `1`.
  After cleaning, the key must be exactly 26 characters (128 bits), or an inline error is shown. No check character.
  — **Reversibility:** one-way — the key format (26 Crockford chars, no check symbol) is stored on every device and,
  hashed, on the server; changing it later breaks existing keys.
- **D-07:** If the entered key is **unknown to the server (404)**, show "No saved progress for this key. Check it and
  try again." and **keep the current key**. A typo must never silently start a new, empty sync state.

### New key and switching (SYNC-04)
- **D-08:** "Generate a new key" (after confirming) **keeps the sets on this device** and pushes them as the first
  document under the new key. Only the server side starts empty.
- **D-09:** The confirm dialog **shows the current key one last time with a Copy button** ("You'll need this key to
  get back to the old progress").
- **D-10:** The old key's server document is **left for the 18-month cleanup**. There is no `DELETE` endpoint, and
  entering the old key again later still works.
- **D-11:** Settings has a **Sync on/off switch**, on by default. Off means no network calls for sync; the key and
  local data are kept, and turning it back on syncs straight away.

### Restore and sync feedback (SYNC-07, SYNC-08, SETT-01)
- **D-12:** Restored sets that are not yet on the device **appear in the Sets list right away with the existing
  Phase 5 download cards** (progress, Retry), downloading a few at a time. Each set's counts are applied when its
  data has arrived (clamped to the local `required`, unknown parts ignored). No dedicated restore screen.
- **D-13:** Sync status (last synced, last error) lives in **Settings**. Only **errors the user must act on** (device
  clock more than 5 minutes ahead, key rejected by the server) also show as a quiet line on the Sets list. Being
  offline is never shown as an error. Status is never shown by colour alone.
- **D-14:** When a sync brings newer counts for the **set that is open on screen**, the screen **updates live**.
  The per-part write queue must be drained (or the merge must account for pending writes) before a merge applies,
  so a merge never overwrites a tap this device made that hasn't been written yet. Local taps bump `updatedAt`, so
  they are always newer than what they replace.
- **D-15:** When a merge **changes a set's counts with the other device's version**, Recent changes gets **one
  summary entry, "Synced from another device"**. This entry cannot be undone. History itself stays local and is
  never part of the sync document.

### Folded todos (UI)
- **D-16 (undo rework):** Undoing a step applies the opposite delta to the count (delta-based and clamped, D-07 of
  Phase 3, so it stays sync-safe) and **deletes the original history entry in the same transaction**. No new
  'undo' entries are written. Existing stored 'undo' entries are hidden.
- **D-17 (undo rework):** Recent changes gets **"Show older"** paging (10 more per tap), so every recorded step can be
  reached and undone.
- **D-18 (pile sort):** Four orders: **Most left first, Fewest left first, Catalog order (today's), A to Z**.
  Remembered **per set as local view state** (like "Hide found"; `ui_state`, not synced). "Next pile" follows the
  chosen order. Comparisons stay plain (no `localeCompare`) so every device orders alike.
- **D-19 (part detail modal):** Tapping the **tile body** (not the stepper) opens a modal with a large picture, name,
  part number, colour name in text, category, found/required, and **the stepper**, using the same instant write
  path. Stepper taps on the tile never open the modal. The modal has an accessible label and focus handling.

### Claude's Discretion
- Server internals within the spec: `sqlx` vs `rusqlite`, crate layout (`server/sync` as a new workspace member),
  rate-limit numbers, the limits on sets per document and parts per set, and the exact 5-minute-skew error body.
- The sync key's group layout for display (for example groups of 4 or 5 characters).
- How many restored sets download at once (reuse `offlineDownloads` and its concurrency).
- How a synced set whose `dataVersion` differs from the data the device can fetch is handled. The default: fetch
  the current set data, then apply counts clamped to it. Phase 8 owns real data refresh.
- The backup route: a native procedure in the infra repo's `docs/BACKUPS.md`, or a mount in `compose/backup.yml`,
  following `ONBOARDING-NEW-APP.md` step 11.
- Plan split: the three folded UI todos are independent of sync and can be their own plans or wave.

### Folded Todos
- **Recent changes: undo should remove the step, not add a history entry**
  (`.planning/todos/pending/2026-11-30-recent-changes-undo-limited-and-missing-from-history.md`). Undo currently
  writes its own 'undo' entry that can itself be undone, and only the last 10 steps are shown. Folded because sync
  must carry delta-based, clamped counts consistently; resolved by D-15 to D-17.
- **Pile sort options (by parts left)** (`.planning/todos/pending/2026-11-30-pile-sort-options-by-parts-left.md`).
  The rail orders piles by catalog order only. User chose to fold it in; resolved by D-18.
- **Part detail modal on card tap** (`.planning/todos/pending/2026-11-30-part-detail-modal-on-card-tap.md`). Tiles
  are too small to identify a part. User chose to fold it in; resolved by D-19.

### Operational gates (carried forward, not re-asked)
- Any change to the shared Traefik `edge` stack (for example `accessLog.fields.headers`) needs the user's OK first.
- The sync container deploys through the same image-based flow as Phase 4 (GHCR images, the infra repo's
  `build-and-deploy.yml`); this repo holds no SSH credentials.
- One manual backup must be run and confirmed in R2; backup restore is added to `docs/operations.md`.

### Deferred Ideas (OUT OF SCOPE)
None. The discussion stayed within the phase scope (the three folded todos were the user's explicit choice).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| SYNC-01 | 128-bit key on first start, Crockford base32 groups, sync on by default | Key module (Pattern 8), atomic `ensureSyncKey` (Pitfall 9), `syncEnabled` default true (Pattern 9) |
| SYNC-02 | Settings shows key text + Copy + QR + keep-safe note | `qrcode-generator` matrix drawn with `react-native-svg` (Pattern 8), clipboard seam (Code Examples) |
| SYNC-03 | Enter an existing key inside the app; pull and merge | GET-then-merge flow, 404 keeps current key (Pattern 5), clean/validate rules |
| SYNC-04 | Generate a new key after confirming | Local key swap + full push as first document (Pattern 5) |
| SYNC-05 | `GET`/`PUT /api/v1/progress`, `GET /api/v1/health`, key only in `Authorization: Bearer` | Server stack and handler design (Patterns 3, 4), error-code table |
| SYNC-06 | LWW per set, tombstones (90 d), clock >5 min rejected, pure merge on both sides, shared fixtures | Pure merge + tie-break + fixtures (Pattern 2) |
| SYNC-07 | Sets not on device downloaded with images, counts clamped, unknown parts ignored | Restore flow reusing `fetchSetFile` + `addSet` + `enqueueSet` (Pattern 6) |
| SYNC-08 | Sync on start, ~5 s after last change, on background (keepalive), on online; offline not an error; Settings shows last synced / last error | Scheduler, triggers seam, keepalive limits (Pattern 5, Pitfalls 4-6) |
| SYNC-09 | Strict validation, 512 KB body limit, set/part limits, set-number format, per-IP rate limits | Validation + limiters inside the handler (Pattern 3, Pitfall 2) |
| SYNC-10 | Key/Authorization never logged, only 8 chars of hash, SHA-256 only, internal network only | Own access-log middleware, canary tests, compose without `ports:` (Pattern 3, 10) |
| SYNC-11 | 18-month daily cleanup, nightly `VACUUM INTO` keep 14, picked up by restic | Jobs with injected clock; restic mount of the backups dir (Pattern 4, 10) |
| SYNC-12 | Integration tests (create, merge, unknown key, oversized body, unknown fields, rate limit); device verification | Validation Architecture; device runbook extends `docs/operations.md` |
| SETT-01 | Settings shows sync status, storage used, data version, Rebrickable attribution | Sync card (UI-SPEC); **gap: "storage used" and "data version" rows are in no approved spec** (Open Question 1) |
</phase_requirements>

## Summary

Phase 6 creates one new Rust workspace member (`server/sync`, Axum + rusqlite) and one new client module (`app/src/sync/`), and extends four existing seams: the Dexie/Memory repositories (new sync read/apply methods, a `syncEnabled` flag, an atomic key creation, an undo that deletes the original history entry, a pile-sort field), the Sets/Settings/Sorting screens, the image-based deploy chain (a third image, `rummage-sync`, with staging and production services), and the infra repo (compose service, backup mount, Kuma monitors). The client already has everything restore needs: `fetchSetFile`, `addSet` (which re-adds over a tombstone), the paced `offlineDownloads` queue (one set at a time, `DOWNLOAD_CONCURRENCY = 6` images), the write-queue `drainAll()`, and tombstones that keep `dataVersion`, `addedAt` and `partsRequired`.

The merge is the heart of "no lost taps". Two rules make it safe and are the main planning constraints: (1) the client must apply a server reply **per set, inside a storage transaction, by re-comparing against the current local row** (never overwrite from a snapshot taken before the network call), and (2) both implementations must share one total order for ties and one fixed timestamp format (`YYYY-MM-DDTHH:MM:SS.mmmZ`, exactly what `Date.toISOString()` writes), because lexicographic string comparison is the merge. The same JSON fixtures are executed by `cargo test` and by Jest. Rate limiting must be done inside the handler with `governor` (not `tower_governor`), because the spec limits *failed GETs* and *new-key PUTs*, which are only known after the lookup.

Three findings change the plan's shape. The server crates need Rust 1.89 (rusqlite 0.43) while the existing CI `msrv` job runs `cargo +1.85 check --workspace`, which fails the moment `sync` joins the workspace (reproduced); the job must be scoped to `-p rummage-pipeline`. A resumed installed PWA does not "start", so without a `visibilitychange` to visible pull, the iPad would not see the iPhone's counts until a cold start. And SETT-01's "storage used" and "data version" appear in no approved spec (the UI-SPEC covers the sync card only).

**Primary recommendation:** Build the pure merge + shared fixtures first (Rust and TS together), then the server crate with the six spec'd integration tests, then the client engine and repository methods, then screens, then the deploy chain; use `rusqlite` (bundled) behind a single mutexed connection, `governor` keyed limiters in the handler, a hand-written access-log layer that never touches headers, and `fetch(..., { keepalive })` (never `sendBeacon`) for the background push.

## Project Constraints (from CLAUDE.md)

- PWA first via Expo web export; platform code behind `*.web.ts` / `*.native.ts` interfaces (applies to clipboard, sync triggers, QR rendering is platform-neutral via `react-native-svg`).
- No App Store; no paid Apple account (sync must work in the installed PWA; restore by typing the key in-app).
- Performance: under 16 ms per tap write, under 300 ms to load a 1,500-part set, smooth scrolling of the largest pile. **Sync must not add work to the tap path** (decorate repositories with a change notifier; never await sync in a tap).
- Offline: every added set works fully offline, images included (restored sets reuse the Phase 5 prefetch).
- Accessibility: never colour alone; accessible labels; status words (UI-SPEC already specifies).
- Dark mode first, light supported; no "LEGO" anywhere (the QR caption and errors must not use it).
- Rebrickable attribution in About/Settings (already in Settings).
- Security: unauthenticated sync endpoint: strict validation, body/size limits, rate limiting, key only in `Authorization`, never logged, only the hash stored.
- Dependencies: few; ask before large ones or anything that blocks native builds (see Package Legitimacy Audit and Open Questions).
- ESLint + Prettier (app), clippy + rustfmt (server); CI runs lint and tests for everything. Hex literals only in `app/src/theme/` (ESLint-enforced, per UI-SPEC).
- GSD workflow enforcement: edits go through GSD commands.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Key generation, cleaning, display, QR drawing | Browser / Client | — | The raw key must never leave the device except in the `Authorization` header; generated with `crypto.getRandomValues` |
| Building the document, applying the merged reply, clamping to `required` | Browser / Client | Database (Dexie) | Counts and set data live locally; only the client knows `required` and the local part rows |
| Sync triggers (start, resume, debounce, background, online) | Browser / Client | — | Page lifecycle events exist only in the page |
| Restore of sets not on the device (set JSON + images) | Browser / Client | CDN / Static (`/data/v1`, `/img/`) | Set data is static files; the client downloads and stores them (Phase 5 prefetch) |
| Authentication by key hash, validation, merge, clock check, rate limits | API / Backend (Rust sync) | — | The only place that can enforce limits against hostile clients; merge is repeated here so a stale client cannot overwrite a newer entry |
| Persistence of documents, daily cleanup, nightly `VACUUM INTO` | Database / Storage (SQLite on a named volume) | API / Backend (jobs inside the service) | Single binary owns its file and its schedule (spec) |
| TLS, routing `/api/` to sync, log redaction of `Authorization` | Edge (Traefik, infra repo) | Frontend Server (nginx) | Traefik drops request headers from its access log by default; nginx's log format records no request header |
| Off-site backup of the dated snapshots | Infra (restic to R2, infra repo) | — | Existing mechanism; sync only has to leave consistent files in a mounted volume |
| `/api/` never served by the app shell | Frontend Server (nginx) + Service worker | — | Defence in depth: JSON 404 in nginx, `/api/` in the SW navigation denylist |

## Standard Stack

### Core (server, new crate `server/sync`)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| axum | 0.8.9 (crates.io updated 2026-04-14, rust-version 1.80) | HTTP router, extractors, `DefaultBodyLimit` | Named by the spec; `Router` is testable in-process with `tower::ServiceExt::oneshot` (compiled and run in the spike) |
| tokio | 1.54.1 (rust-version 1.85) | Runtime, signals, timers for the daily jobs | Axum's runtime |
| rusqlite | 0.43.0 (rust-version **1.89**), feature `bundled` | SQLite access, `VACUUM INTO` | Synchronous API fits one tiny single-writer DB; no async pool, no migrations framework; spike ran `conn.execute("VACUUM INTO ?1", [path])` with a bound path successfully |
| serde / serde_json | 1.0.229 (already in `server/Cargo.lock`) / 1.0.154 | `deny_unknown_fields` request types | Spec; spike proved unknown fields and wrong tuple length give a deserialize error |
| sha2 | 0.11.x (latest 0.11.3, rust-version 1.88; the spike lock resolved 0.11.0) | SHA-256 of the key | Spec (SHA-256); never hand-roll |
| governor | 0.10.4 | Keyed in-memory rate limiters (`RateLimiter::keyed`) | The engine under `tower_governor`; usable directly so the handler can consume a token only for a new-key PUT or a failed GET |
| time | 0.3.x (latest 0.3.55; spike lock 0.3.45), features `parsing`, `formatting` | RFC 3339 parse for the 5-minute skew check, dates for backup names and the 18-month/90-day cutoffs | `OffsetDateTime::parse(.., &Rfc3339)` ran in the spike; avoids a hand-rolled date parser |
| tracing / tracing-subscriber | 0.1.44 / 0.3.23 (features `fmt`, `env-filter`) | Structured logs we control completely | A custom access-log line (method, fixed route, status, ms, first 8 hash chars) |

### Supporting (server dev-dependencies)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| tower | 0.5.3 (`util`) | `ServiceExt::oneshot` against the `Router` | All API integration tests (no socket needed) |
| http-body-util | 0.1.5 | Collect response bodies in tests | Same |
| tempfile | 3.27.0 (already a pipeline dev-dependency) | Temp SQLite files, backup directories | Jobs and API tests |

### Core (app)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| qrcode-generator | 2.0.4 (MIT, published 2025-08-07, no dependencies, ships `qrcode.d.ts`, `main` CJS + `module` ESM) | QR module matrix only | **User-approved in CONTEXT D-01.** API: `qrcode(typeNumber, level)`, `addData`, `make`, `getModuleCount`, `isDark(r, c)` [VERIFIED: package files read from the npm tarball] |
| react-native-svg | 15.16.0 (already installed; npm latest is 15.16.2, keep the pin) | Draw the matrix as one `Path` | Already a dependency; native-compatible |
| dexie | ^4.4.7 (already installed) | Local storage; new fields need no schema bump (see Pattern 9) | Existing engine |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| rusqlite (bundled) | sqlx 0.9.1 | Async pool, compile-time macros and a migrations system the service does not need; heavier build. Choose only if the user wants async queries |
| governor in the handler | tower_governor 0.8.0 | It takes a token on every request before the handler runs, so it cannot count only failed GETs or only key-creating PUTs; its smart IP extractor also trusts forwarded headers in a fixed way. Rejected |
| axum `DefaultBodyLimit` | tower-http `RequestBodyLimitLayer` (tower-http 0.7.1) | Extra crate for the same 413; `DefaultBodyLimit::max(524288)` plus the `Bytes` extractor returned 413 for a 600 KB body in the spike |
| `fetch` + `keepalive` | `navigator.sendBeacon` | sendBeacon is POST-only with no header control, so it cannot carry `Authorization` and cannot be a PUT [CITED: developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon] |
| 16 random bytes → 26 symbols with 2 leading zero bits | 26 random 5-bit symbols (130 bits) | Simpler and slightly stronger, but "128-bit" in the spec and D-06 then reads as 130; both validate with the same regex. Recommend the strict 128-bit form (UI-SPEC example `7K3M-…` starts with `7`, consistent with it) |

**Installation:**
```bash
npm --prefix app install qrcode-generator@2.0.4
# server: add the member and its Cargo.toml, then
cargo build --manifest-path server/Cargo.toml -p rummage-sync --locked   # after the first update of Cargo.lock
```

**Version verification:** crate versions and rust-versions from the crates.io API on 2026-12-02 (axum 0.8.9, tokio 1.54.1, rusqlite 0.43.0, governor 0.10.4, sha2 0.11.3, time 0.3.55, tracing 0.1.44, tracing-subscriber 0.3.23, tower 0.5.3, http-body-util 0.1.5); `qrcode-generator` 2.0.4 from `npm view` (modified 2025-08-07, 9.69 M downloads last week). A scratch copy of the server workspace with a `sync` member (axum, tokio, rusqlite bundled, serde, sha2, governor, tracing, tracing-subscriber, time) compiled and its spike tests passed on rustc 1.100.1.

## Package Legitimacy Audit

Ran `gsd-tools query package-legitimacy check` for the npm package and every crate on 2026-12-02. Package names for the Rust crates came from the spec (axum, rusqlite, SHA-256) or from this researcher's prior knowledge (governor, sha2, time, tracing); the registry gate returned `OK` for all, with repository links and download counts below, and all compiled in the spike. Treat the names that were not in the spec as `[ASSUMED]` provenance per the package-name rule; the planner should add one `checkpoint:human-verify` that the user approves the Rust dependency list before the first `Cargo.lock` change.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| qrcode-generator | npm | first published years ago; 2.0.4 on 2025-08-07 | 9.69 M/wk | github.com/kazuhikoarase/qrcode-generator | OK | Approved (CONTEXT D-01) |
| axum | crates.io | since 2021-07 | 14.3 M/wk | github.com/tokio-rs/axum | OK | Approved (spec) |
| rusqlite | crates.io | since 2014 | 5.6 M/wk | github.com/rusqlite/rusqlite | OK | Approved (spec allows `sqlx` or `rusqlite`) |
| tokio | crates.io | — | 26.4 M/wk | github.com/tokio-rs/tokio | OK | Approved |
| serde, serde_json | crates.io | — | 37 M/wk | github.com/serde-rs | OK | Approved (already in the repo lock) |
| sha2 | crates.io | since 2016 | 34.1 M/wk | github.com/RustCrypto/hashes | OK | Approved, name `[ASSUMED]` provenance |
| governor | crates.io | since 2019 | 1.95 M/wk | github.com/boinkor-net/governor | OK | Approved, name `[ASSUMED]` provenance (also a verified dependency of tower_governor 0.8.0) |
| time | crates.io | — | 21.2 M/wk | github.com/time-rs/time | OK | Approved, name `[ASSUMED]` provenance |
| tracing, tracing-subscriber | crates.io | — | 23.9 M / 16.7 M per wk | github.com/tokio-rs/tracing | OK | Approved, names `[ASSUMED]` provenance |
| tower, http-body-util, tempfile | crates.io | — | 21 M / 19 M / 21.9 M per wk | tower-rs, hyperium, Stebalien | OK | Approved (dev only) |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none. `qrcode-generator` has no `postinstall` script (`signals.postinstall: null`).

Dependency rule check (CLAUDE.md "ask before large ones or anything that blocks native builds"): none of the Rust crates affect native app builds. `rusqlite` with `bundled` compiles SQLite C source in the server image build (needs a C compiler in the build stage, which `rust:*-bookworm` has). The only app dependency is the user-approved `qrcode-generator`. No `expo-clipboard` (web uses `navigator.clipboard`; native stub until native builds, per UI-SPEC Registry Safety).

## Architecture Patterns

### System Architecture Diagram

```
 iPhone / iPad installed PWA (Dexie "rummage")                       VPS (Traefik v3, rootful Podman)
 ┌───────────────────────────────────────────────┐                  ┌───────────────────────────────────────────┐
 │ taps → store (optimistic) → writeQueue → Dexie│                  │ Traefik  websecure                        │
 │                      │ (decorated repos)       │                  │   Host(...) && PathPrefix(/api/) prio 100 │──► rummage-sync-<env>:8080
 │            changeNotifier ──┐                  │                  │   Host(...)                  prio 1       │──► rummage-web-<env> (nginx)
 │ triggers: start, visible,   ▼                  │   HTTPS          └───────────────────────────────────────────┘
 │ online, 5 s debounce,   SyncEngine (single-    │   PUT/GET /api/v1/progress             │
 │ hidden(keepalive) ───►  flight) ───────────────┼──Authorization: Bearer <26 chars>──────┘
 │   1 drainAll()  2 build doc from Dexie (incl.  │                                                  │
 │     tombstones, found>0 lists, clamp future ts)│        ┌─────────────────── sync service ───────────────────────────┐
 │   3 PUT doc ◄──── merged doc ──────────────────┼────────┤ auth: header → 26-char check → SHA-256 → key_hash          │
 │   4 per set, IN ONE Dexie TX: re-read local,   │        │ limits: general per-IP; new-key PUT; failed GET (governor) │
 │     mergeSet(local, remote) → apply/keep       │        │ body ≤ 512 KB (413) → serde deny_unknown_fields (422)      │
 │   5 sets not on device → restoreStore → fetch  │        │ validate: set num, part num, limits, ts format, skew ≤ 5m  │
 │     /data/v1/sets/X.json → addSet → counts →   │        │ BEGIN IMMEDIATE: read doc, merge(stored, incoming, now),   │
 │     offlineDownloads.enqueueSet (images)       │        │   prune tombstones > 90 d, write, COMMIT                   │
 │   6 open set: store.applyRemote (idle keys)    │        │ jobs: daily cleanup (18 mo), nightly VACUUM INTO (keep 14) │
 │ syncStore (status) → Settings / Sets notice    │        └──────────────┬──────────────────────────────┬─────────────┘
 └───────────────────────────────────────────────┘                       │ /data/progress.sqlite (WAL)   │ /data/backups/progress-YYYY-MM-DD.sqlite
                                                                          └── named volume rummage_sync_<env> ──► restic (02:00 cron) → R2
```

### Recommended Project Structure

```
server/
├── Cargo.toml                 # members = ["pipeline", "sync"]
└── sync/
    ├── Cargo.toml             # rust-version = "1.89"
    ├── src/
    │   ├── main.rs            # config from env, tracing init, spawn jobs, axum::serve, graceful shutdown
    │   ├── lib.rs             # pub fn router(AppState) -> Router; re-exports for tests
    │   ├── config.rs          # Config { db_path, backup_dir, bind, limits... } with Default for tests
    │   ├── doc.rs             # Document / SetEntry types, validate(&Document, &Limits, now)
    │   ├── merge.rs           # pure: merge_set, merge_documents(stored, incoming, now) -> Document
    │   ├── keyauth.rs         # bearer parse, 26-char Crockford check, sha256 hex
    │   ├── store.rs           # rusqlite: open (WAL, user_version), get/put/touch, cleanup, backup
    │   ├── api.rs             # handlers, error → (status, {"error": code}) mapping, headers
    │   ├── limits.rs          # three keyed governor limiters + client_ip (rightmost X-Forwarded-For)
    │   └── jobs.rs            # run_cleanup(now), run_backup(today, keep) (+ the scheduling loop)
    └── tests/
        ├── fixtures/merge/*.json     # SHARED with Jest (see Pattern 2)
        ├── merge_fixtures.rs
        ├── api.rs                    # the six spec'd integration tests + extras
        └── jobs.rs
app/src/sync/
├── key.ts            # generateKey, cleanKey, KEY_RE, formatKey (groups of 4, last of 2), speakKey
├── document.ts       # wire types, buildDocument(), guards for the server reply
├── merge.ts          # pure mergeSet / mergeDocuments (same rules and fixtures as Rust)
├── api.ts            # fetch client: pull/push, error classification (no React)
├── syncEngine.ts     # single-flight orchestration, apply, restore kick-off
├── scheduler.ts      # debounce + max-wait, injectable timers (pure, unit-tested)
├── syncStore.ts      # useSyncExternalStore state: status kind, lastSyncedAt, error code, revision
├── restoreStore.ts   # per-setNum 'restoring' | 'waiting' | 'failed' for the Sets list (like offlineStore)
├── triggers.d.ts / triggers.web.ts / triggers.native.ts   # visibilitychange, online; native = no-op
├── clipboard.d.ts / clipboard.web.ts / clipboard.native.ts
├── qr.ts             # matrix(key) -> boolean[][] wrapping qrcode-generator
└── __tests__/
app/src/app/sync-key.tsx, components/{SyncCard,SyncStatusLine,SyncKeyBox,QrCode,SyncNotice,KeyOffer,PartDetailModal}.tsx   # per UI-SPEC
deploy/sync/Dockerfile ; deploy/smoke.sh + check.sh extended ; .github/workflows/{ci,deploy,promote}.yml extended
```

### Pattern 1: Wire format and canonical rules (decide once, test on both sides)

**What:** The document is the spec's JSON (`schemaVersion`, `sets` map; per set `updatedAt`, `deletedAt`, `dataVersion`, `onShoppingList`, `currentPile`, `found` as `[partNum, colorId, count]`). Add these hard rules so lexicographic comparison *is* the merge:
- Timestamps are exactly `YYYY-MM-DDTHH:MM:SS.mmmZ` (24 chars). The spec example shows seconds only (`"2026-11-28T07:15:00Z"`), but `"…:00Z"` sorts *after* `"…:00.123Z"` (`Z` is 0x5A, `.` is 0x2E), so a mixed format silently breaks last-write-wins. The server rejects any other shape with 422 `invalid_document`. `Date.prototype.toISOString()` already writes this shape for years 0000-9999 [CITED: ECMA-262 Date.prototype.toISOString].
- `partNum` is ASCII only: `^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$`. Checked against the real pipeline output (`out/v1`, 62,046 distinct part numbers: the only non-alphanumeric characters present are 31 `.` and 1 `-`, maximum length 20, none starts with `.` or `-`). ASCII keeps Rust's byte order and JavaScript's UTF-16 code-unit order identical for the tie-break.
- `setNum`: reuse the app's rule `export const SET_NUM_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/;` (app/src/catalog/setNum.ts:4, shared with the pipeline).
- `found` is sorted by `(partNum, colorId)` in plain code-unit order, contains only `count > 0`, and no duplicates (server rejects duplicates).
- Limits (Claude's discretion; derived from real data): sets per document ≤ 500 (tombstones count), `found` entries per set ≤ 2,500 (largest real set `BIGBOX-1` has 1,760 part rows, max quantity 3,064, max colorId 9,999 in that set), `count ≤ 100_000`, `colorId ≤ 1_000_000`, `dataVersion` matches `^\d{4}-\d{2}-\d{2}$`, `currentPile` ≤ 32 chars of `[a-z0-9-]` or null (real family ids: reds, oranges, yellows-tans, greens, blues, purples-pinks, browns, whites, light-grays, dark-grays, blacks, transparent, metallic-special, no-color), `schemaVersion == 1` else 422 `unsupported_schema`.
- A fully-found 1,500-part set is about 17-27 KB of `found` JSON (measured: 71799-1 21.6 KB, BIGBOX-1 27.5 KB, 75419-1 17.3 KB), so the 512 KB body limit holds roughly 20-25 giant sets; a typical family document is far below it (see Open Question 2).

**Confidence:** HIGH [VERIFIED: out/v1 data measured with jq this session].

### Pattern 2: One pure merge, shared fixtures, a total order

**What:** `merge_set(stored, incoming) -> winner` and `merge_documents(stored, incoming, now) -> Document` on the server; `mergeSet` / `mergeDocuments` in TypeScript. Rules:
1. Newer `updatedAt` (string compare) replaces the other entry completely (spec).
2. **Tie-break (not in the spec; required for convergence):** on equal `updatedAt` a tombstone beats a live entry; then compare `found` element-wise as `(partNum, colorId, count)` (a shorter prefix is smaller), the larger wins; then `onShoppingList` (true wins); then `currentPile` (null smallest, then string order). `dataVersion` is deliberately **not** compared (it is a local property of the downloaded data, see Pattern 6). Without a total order, two devices writing in the same millisecond would each keep their own entry forever.
3. Union of set keys: an entry present on one side only is kept.
4. Tombstones with `deletedAt` older than 90 days (relative to the injected `now`) are dropped from the result.
5. Server only: before merging, reject the incoming document when any `updatedAt` or `deletedAt` is later than `now + 300 s` (422 `clock_ahead`). The client is trusted otherwise.
6. The functions take `now` as a parameter and do no I/O, so fixtures are deterministic.

**Shared fixtures:** `server/sync/tests/fixtures/merge/*.json`, one case per file: `{ "name", "now", "stored": Document, "incoming": Document, "expected": Document }` or `{ …, "error": "clock_ahead" }`. Rust reads them with `std::fs` in `tests/merge_fixtures.rs`; Jest reads the same files with `fs.readFileSync(path.join(__dirname, '../../../../server/sync/tests/fixtures/merge/…'))` in `app/src/sync/__tests__/merge.test.ts` (Jest runs with `rootDir` = `app`, plain `fs` reads outside it fine; the e2e suite already serves `server/pipeline/tests/fixtures/expected` the same way). Required cases: newer wins both ways, equal-timestamp tie variants, tombstone newer than live, live newer than tombstone (re-added), set only on one side, tombstone older than 90 days dropped (and one exactly at the boundary), clock exactly +300 s accepted and +301 s rejected, empty documents, `found` order independence.

**Confidence:** HIGH on the design; the code in Code Examples compiled in the spike only in part (types, `deny_unknown_fields`, tuples).

### Pattern 3: Server request handling

**What:** One `AppState { db: Arc<Mutex<Connection>>, limits: Arc<Limiters>, cfg: Arc<Config> }`.
- **Routes:** `GET /api/v1/health` → `{"status":"ok"}` (no DB, no auth, general limiter only); `GET /api/v1/progress`; `PUT /api/v1/progress`. Every response carries `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- **Auth:** read `Authorization`, require the exact form `Bearer ` + 26 chars matching `^[0-9A-HJKMNP-TV-Z]{26}$` (strict: the server does not lenient-clean, the client already did), else 401 `{"error":"bad_key"}`. Hash with SHA-256 → lowercase hex (64 chars). The raw key lives only in that local variable; it is never put in a log field, an error, or a struct that derives `Debug`.
- **Body:** `DefaultBodyLimit::max(512 * 1024)` on the router and take `Bytes`, then `serde_json::from_slice::<Document>`: syntax and shape errors → 422 `invalid_document` (one status for all body problems keeps the client mapping simple), oversized → 413 (axum's rejection, proven in the spike), then semantic `validate()` (limits, formats). Do not use `Json<T>`: it returns axum's plain-text rejections and demands `Content-Type`.
- **PUT:** (a) rate-check the general limiter; (b) in `spawn_blocking`, lock the connection, `BEGIN IMMEDIATE`, read the stored row by `key_hash`; (c) if the row is absent, this PUT creates a key: consume the **new-key** limiter for the client IP (429 + `Retry-After` when empty, before any insert); (d) `merge_documents(stored_or_empty, incoming, now)`; (e) upsert `doc`, `updated_at`, `last_access_at`; `COMMIT`; (f) return the merged document. The read-merge-write in one `IMMEDIATE` transaction under the mutex is what stops two devices' concurrent PUTs from losing an update.
- **GET:** general limiter; look the row up; absent → consume the **failed-GET** limiter (429 if empty, else 404 `{"error":"unknown_key"}`); present → `UPDATE last_access_at` (cheap, by primary key) and return the stored document. A successful GET never consumes the failed-GET budget, so legitimate syncs are unaffected.
- **Client IP:** the **rightmost** entry of `X-Forwarded-For` (the address the last proxy, Traefik, appended), falling back to the socket peer. Rightmost is correct whether Traefik overwrites or appends the header from an untrusted client, so a spoofed leftmost value cannot buy a fresh bucket. (nginx in this repo already makes the same assumption, with its `set_real_ip_from` ranges.) The key extractor is a plain function, so tests set the header directly.
- **Limiter numbers (discretion, sized for a family):** general per IP 5 req/s burst 30; new-key PUT burst 5, refilling 1 per 12 min; failed GET burst 10, refilling 1 per minute. Housekeeping: every few minutes call `retain_recent()` and `shrink_to_fit()` on the keyed limiters so the map cannot grow without bound.
- **Logging:** install `tracing_subscriber::fmt` and write one line per request from your own `from_fn` middleware: method, the **fixed route string** (never the raw URI), status, latency in ms, and the first 8 characters of `key_hash` when authentication got that far. Do not add `tower_http::trace::TraceLayer`, do not log `HeaderMap`/`Request` with `{:?}`, never log the body. Set `RUST_LOG` default `info`.
- **Error → client mapping** (the UI-SPEC stores short codes in `sync_state.lastError`):

| Server answer | Body `error` | Client code | Shown as |
|---|---|---|---|
| network failure / timeout (fetch rejects) | — | none (offline) | never an error |
| 401 | `bad_key` | `key-rejected` | Settings + Sets notice |
| 404 on GET | `unknown_key` | (entry screen only) | "No saved progress for this key…" |
| 422 | `clock_ahead` (body also has `serverTime`) | `clock-ahead` | Settings + Sets notice |
| 413, other 422 | `payload_too_large`, `invalid_document`, `unsupported_schema` | `refused` | Settings |
| 429 | `rate_limited` (+ `Retry-After`) | `rate-limited` | Settings |
| 5xx, unparsable reply | — | `server` | Settings |

**Confidence:** HIGH [VERIFIED: spike compiled and ran: 413 on a 600 KB body, 422 for unknown field and short tuple, third request 429 with burst 2, `VACUUM INTO` with a bound path, RFC 3339 parse].

### Pattern 4: SQLite schema, jobs, backup

**What:**
- Open with `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;` and `PRAGMA user_version` for the schema (a future change adds an `if version < 2` step; no migration crate). Table exactly per spec: `progress(key_hash TEXT PRIMARY KEY, doc TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_access_at TEXT NOT NULL)`. Store timestamps as the same fixed ISO text.
- **Cleanup:** `DELETE FROM progress WHERE last_access_at < ?` with cutoff = now minus 548 days (18 months, stated once as a constant). A daily `tokio::time::interval(24h)` task started at boot calls `run_cleanup(&conn, now)`; the function takes `now`, so the test inserts a 549-day-old and a 547-day-old row and asserts one survives.
- **Backup:** a daily task at a fixed UTC time computed with `time` (recommend **01:00 UTC**, an hour before the infra repo's 02:00 restic cron, so the day's file exists when restic runs). `run_backup(&conn, backup_dir, today, keep=14)` does `VACUUM INTO` a temp name in the same directory, renames it to `progress-YYYY-MM-DD.sqlite` (atomic), then deletes files matching `^progress-\d{4}-\d{2}-\d{2}\.sqlite$` beyond the newest 14 by name. `time::Date`'s `Display` prints `2026-12-02` (no macros feature needed). Use a **second connection** for the backup so the request mutex is not held during the copy (WAL allows a concurrent reader). `VACUUM INTO` fails if the target exists, hence the temp-name-then-rename and a pre-delete of a same-day leftover.
- Graceful shutdown on SIGTERM (`tokio::signal`) so a redeploy does not cut a transaction.

**Confidence:** HIGH on `VACUUM INTO` (ran in the spike); MEDIUM on the exact wall-clock choice (discretion).

### Pattern 5: Client sync engine, triggers and states

**What:** `syncEngine.sync(reason)` is **single-flight**: a call while one runs sets a `dirty` flag and runs once more after it finishes. Steps: return if `syncEnabled === false` or there is no key; `await drainAll()` (so the document includes every queued tap; a `false` result, meaning a failed write is listed, does not block the sync); read all set rows **including tombstones** and, for each live set, its part rows → `buildDocument()`; clamp any `updatedAt`/`deletedAt` later than `now` to `now` (and persist the clamp; see Pitfall 7); `PUT` with `cache: 'no-store'`, a 15 s `AbortSignal.timeout`; classify the answer (table in Pattern 3); apply the merged reply per set (Pattern 6); write `lastSyncedAt` and clear `lastError`, or set `lastError`; publish to `syncStore`. Offline (fetch rejects) changes nothing and records nothing.
- **Triggers** (behind `triggers.web.ts` / `triggers.native.ts`, a no-op on native):
  - **start:** after the first paint (about 1 s after `RepositoriesProvider` is ready), after `ensureSyncKey`.
  - **resume:** `visibilitychange` to `visible`. **This is an addition to the spec's list.** A suspended installed PWA is resumed, not started, so without it the iPad only sees the iPhone's counts after a cold start. Cost: one PUT per foreground.
  - **debounce:** every storage write that changes progress notifies a `changeNotifier`; trailing debounce 5 s with a max wait of 30 s so continuous tapping still syncs (discretion; the spec says "about 5 s").
  - **hidden:** `visibilitychange` to `hidden` cancels the debounce and syncs now with `keepalive: true` for the PUT (Pitfall 4). Best effort only.
  - **online:** the `online` event.
- Where the notifier is installed: **decorate the `Repositories` object** in `createRepositories` (wrap `progress.applyChange`, `progress.setFound`, `sets.addSet`, `sets.removeSet`, the undo method) so every present and future writer (Phase 7 switch, Phase 8 refresh) triggers sync without each screen remembering to. Sync's own apply methods must **not** notify (or a pull would schedule a push forever).
- **Flows beyond the plain sync:**
  - *Enter a key (D-05 to D-07):* `GET` with the candidate key first (404 → show the unknown-key line, keep the current key, write nothing; network failure → "Can't reach…", no error recorded); on 200 save the key, then run a normal sync, whose PUT merges the local sets into that key's document and whose reply is applied. Nothing local is dropped.
  - *Generate a new key (D-08):* write the new key (and clear `lastSyncedAt`/`lastError`) in one `syncState.update`, keep every set, start a normal sync without awaiting it.
  - *Sync off (D-11):* the engine and every trigger check the flag first, so no request is made; turning it on calls `sync('enabled')` immediately.
- States for `SyncStatusLine` come from `{ enabled, running (shown after sync.syncingDelayMs), lastSyncedAt, lastError, offlineNow }`; `offlineNow` is set when the latest attempt failed at the network level and cleared on any answer.

**Confidence:** HIGH for structure; MEDIUM for iOS timing behaviour (needs the device check).

### Pattern 6: Applying the reply and restoring sets (the "no lost taps" mechanism)

**What:** Add a sync-facing repository surface, implemented by both engines and covered by the shared contract (`app/src/data/contract/cases.ts`):
- `readForSync(): Promise<{ set: SetRecord; found: [string, number, number][] }[]>`: every set row **including tombstones** (today `listSets` and `getSet` hide them) with the `found > 0` triples sorted by `(partNum, colorId)`.
- `applyRemoteSet(setNum, remote: SyncSetEntry, nowIso): Promise<'applied' | 'kept-local' | 'unchanged' | 'removed' | 'not-on-device'>`: **one transaction** that re-reads the current row and parts, decides with the shared `mergeSet(local, remote)`, and only then writes. A live remote win: for every local part set `found = clamp(remoteCount or 0, 0, required)` (absent from the list means 0, the winner replaces the entry completely), ignore remote parts the local rows do not have, recompute `partsFound` and `piles` with `pileTotals` from the part rows (not by delta), set the row's `updatedAt` to the **remote's** `updatedAt` (not now, so the entry does not look newer than the other device's), and take `onShoppingList` and `currentPile` from the remote; **leave `dataVersion` and `addedAt` alone**. A tombstone win: run the existing `removeSet` logic with `nowIso = remote.deletedAt` and return the unused image URLs so the caller does the Phase 5 `cancel`/`dropImages` (extract that three-step sequence from `app/src/app/set/[setNum].tsx:113-123` into a shared function so the UI and sync cannot drift). A live remote for a set with no live local row returns `'not-on-device'` and writes nothing (the restore path below handles it).
- Same transaction, when a live apply **changed any count**: append one `Synced from another device` history entry (coalescing rule in the UI-SPEC: update the time of the newest entry when it is already a sync summary).
- Because the comparison happens inside the transaction against the *current* row, a tap that landed between the PUT and the apply has a newer `updatedAt` (local taps stamp "now"), so `mergeSet` keeps it (`'kept-local'`), and the next debounce pushes it. A tap that is still in the write queue is applied *after* the merge as a delta on the merged count (`nextCount` is delta-based and clamped), so it is neither lost nor double counted. This is why D-14 can be met without blocking taps.
- **Restore (D-12):** for every remote live entry whose set is not on the device (`'not-on-device'`, or a local tombstone that lost): publish `restoreStore.set(setNum, 'restoring')` at once (the Sets list shows the card with the pending ring), then with a small pool (recommend 2-3 sets at once; the image downloader itself works one set at a time at `DOWNLOAD_CONCURRENCY = 6` images, so the pool only paces the JSON fetches) run `fetchSetFile(setNum)` → `sets.addSet(file, nowIso)` → `applyRemoteSet(setNum, remote, nowIso)` (the row now exists, so the counts are applied clamped) → `restoreStore.clear` → `getOfflineDownloads().enqueueSet(file, file.parts)`. Offline (`CatalogError.kind === 'offline'`) sets `'waiting'` and is retried by the next sync trigger, never recorded as an error; any other failure sets `'failed'` with a Retry that re-runs the same steps. The restore state is **in-memory only**: a closed app simply sees the same sets as "not on device" on the next sync and restarts them, so no new persisted state exists. Do not push (and do not show 0%) for a set that is still restoring; because the set has no local row yet, `readForSync` cannot include it and the server keeps its entry.
- A differing `dataVersion` (Phase 8 owns refresh) uses CONTEXT's default: the set file the device can fetch is stored, counts are applied clamped, unknown parts ignored.

**Confidence:** HIGH [VERIFIED by reading the repositories, `addSet`, `removeSet`, `toTombstone`, `drainAll`, `offlineDownloads`].

### Pattern 7: Live merge into the open set (D-14)

**What:** After `applyRemoteSet` returns `'applied'` for the set on screen, the engine calls a `sync → sorting` bridge (a tiny module-level subscription like `queueRegistry`, keyed by `setNum`) that hands the changed `(partNum, colorId, found)` rows to the mounted `SortingStore`. Add `SortingStore.applyRemote(key, found)`: for a key with nothing pending (`getFound(key) === getStored(key)`) call the existing internal `show(key, e, next)` and set the stored value, so totals, piles and the Phase 3 pending-move placement all follow the existing code path; for a key with a pending optimistic tap do nothing, because that tap's `settle(key, stored, idle)` will set `shown` to the database value, which already contains the merged count plus the tap's delta. This reuses `queue.isIdle()`/`drainAll()` exactly as the update banner does, and never rebuilds the store (no remount, no scroll reset). A remote tombstone for the open set switches the screen to the "removed on another device" state. The polite `Counts updated from another device.` announcement is a screen-level effect.

**Confidence:** MEDIUM-HIGH (store internals read; the bridge is new code).

### Pattern 8: Key, QR and clipboard

**What:**
- `key.ts`: pure functions with an injectable random source (see Code Examples). `formatKey` → groups of 4, last group 2 (matches the UI-SPEC example `7K3M-QX9P-4D2R-W8NB-T5VH-6JCE-ZA`). `cleanKey` upper-cases, strips whitespace and dashes, maps `O→0`, `I`/`L→1` (D-06); `KEY_RE` as in Code Examples; the entry screen reports `U` and other non-alphabet characters separately from wrong length (UI-SPEC copy).
- QR: `qr.ts` returns the module matrix for the plain 26-character key (no hyphens), error-correction `'M'`, mode `'Alphanumeric'` (Crockford characters are all in the QR alphanumeric set). By the ISO 18004 capacity table the key fits version 2 (25×25 modules) at level M in either alphanumeric or byte mode `[ASSUMED]`; at `sync.qrSize` 200 with a 4-module quiet zone that is about 6 px per module. Draw as one `Path` of `M{x} {y}h1v1h-1z` per dark module (about 300 segments) inside a white `Rect`; `shapeRendering="crispEdges"`. Wrap generation in try/catch → the UI-SPEC failure line.
- Clipboard: `clipboard.web.ts` calls `navigator.clipboard.writeText` from the click handler (secure context required, which the HTTPS-only app is; `NotAllowedError` on refusal [CITED: developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText]); fall back to a visually hidden readonly `<textarea>`, `select()` + `setSelectionRange(0, len)` (iOS needs the explicit range) and `document.execCommand('copy')`, which must also run synchronously inside the gesture `[ASSUMED]`. `clipboard.native.ts` rejects with a clear message until native builds. Copy the grouped (hyphenated) form.

**Confidence:** HIGH on the library API; MEDIUM on iOS clipboard fallback details (device check).

### Pattern 9: Data-layer extensions (all engines, all in the shared contract)

| Change | Why | Detail |
|---|---|---|
| `SyncState.syncEnabled: boolean` (absent means true) | D-11 switch | Add to the type, to `EMPTY_SYNC`, and **to `toSyncState`**, which copies fields by name (`return { syncKey: row.syncKey, lastSyncedAt: row.lastSyncedAt, lastError: row.lastError };`, DexieEngine.ts:62-63) and would silently drop a new field. `sync_state: 'id'` indexes only the key, so no Dexie version bump |
| `ensureSyncKey(newKey): Promise<string>` | SYNC-01 | One transaction: if a key exists return it, else store `newKey` and return it. `update(patch)` is read-merge-write, and React StrictMode runs start-up effects twice, so two generators could store different keys and the first could already have synced |
| `ui_state` gains `pileSort` | D-18 | The row is `{ setNum, hideFound }` written with `await db.ui_state.put({ setNum, hideFound: hide });` (DexieEngine.ts:325), which would **erase** a stored `pileSort`. Change both setters to read-modify-write (or `update`/`upsert`) in both engines. `ui_state: 'setNum'` (schema.ts:39) needs no bump |
| Undo deletes the original entry | D-16 | New `progress.undoChange(entryId, nowIso)`: in one transaction load the entry, apply `delta = from - to` clamped through `nextCount`, update the part, set, piles, `updatedAt`, delete the entry, write no `'undo'` entry. `listChanges` hides legacy `kind === 'undo'` rows |
| History paging | D-17 | `export const HISTORY_LIMIT = 10;` (repositories.ts:13) is also the prune size in `applyChange`, so "Show older" has nothing to show. Raise the retained count (recommend 200 per set; the prune read is by primary keys of one set, cheap) and give `listChanges(setNum, { limit, beforeId })` paging. Keep it a named constant |
| Sync summary entry kind | D-15 | `ChangeKind = 'step' | 'fill' | 'undo'` (types.ts:85) gains `'sync'`; its row has no part (use `partNum: ''`, `colorId: 0`, `from`/`to` = the set's `partsFound` before/after) and `entryText`/`undoChange` must treat it as non-undoable |
| Sync read/apply methods | Pattern 6 | `readForSync`, `applyRemoteSet` on a new `sync` repository group so `Repositories` stays the single access path (APP-02) |

### Pattern 10: Deploy chain, CI, infra repo (what Phase 6 must touch)

In **this repo:**
- `deploy/sync/Dockerfile` (context = repo root, like the web image): build stage `rust:<pinned>-bookworm` runs `cargo build --release --locked -p rummage-sync` inside `server/`; runtime stage a minimal glibc image (e.g. `gcr.io/distroless/cc-debian12:nonroot`, or `debian:bookworm-slim` if a shell is wanted for debugging) `[ASSUMED]`; `COPY --chown` a `/data` directory so a fresh named volume inherits ownership (the same trick the web image uses for `/var/cache/nginx/img`, Dockerfile line `RUN mkdir -p … && chown nginx:nginx …`); label `org.opencontainers.image.source` so the GHCR package links to the repo; env `SYNC_DB_PATH=/data/progress.sqlite`, `SYNC_BACKUP_DIR=/data/backups`, `SYNC_BIND=0.0.0.0:8080`. No secrets exist (the service never holds a credential), so ONBOARDING step 7 does not apply.
- `.github/workflows/ci.yml`: **change the msrv job** from `cargo +1.85 check --workspace --all-targets --locked` to `cargo +1.85 check -p rummage-pipeline --all-targets --locked` (reproduced: with a `sync` member declaring `rust-version = "1.89"`, `cargo +1.85 check --workspace` fails with `rusqlite@0.43.0 requires rustc 1.89.0`, while `cargo +1.85 check -p rummage-pipeline --all-targets --locked` passes). The `server` job (`fmt`, `clippy -D warnings`, `test --workspace --locked`) already covers the new crate. Extend the `images` job: `deploy/smoke.sh` builds and runs the sync image too.
- `.github/workflows/deploy.yml`: a `staging-sync` job beside `staging-web` calling the same infra reusable workflow with `image: ghcr.io/cultofthedeadcrow/rummage-sync`, `dockerfile: deploy/sync/Dockerfile`, `service: rummage-sync-staging`; `verify-staging` also runs the new sync checks. `.github/workflows/promote.yml`: an optional `sync_tag` input, validated like `web_tag` (`sha-{7,40 hex}`), guarded by "staging serves it", dispatching `rummage-sync-production`.
- `deploy/dispatch.sh`: the allow-list is `^rummage-(web|data)-(staging|production)$` (lines 29-30); extend to `(web|data|sync)` and add accepts/rejects cases to `deploy/dispatch.test.sh`.
- `deploy/check.sh`: add `--sync URL` assertions (health 200 JSON `no-store`; PUT without `Authorization` 401; PUT with a valid generated key creates; GET unknown key 404; PUT with an unknown field 422) and a `canary sync` log check using the existing `canary_check` helper (sends the bearer canary, asserts the token is absent from the container log while the request line is present).
- `deploy/web/nginx.conf`: add `location ^~ /api/ { default_type application/json; add_header Cache-Control "no-store" always; return 404 '{"error":"not found"}\n'; }` next to the existing `location ^~ /data/` guard, so a missing Traefik router yields a JSON 404, not the app shell.
- `app/scripts/build-sw.mjs`: `navigateFallbackDenylist: [/^\/data\//, /^\/img\//, /^\/build\.txt$/, /^\/sw\.js$/]` (line 49) gains `/^\/api\//`, so a navigation to `/api/v1/health` is not answered with `index.html` by the worker. API `fetch` calls are not navigations and no runtime route matches them, so they already pass through.
- `docs/operations.md`: hosts/services table, images and tags (third image), the **Backup and restore** section (currently says the sync database arrives in Phase 6), the log canary against `/api`, and the device-check runbook steps for SYNC-12 (this completes DEPL-08).

In the **infra repo `~/Coding/hetzner-deployment`** (committed and pushed by hand by the user; signed commits; the shared `edge` stack is not changed):
- `compose/rummage.yml`: services `rummage-sync-staging` and `rummage-sync-production` following the convention `scripts/deploy.sh` needs (a literal `image:` line `${RUMMAGE_SYNC_STAGING_IMAGE:-ghcr.io/cultofthedeadcrow/rummage-sync}:${RUMMAGE_SYNC_STAGING_TAG:-latest}`, no YAML anchors), `networks: [rummage, edge]`, **no `ports:`**, a named volume per environment mounted at `/data`, labels `traefik.http.services.<n>.loadbalancer.server.port=8080`, router rule ``Host(`…`) && PathPrefix(`/api/`)`` with `priority=100` (the same shape as the data routers at `compose/rummage.yml:44-48`), `entrypoints=websecure`, `tls.certresolver=letsencrypt`.
- Backups (CONTEXT discretion; recommendation): mount `rummage_sync_production:/backup-source/rummage-sync:ro` in `compose/backup.yml` and add `/backup-source/rummage-sync/backups` (the dated snapshots only, never the live WAL file) to the `restic backup` list in `scripts/restic-backup.sh`. A native procedure is not available for SQLite, and ONBOARDING-NEW-APP.md item 12 (CONTEXT calls it step 11; in the current doc 11 is Uptime Kuma) says to add raw mounts "otherwise". `restic forget --keep-last 2 --prune` (restic-backup.sh:29) is unchanged. The first run must be done by hand and confirmed in R2 (BACKUPS.md "Before trusting the cron schedule").
- Uptime Kuma: two monitors (HTTPS keyword on `https://<host>/api/v1/health` for staging and production).
- Traefik access log: `--accesslog=true` is on (edge.yml:34) with no `fields` override, and Traefik's documented default for `accessLog.fields.headers` is `drop` [CITED: doc.traefik.io/traefik/observability/access-logs]; Phase 4 already proved it with a canary on the VPS (docs/operations.md "Traefik canary"). Repeat the same canary against `/api/v1/progress` once the service is live. No edit to `edge.yml` is needed, so the "ask before changing the shared edge" gate is not triggered.

### Pattern 11: Folded UI todos (technical notes only; behaviour is in the UI-SPEC)

- **Undo / history:** see Pattern 9 rows 4-6; `RecentChangesSheet` pages 10 rows at a time over the repository's larger retained history.
- **Pile sort:** `railOrder(piles, orderOf)` in `app/src/sorting/piles.ts` already sorts "open piles by catalog order, finished last"; generalise it to take a comparator per mode, keep the existing tie-break (`orderOf`, then `familyId`) and plain `<`/`>` comparisons. "Next pile" uses the frozen rail order, unchanged.
- **Part detail modal:** `PartTile` is `React.memo` with primitive props; the open-modal state must live outside the grid (a tiny external store), or every tile re-renders on open and the perf guard e2e (`e2e/perf-guard.spec.ts`) would flag it.

### Suggested plan and wave split (planner's call)

1. **Wave 1 (independent, parallel):** (A) shared fixtures + Rust `merge`/`doc`/`keyauth` pure modules with `cargo test`; (B) TypeScript `key.ts`, `merge.ts`, `document.ts` against the same fixtures; (C) the three folded UI todos (own plans, no sync dependency; the undo rework's data-layer changes touch the same repository files as Pattern 9, so sequence them before the sync repository methods).
2. **Wave 2:** server crate (store, api, limits, jobs, logging, the spec'd integration tests, Dockerfile) and, in parallel, the client data-layer methods (`ensureSyncKey`, `syncEnabled`, `readForSync`, `applyRemoteSet`, contract cases for both engines).
3. **Wave 3:** sync engine + scheduler + triggers + restore store; Settings card, entry screen, Sets notice/offer, live merge bridge.
4. **Wave 4:** deploy chain (CI msrv scope, deploy/promote/dispatch/check/smoke, nginx guard, SW denylist, `operations.md`), infra-repo checkpoint (compose, backup mount, Kuma; user commits), first manual backup confirmed in R2, device UAT (SYNC-12).

### Anti-Patterns to Avoid

- **Applying the server reply from a snapshot:** overwriting local rows with the reply without re-comparing inside the transaction loses taps made during the network call.
- **`updatedAt = now` when a remote entry wins:** the row would look newer than the other device's and bounce back and forth.
- **Rate limiting with a layer that runs before the handler:** it cannot know whether a GET failed or a PUT created a key.
- **Logging with `TraceLayer` defaults, `{:?}` of requests, or panics that format headers:** any of these can print `Authorization`.
- **Mixed timestamp formats or non-ASCII ids:** break lexicographic merge parity between Rust and JavaScript.
- **Pushing a half-restored set:** it has no local rows, so it must not appear in the outgoing document and must not show 0%.
- **Making sync part of the tap path:** the notifier only schedules a timer.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SHA-256 of the key | Any custom hashing | `sha2::Sha256::digest` | Spec; correct and constant-factor safe |
| Per-IP token buckets | A homemade map of counters | `governor::RateLimiter::keyed` + periodic `retain_recent()` | Correct GCRA, concurrent, tested; only the outcome-based *consumption points* are ours |
| RFC 3339 parsing and day arithmetic for skew, tombstone age, 18-month cutoff, backup names | Manual date parsing | `time::OffsetDateTime::parse(&Rfc3339)` and `Duration` | Leap years, offsets; the document format is fixed so the string compare stays ours |
| SQLite snapshot | Copying the live `.sqlite`/`-wal` files | `VACUUM INTO` (spec) | A raw copy of a WAL database can be inconsistent; restic must read only the dated snapshots |
| JSON validation | Manual field checks | serde with `deny_unknown_fields` + a small `validate()` for ranges | Spec; the tuple type already rejects wrong-length triples |
| QR encoding | A matrix encoder, Reed-Solomon | `qrcode-generator` (user-approved) | Error correction and mask selection are easy to get subtly wrong |
| Random key bytes | `Math.random` | `crypto.getRandomValues` | Spec; CSPRNG |
| Persistence of "restore in progress" | A new Dexie store | In-memory store + re-derive on the next sync | The server document is the durable record of what to restore |
| Debounce timing | Ad-hoc `setTimeout` scattered in screens | One `scheduler.ts` with injected timers | Testable with fake timers; the max-wait and hidden-flush rules live in one place |
| Download pacing for restored sets | A second downloader | `getOfflineDownloads().enqueueSet` | Already paced under the proxy's 20 r/s limit |

**Key insight:** the dangerous parts are not the libraries but the *agreement between two implementations* (merge order, timestamp format, ASCII ids) and the *ordering of side effects* (compare inside the transaction, stamp the remote `updatedAt`, notify only on local writes). Put those behind fixtures and contract tests rather than behind care.

## Common Pitfalls

### Pitfall 1: The MSRV job breaks as soon as `sync` joins the workspace
**What goes wrong:** `cargo +1.85 check --workspace` errors with `rusqlite@0.43.0 requires rustc 1.89.0` and `libsqlite3-sys@0.40.0 requires rustc 1.88.0` (reproduced).
**Why:** the pipeline declares `rust-version = "1.85"`, the new crate's dependencies need newer Rust.
**How to avoid:** scope the job to `-p rummage-pipeline` (verified to pass), declare `rust-version = "1.89"` on `rummage-sync`, and keep `rust-toolchain.toml` on stable. **Warning signs:** red `msrv` job on the first sync PR.

### Pitfall 2: Rate limit that cannot see outcomes
**What goes wrong:** a tower layer limiter throttles legitimate PUTs every 5 s and still lets an attacker enumerate keys within its budget.
**How to avoid:** the three limiters of Pattern 3, consumed at the decision points; tests drive each with a tiny burst via `Config`. **Warning signs:** 429s during normal use, or no 429 after many 404s.

### Pitfall 3: Lost update between two devices' PUTs
**What goes wrong:** read stored → merge → write is not atomic; the second writer overwrites the first's result.
**How to avoid:** one connection behind a mutex plus `BEGIN IMMEDIATE`; a test that fires two PUTs concurrently with disjoint sets and asserts both are in the stored document.

### Pitfall 4: Background push on iOS is best effort
**What goes wrong:** `visibilitychange` → `hidden` is the last event the page reliably gets [CITED: developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event], but building the document needs asynchronous IndexedDB reads, after which the page may already be frozen; and a `keepalive` request body is capped at 64 KiB in total per origin's in-flight keepalive requests [CITED: developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon says "64 KiB (65,536 bytes)"; the fetch spec applies the same quota to keepalive], with a larger body rejected. `keepalive` itself is Baseline 2024 [CITED: developer.mozilla.org/en-US/docs/Web/API/Request/keepalive]. Whether current iOS Safari enforces the quota the same way is not verified `[ASSUMED]`.
**How to avoid:** the debounced push after the last tap is the real guarantee; hidden is a bonus. Use `keepalive: true` only when `new TextEncoder().encode(body).length <= 60_000`; above that send a normal fetch (it may be cut). Never `sendBeacon` (POST only, no `Authorization`). The next start/resume pulls and pushes anyway.

### Pitfall 5: `online` and `navigator.onLine` are not truth
**What goes wrong:** treating `navigator.onLine === false` or a failed fetch as an error shows a red line in airplane mode.
**How to avoid:** a rejected `fetch` (TypeError, timeout abort) is "offline" and records nothing (matches Phase 5 "offline is never an error"). Do not gate sync on `navigator.onLine`; just try.

### Pitfall 6: Stale HTTP caching of the API
**What goes wrong:** a heuristically cached `GET /api/v1/progress` returns an old document.
**How to avoid:** the server sets `Cache-Control: no-store` on every API response, the client passes `cache: 'no-store'`, and the service worker has no route for `/api/`.

### Pitfall 7: A future-dated entry can wedge sync after the clock is fixed
**What goes wrong:** the device clock is 2 h ahead for a day; every tap stamped `updatedAt` 2 h ahead. The server rejects with `clock_ahead`. The user fixes the clock, but those rows still carry timestamps more than 5 minutes ahead of the corrected time, so the server keeps rejecting forever.
**How to avoid:** when building the document, clamp any `updatedAt`/`deletedAt` later than `now` to `now` and persist the clamp (the entry is still the device's latest write, so it still wins). Fixture/unit-test it. This is consistent with "the client's clock is trusted" because the clamp only runs after the clock has been corrected.

### Pitfall 8: Writing the remote timestamp as "now", or comparing dates as Date objects
**What goes wrong:** ping-pong merges (see Anti-Patterns) or off-by-format ordering.
**How to avoid:** copy the remote `updatedAt` string verbatim; compare strings only, never `new Date(a) < new Date(b)` in the merge.

### Pitfall 9: Two start-up effects generate two keys
**What goes wrong:** StrictMode double-runs effects; each generates and stores a key; the first may already have pushed a document under the lost key.
**How to avoid:** `ensureSyncKey` as an atomic repository operation (Pattern 9) plus a module-level single-flight.

### Pitfall 10: `ui_state` clobbering and `toSyncState` field dropping
**What goes wrong:** `setHideFound` erases `pileSort`; `toSyncState` drops `syncEnabled`, so the switch silently resets to on.
**How to avoid:** read-modify-write setters and the explicit field list, both covered by new contract cases run against Dexie and Memory engines.

### Pitfall 11: Tombstones resurrect via a stale device
**What goes wrong:** a device that was offline for more than 90 days pushes a live copy after the tombstone was dropped.
**How to avoid:** accepted by the spec; document it in `operations.md`. Within 90 days the tombstone (newer than the stale device's `updatedAt`) wins. Do not shorten the window.

### Pitfall 12: Logging leaks through error paths
**What goes wrong:** `unwrap()` panics, `{:?}` of a request, a `Debug` derive on a struct holding the key, or a reverse-proxy error page echoing the header.
**How to avoid:** the raw key is only a stack variable that is hashed immediately; no struct holds it; a Rust integration test captures the tracing output into a buffer after sending `Authorization: Bearer CANARY…` (valid and invalid forms, 401/404/413/422/429 paths) and asserts the canary and the raw key are absent; `deploy/check.sh` repeats it against the container log.

### Pitfall 13: Bundled SQLite and the image build
**What goes wrong:** `rusqlite` `bundled` needs a C compiler and `cc`/`pkg-config` behaviour differs on musl; the runtime image may lack glibc.
**How to avoid:** build on a glibc `rust:*-bookworm` image and run on a glibc runtime image (see Pattern 10); verify with `deploy/smoke.sh` in CI, not by assumption.

### Pitfall 14: Settings/Sets "live" updates need a subscription, not a focus reload
**What goes wrong:** the Sets screen loads `listSets()` only in `useFocusEffect`, so a sync that arrives while it is visible changes nothing until the next focus.
**How to avoid:** `syncStore.revision` (incremented after each apply that changed rows) as an effect dependency on the Sets screen, and `restoreStore` merged into the list for pending cards.

## Code Examples

### Key generation and cleaning (client, `app/src/sync/key.ts`)

```typescript
// Crockford base32: 0-9 and A-Z without I, L, O, U  [CITED: crockford.com/base32.html]
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const KEY_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** 128 random bits, zero-extended to 130 bits (two leading zero bits), 26 symbols. */
export function generateKey(
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  let acc = 0;
  let bits = 2; // the two leading zero bits
  let out = '';
  for (const byte of random(16)) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(acc >> bits) & 31];
    }
    acc &= (1 << bits) - 1;
  }
  return out; // 26 chars, first char 0-7
}

export const cleanKey = (s: string) =>
  s.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
export const formatKey = (k: string) => k.match(/.{1,4}/g)!.join('-');
```

### Rust: types, auth, and the PUT decision points (sketch; the type/limit/tuple/`oneshot` parts ran in the spike)

```rust
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct SetEntry {
    pub updated_at: String,          // fixed 24-char ISO, validated
    pub deleted_at: Option<String>,
    pub data_version: String,
    pub on_shopping_list: bool,
    pub current_pile: Option<String>,
    pub found: Vec<(String, u32, u32)>, // [partNum, colorId, count]
}

/// Does `incoming` replace `stored`? (the same total order as app/src/sync/merge.ts)
fn wins(incoming: &SetEntry, stored: &SetEntry) -> bool {
    use std::cmp::Ordering::*;
    match incoming.updated_at.cmp(&stored.updated_at) {
        Greater => return true,
        Less => return false,
        Equal => {}
    }
    match (incoming.deleted_at.is_some(), stored.deleted_at.is_some()) {
        (true, false) => return true,
        (false, true) => return false,
        _ => {}
    }
    (&incoming.found, incoming.on_shopping_list, &incoming.current_pile)
        > (&stored.found, stored.on_shopping_list, &stored.current_pile)
}

async fn put_progress(State(app): State<AppState>, headers: HeaderMap, body: Bytes) -> Response {
    let ip = limits::client_ip(&headers);               // rightmost X-Forwarded-For, else peer
    if app.limits.general.check_key(&ip).is_err() { return api_error(429, "rate_limited"); }
    let Some(hash) = keyauth::key_hash(&headers) else { return api_error(401, "bad_key") };
    let doc: Document = match serde_json::from_slice(&body) {
        Ok(d) => d, Err(_) => return api_error(422, "invalid_document"),
    };
    let now = OffsetDateTime::now_utc();
    if let Err(e) = doc::validate(&doc, &app.cfg.limits, now) { return e.into_response(); }
    tokio::task::spawn_blocking(move || {
        let mut conn = app.db.lock().unwrap();
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let stored = store::get(&tx, &hash)?;                       // Option<Document>
        if stored.is_none() && app.limits.new_key.check_key(&ip).is_err() {
            return Ok(api_error(429, "rate_limited"));              // before any insert
        }
        let merged = merge::merge_documents(&stored.unwrap_or_default(), &doc, now);
        store::put(&tx, &hash, &merged, now)?;
        tx.commit()?;
        Ok(json_ok(&merged))
    }).await.unwrap_or_else(|_| api_error(500, "internal"))
}
```

### TypeScript: the per-set decision used in the Dexie transaction

```typescript
// app/src/sync/merge.ts - identical rules to merge.rs; `local` is read INSIDE the transaction.
export function remoteWins(remote: SyncSetEntry, local: SyncSetEntry): boolean {
  if (remote.updatedAt !== local.updatedAt) return remote.updatedAt > local.updatedAt;
  if ((remote.deletedAt !== null) !== (local.deletedAt !== null)) return remote.deletedAt !== null;
  return compareTail(remote, local) > 0; // found element-wise, onShoppingList, currentPile (null smallest)
}
```

### The background push

```typescript
const body = JSON.stringify(doc);
const small = new TextEncoder().encode(body).length <= 60_000; // keepalive bodies are capped at 64 KiB
await fetch('/api/v1/progress', {
  method: 'PUT',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body,
  cache: 'no-store',
  keepalive: reason === 'hidden' && small,
  signal: AbortSignal.timeout(15_000),
});
```

### QR drawing (one Path)

```tsx
const q = qrcode(0, 'M'); q.addData(key, 'Alphanumeric'); q.make();
const n = q.getModuleCount(); const quiet = sync.qrQuietModules; // 4
let d = '';
for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
// <Svg width={200} height={200} viewBox={`0 0 ${n + 2 * quiet} ${n + 2 * quiet}`}>
//   <Rect width="100%" height="100%" fill={qr.light} /><Path d={d} fill={qr.dark} shapeRendering="crispEdges" />
```

### Shared fixture (one file per case)

```json
{
  "name": "tombstone newer than live wins and is kept",
  "now": "2026-12-02T10:00:00.000Z",
  "stored":   { "schemaVersion": 1, "sets": { "10283-1": { "updatedAt": "2026-12-01T09:00:00.000Z", "deletedAt": null, "dataVersion": "2026-11-28", "onShoppingList": false, "currentPile": "reds", "found": [["3023", 71, 8]] } } },
  "incoming": { "schemaVersion": 1, "sets": { "10283-1": { "updatedAt": "2026-12-01T10:00:00.000Z", "deletedAt": "2026-12-01T10:00:00.000Z", "dataVersion": "2026-11-28", "onShoppingList": false, "currentPile": null, "found": [] } } },
  "expected": { "schemaVersion": 1, "sets": { "10283-1": { "updatedAt": "2026-12-01T10:00:00.000Z", "deletedAt": "2026-12-01T10:00:00.000Z", "dataVersion": "2026-11-28", "onShoppingList": false, "currentPile": null, "found": [] } } }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `navigator.sendBeacon` for unload syncing | `fetch(..., { keepalive: true })` | keepalive is Baseline 2024 per MDN | Lets a PUT carry `Authorization`; 64 KiB cap remains |
| `unload`/`beforeunload` handlers | `visibilitychange` → `hidden` | long-standing guidance | Reliable on mobile; `unload` is not |
| Cargo MSRV ignored by the resolver | MSRV-aware resolver (resolver 3, edition 2024) | Rust 1.84+ | The workspace lock picked `sha2 0.11.0` and `time 0.3.45` in the spike; keep `--locked` in CI |
| `tower_governor` for everything | `governor` directly when limits depend on the outcome | — | Needed for "failed GET" and "new-key PUT" limits |

**Deprecated/outdated:** none relevant; `sqlx 0.9.1` is current but unnecessary here.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The 26-character key fits QR version 2 (25×25) at level M in alphanumeric or byte mode | Pattern 8 | Larger matrix only; the 200 px tile still scans. Verify when the matrix is generated (module count is returned) |
| A2 | iOS `execCommand('copy')` fallback needs `setSelectionRange` and a synchronous call inside the gesture | Pattern 8 | Copy fallback fails on iOS; the primary `navigator.clipboard.writeText` path and the visible key text remain. Device check |
| A3 | Current iOS Safari enforces the 64 KiB keepalive quota like the spec | Pitfall 4 | Larger background pushes might silently succeed or fail; the 60,000-byte guard makes both safe |
| A4 | Traefik replaces or appends `X-Forwarded-For` from untrusted clients so the rightmost entry is the real peer | Pattern 3 | If a client could supply the rightmost value, per-IP limits are bypassable. Verify once live: send a spoofed header and check a 429 still arrives per real IP, or ask the user to confirm the Traefik entrypoint has no `forwardedHeaders.trustedIPs`/`insecure` setting (edge.yml has none) |
| A5 | `gcr.io/distroless/cc-debian12:nonroot` (or `debian:bookworm-slim`) runs the glibc binary and a fresh named volume inherits `/data` ownership under rootful Podman | Pattern 10 | Container fails to start or cannot write; caught by `deploy/smoke.sh` (which mounts a volume) and the first staging deploy |
| A6 | The crate names `sha2`, `governor`, `time`, `tracing`, `tracing-subscriber` came from training knowledge; the registry gate returned OK for all | Package Legitimacy Audit | Slopsquat risk is nil per gate + download counts + repo links, but the rule asks for user confirmation of the Rust dependency list |
| A7 | Limiter numbers (5 req/s burst 30; 5 new keys/h; 10 failed GETs burst, 1/min refill) and document limits (500 sets, 2,500 found entries) suit a family | Pattern 1, 3 | Too tight: legitimate 429s; too loose: little protection. All in `Config`, change without code changes |
| A8 | Backup at 01:00 UTC and 548 days as "18 months" | Pattern 4 | Cosmetic; spec says "18 months", "nightly" |
| A9 | Retaining 200 history entries per set is enough for "every recorded step reachable" | Pattern 9 | A longer session loses the oldest steps; raise the constant |
| A10 | Adding a `visibilitychange`→visible pull, a 30 s max-wait on the debounce and the future-timestamp clamp are acceptable extensions of the spec's trigger list and clock rule | Pattern 5, Pitfall 7 | If the user wants the spec taken literally, drop them; the iPad would then only refresh on a cold start |

## Open Questions

1. **SETT-01 "storage used" and "data version" have no approved UI.**
   - What we know: the approved UI-SPEC specifies the sync card, and the built Settings card already has Build, Storage (protected/not protected) and Set data (Rebrickable) rows plus the attribution caption (settings.tsx). REQUIREMENTS.md and the ROADMAP success criterion 1 say Settings shows "storage used, data version and the Rebrickable attribution". No figure from `navigator.storage.estimate()` and no data version is shown anywhere (`estimate` is used only in the spike code). `/data/v1/meta.json` has `{"dataVersion":"2026-11-28","generatedAt":…}`.
   - What's unclear: whether the user wants a usage figure in the Storage row and a "Data version" row now.
   - Recommendation: add two rows inside the existing rows card using existing tokens (Storage sub line gains "`<n>` MB used" from `navigator.storage.estimate()`, behind the `persistence.web.ts`/`native` seam; a "Data version" row from the cached `meta.json`, falling back to the highest stored set `dataVersion`), and have the planner confirm with the user before building, since the UI-SPEC is approved without them.
2. **512 KB body limit versus a growing document.**
   - Known: a fully found big set is 17-27 KB of `found` JSON; typical sets are about 5 KB; the PUT carries the full document and the reply is the full merged document.
   - Unclear: whether the family will own more than about 25 giant sets (then PUT returns 413, shown as the `refused` copy).
   - Recommendation: keep the spec's 512 KB; surface it in Settings copy only via the existing `refused` line; revisit if it ever triggers (a raise is a one-constant change).
3. **Spec extension: pull on resume.** (A10) Recommend including it; needs the user's nod since the spec lists four triggers.
4. **Key entropy encoding.** Strict 128-bit (recommended) versus 26 random symbols; both validated identically by the server.
5. **Infra repo edits are user-committed.** The compose services, backup mount and Kuma monitors live in `~/Coding/hetzner-deployment`, whose commits are signed and pushed by hand; the plan needs a checkpoint, as in Phase 4 plan 04-02.
6. **Staging and production have separate sync databases** (each environment has its own volume and origin). A phone installed from the staging URL cannot restore into the production app, and vice versa. Worth one line in `operations.md`.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Rust toolchain (stable + clippy/rustfmt) | server crate | ✓ | rustc/cargo 1.100.1 | — |
| Rust 1.85 toolchain (rustup) | MSRV job reproduction | ✓ | 1.85.1 | — |
| Node / npm | app, Jest, Playwright | ✓ | node v24.13.0 (`engines` >= 22.13), npm present | — |
| Playwright chromium | e2e | ✓ | chromium-1208 and 1255 under ~/.cache/ms-playwright | `npx playwright install chromium` |
| Docker engine (daemon running) | `deploy/smoke.sh`, sync image build | ✓ | Docker 29.10.1 (`docker ps` answered) | Podman 4+ also present (`ENGINE=podman`) |
| curl, jq | `check.sh`, `dispatch.sh` tests | ✓ | present | — |
| Real catalogue output `out/v1` | measuring limits; e2e uses the golden fixture instead | ✓ (git-ignored) | dataVersion 2026-11-28, 21,387 set files | the golden fixture |
| Network to crates.io / npm | dependency resolution | ✓ | used this session | — |
| Infra repo checkout | compose/backup edits | ✓ | `~/Coding/hetzner-deployment`, clean | — |
| Real iPhone and iPad with the installed app | SYNC-12 UAT | not checkable from here | — | none: this is the manual gate (Offline device check runbook pattern) |
| Staging server and R2 access | first manual backup confirmation | not checkable from here | — | user performs; blocking checkpoint |

**Missing dependencies with no fallback:** physical devices (user-run UAT) and VPS/R2 access (user-run checkpoint).
**Missing dependencies with fallback:** none.

## Validation Architecture

> `workflow.nyquist_validation` is `false` in `.planning/config.json`, but the invocation explicitly asked for this section, so it is included.

### Test Framework

| Property | Value |
|----------|-------|
| Framework (app) | Jest ~30.5 via `jest-expo` (+ `@testing-library/react-native` 14, `fake-indexeddb` for Dexie); Playwright ^1.65.1 (chromium, projects `chromium` and `pwa`) |
| Framework (server) | `cargo test` (built-in harness) with `tower::ServiceExt::oneshot`, `tempfile` |
| Config files | `app/package.json` `jest` block, `app/playwright.config.ts`, `server/Cargo.toml` |
| Quick run (app) | `npm --prefix app test -- sync` (path filter) / `npm --prefix app run typecheck` |
| Quick run (server) | `cargo test --manifest-path server/Cargo.toml -p rummage-sync` |
| Full suite | `npm --prefix app run lint && npm --prefix app run format:check && npm --prefix app run typecheck && npm --prefix app test`; `cd server && cargo fmt --all -- --check && cargo clippy --workspace --all-targets --locked -- -D warnings && cargo test --workspace --locked`; `RUMMAGE_DATA=fixture npm --prefix app run export:test && RUMMAGE_DATA=fixture npm --prefix app run e2e`; `sh deploy/smoke.sh`; `for t in deploy/*.test.sh; do bash $t; done` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| SYNC-01 | `generateKey` gives 26 chars matching `KEY_RE`, first char 0-7, 128 bits (injected random); first start creates exactly one key (StrictMode twice) | unit + repo contract | `npm --prefix app test -- sync/key syncState` | ❌ Wave 0 |
| SYNC-01 | Fresh profile shows a key in Settings, sync switch on | e2e | `npm --prefix app run e2e -- e2e/sync-settings.spec.ts` | ❌ Wave 0 |
| SYNC-02 | QR matrix is stable for a fixed key; Copy writes the grouped key; QR hidden by default and on blur | unit + component + e2e | `npm --prefix app test -- sync/qr SyncCard` | ❌ Wave 0 |
| SYNC-03 | Cleaning (`o`,`i`,`l`, spaces, dashes, case), length/char errors, 404 keeps the old key, 200 saves and merges | unit + e2e with a fake `/api` | `npm --prefix app test -- sync/key`; e2e `sync-key.spec.ts` | ❌ Wave 0 |
| SYNC-04 | New key keeps sets, resets status, first push under the new key | unit (engine) + e2e | `npm --prefix app test -- syncEngine` | ❌ Wave 0 |
| SYNC-05 | GET/PUT/health shapes, 401 without/with malformed bearer, 404 unknown key on GET, create on PUT | Rust integration | `cargo test -p rummage-sync --test api` | ❌ Wave 0 |
| SYNC-06 | Shared fixtures give identical results in Rust and TS (newer wins, ties, tombstones, 90-day drop, +300/+301 s) | Rust + Jest | `cargo test -p rummage-sync --test merge_fixtures`; `npm --prefix app test -- sync/merge` | ❌ Wave 0 |
| SYNC-06 | A reply applied after a local tap keeps the tap (`'kept-local'`); remote win clamps to `required`, ignores unknown parts, absent part → 0; tombstone does not resurrect; re-add after tombstone wins | repo contract (Dexie + Memory) | `npm --prefix app test -- DexieEngine MemoryRepositories` | ❌ Wave 0 (cases in `data/contract/cases.ts`) |
| SYNC-07 | Remote set not on device: card appears at once, set file fetched, counts applied clamped, `enqueueSet` called; offline → waiting, never an error | unit (engine, fake fetch) + e2e | `npm --prefix app test -- restore`; e2e `sync-restore.spec.ts` | ❌ Wave 0 |
| SYNC-08 | Scheduler: 5 s trailing debounce, 30 s max wait, hidden flushes with keepalive only when ≤ 60,000 bytes, online and visible trigger a sync, single-flight with dirty re-run; offline records no error; status copy per state | unit (fake timers) | `npm --prefix app test -- scheduler syncEngine syncStatus` | ❌ Wave 0 |
| SYNC-08 | Two browser contexts against one fake server: count on A appears on B after resume | e2e (Playwright, `page.route` fake implementing the TS merge) | `npm --prefix app run e2e -- e2e/sync-two-devices.spec.ts` | ❌ Wave 0 |
| SYNC-09 | Unknown field, wrong tuple, bad set number, bad part number, too many sets/found entries, bad timestamp shape → 422; oversize → 413; rate limits 429 for new-key PUT and failed GET | Rust integration | `cargo test -p rummage-sync --test api` | ❌ Wave 0 |
| SYNC-10 | Canary `Authorization` token absent from captured tracing output on every status path; only 8 hash chars logged; DB holds the hash not the key; compose has no `ports:` (review) | Rust integration + `deploy/check.sh` canary + manual infra review | `cargo test -p rummage-sync --test api canary`; `sh deploy/smoke.sh` | ❌ Wave 0 |
| SYNC-11 | `run_cleanup` removes 549-day-old, keeps 547-day-old; `run_backup` writes a dated file, keeps newest 14, leaves unrelated files | Rust integration | `cargo test -p rummage-sync --test jobs` | ❌ Wave 0 |
| SYNC-11 | One manual backup lands in R2; restore drill documented | manual (blocking checkpoint) | — | n/a |
| SYNC-12 | The six spec'd integration tests exist (create, merge, unknown key, oversized body, unknown fields, rate limit) | Rust integration | `cargo test -p rummage-sync --test api` | ❌ Wave 0 |
| SYNC-12 | Restore on a freshly installed app with the key; iPhone ↔ iPad | manual device UAT | runbook in `docs/operations.md` | n/a |
| SETT-01 | Sync status lines per state; storage figure and data-version row if approved (Open Question 1); attribution present | component + e2e (`a11y.spec.ts` extension) | `npm --prefix app test -- SyncStatusLine settings` | ❌ Wave 0 |
| (folded) | Undo removes the step, no `'undo'` row written, legacy rows hidden, "Show older" pages by 10, sort orders (all four, finished last, plain comparison), `pileSort` survives `setHideFound`, tile body opens the modal and the stepper never does, perf guard still passes | unit + contract + e2e (`history.spec.ts`, `piles.spec.ts`, `perf-guard.spec.ts` extended) | `npm --prefix app test -- history piles recentChanges PartTile` | partially ✅ (existing files extended) |
| DEPL-07/08 | Third image builds and passes smoke; dispatch allow-list accepts `rummage-sync-*` and still rejects others; operations doc has backup restore | shell tests + smoke | `bash deploy/dispatch.test.sh`; `sh deploy/smoke.sh` | ✅ extended |

### Sampling Rate
- **Per task commit:** the quick run for the touched side (`cargo test -p rummage-sync` or `npm --prefix app test -- <area>`) plus `npm --prefix app run typecheck` / `cargo clippy`.
- **Per wave merge:** both full suites above (without Playwright if no UI changed), then `RUMMAGE_DATA=fixture npm --prefix app run export:test` and the e2e run when screens changed.
- **Phase gate:** everything green including `sh deploy/smoke.sh`, then the Deploy run on main, `deploy/check.sh --live --web … --sync …`, the Traefik canary against `/api`, the first manual backup in R2, and the iPhone/iPad UAT, before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `server/sync/` crate skeleton (workspace member, `Config` with injectable limits/clock) so the integration tests can be written first
- [ ] `server/sync/tests/fixtures/merge/*.json` shared fixtures (consumed by both languages)
- [ ] `server/sync/tests/{api,merge_fixtures,jobs}.rs`
- [ ] `app/src/sync/__tests__/{key,merge,qr,scheduler,syncEngine,restore,syncStatus}.test.ts(x)` and new contract cases in `app/src/data/contract/cases.ts`
- [ ] A fake sync server for Playwright: a `page.route('**/api/v1/**')` handler in `app/e2e/syncFake.ts` that imports the TS `mergeDocuments` (so two browser contexts can share one in-memory document); e2e specs `sync-settings`, `sync-key`, `sync-restore`, `sync-two-devices`. The real Rust binary is covered by the Rust integration tests and by `deploy/smoke.sh`; an optional real-binary e2e would need `serve-export.mjs` to proxy `/api` (it currently answers 405 to non-GET) and a `cargo build` in the app CI job, which is not recommended for this phase.
- [ ] `deploy/smoke.sh` and `deploy/check.sh` extensions; `deploy/dispatch.test.sh` cases
- Framework installs: `npm --prefix app install qrcode-generator@2.0.4` only.

## Security Domain

> `security_enforcement` is `false` in `.planning/config.json`, but CLAUDE.md makes the unauthenticated sync endpoint a first-class security constraint, so the section is kept.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (bearer secret key as the only credential) | 128-bit CSPRNG key, exact-format check, SHA-256 hash stored, raw key never stored/logged; a secret-in-URL is forbidden (header only) |
| V3 Session Management | no (stateless per request) | — |
| V4 Access Control | yes (the key *is* the access scope) | One document per `key_hash`; no cross-key listing; 404 for unknown keys; no `DELETE` endpoint (D-10) |
| V5 Input Validation | yes | `deny_unknown_fields`, body limit 512 KB, per-field regexes and counts, fixed timestamp shape, ASCII ids, 5-minute skew cap |
| V6 Cryptography | yes | `sha2`, `crypto.getRandomValues`; nothing hand-rolled; TLS terminates at Traefik |
| V7 Error handling / logging | yes | Own access-log line, fixed route string, 8 hash chars, no headers/body; canary tests |
| V12 API / resource limits | yes | Three keyed per-IP limiters, request timeout from Traefik, DB growth bounded by limits and 18-month cleanup |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Key guessing / enumeration | Spoofing | 128 bits of entropy; failed-GET limiter per IP; indistinguishable 404 timing is not a concern at this entropy |
| Mass creation of documents (disk fill) | Denial of service | New-key PUT limiter, per-document size limits, body limit, nightly backup size monitored in practice; cleanup after 18 months |
| Oversized / deeply nested / malformed JSON | Tampering / DoS | `DefaultBodyLimit`, serde recursion limit, 422 on any shape error |
| Spoofed `X-Forwarded-For` to dodge limits | Spoofing | Rightmost entry only; service reachable only through Traefik (no `ports:`) |
| Key leakage through logs | Information disclosure | No header logging anywhere; Traefik `accessLog.fields.headers` default `drop` (canary-proven in Phase 4); nginx log format records no request header; Rust and `check.sh` canaries |
| Key leakage through the QR on screen | Information disclosure | QR hidden by default (D-02), hides on blur/background (UI-SPEC default 2) |
| Future-dated timestamps pinning an entry as "newest forever" | Tampering | Server rejects `updatedAt`/`deletedAt` > now + 5 min |
| Cached API responses | Information disclosure | `Cache-Control: no-store` on every API response |
| Lost update under concurrency | Tampering (integrity) | Single connection + `BEGIN IMMEDIATE` read-merge-write |
| SQL injection | Tampering | Bound parameters only (`?1`), including `VACUUM INTO ?1` |

## Sources

### Primary (HIGH confidence)
- Repository files read this session: `PROJECT.md` Part 3 and 4, `06-CONTEXT.md`, `06-UI-SPEC.md`, `ROADMAP.md` Phase 6, `REQUIREMENTS.md` SYNC/SETT/DEPL, `app/src/data/{types,repositories,fromSetFile,changes}.ts`, `app/src/data/engines/dexie/{DexieEngine,schema}.ts`, `app/src/sorting/{writeQueue,queueRegistry,store,createSorting,useSortingSet,history,piles}.ts`, `app/src/offline/{offlineDownloads,offlineStore,imageDownloader,OfflineStartup,serviceWorker.web,storageStatus}.ts*`, `app/src/app/{_layout,add,(tabs)/index,(tabs)/settings}.tsx`, `app/scripts/{build-sw.mjs,serve-export.mjs,sw-config.js}`, `app/playwright.config.ts`, `deploy/{web/nginx.conf,web/Dockerfile,dispatch.sh,check.sh,smoke.sh}`, `.github/workflows/{ci,deploy,promote}.yml`, `docs/operations.md`, `server/Cargo.toml`, `server/pipeline/Cargo.toml`, infra repo `compose/{rummage,edge,backup}.yml`, `scripts/restic-backup.sh`, `docs/{BACKUPS,ONBOARDING-NEW-APP}.md`.
- crates.io API (versions, rust-versions, tower_governor 0.8.0 dependency list) and `npm view qrcode-generator` plus the unpacked `qrcode-generator@2.0.4` tarball (`package.json`, `dist/qrcode.d.ts`), 2026-12-02.
- Scratch spike (a copy of `server/` in the session scratchpad with a `sync` member): `cargo test` passed on rustc 1.100.1; `cargo +1.85 check --workspace` failure and `-p rummage-pipeline` success reproduced.
- Real catalogue output `out/v1` measured with jq (part-number alphabet and lengths, rows per set, `found` JSON sizes).
- `gsd-tools query package-legitimacy check` for npm and crates.

### Secondary (MEDIUM confidence)
- developer.mozilla.org: Request/keepalive (Baseline 2024), Navigator/sendBeacon (POST, 64 KiB, use fetch keepalive for custom headers), Document visibilitychange (last reliably observable event), Clipboard/writeText (secure context, NotAllowedError).
- doc.traefik.io access-logs (header default mode `drop`); crockford.com/base32.html (alphabet, decoding rules, hyphens, optional check symbol).
- Web search on keepalive quota (W3C webapps list, WebKit/Mozilla bug trackers): confirms the 64 KiB quota; no iOS-specific enforcement statement found.

### Tertiary (LOW confidence)
- QR version/capacity for a 26-character payload (ISO 18004 table from memory), iOS clipboard fallback details, distroless runtime image behaviour, Traefik forwarded-header handling of an untrusted `X-Forwarded-For`: all in the Assumptions Log.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH, versions from crates.io/npm and a compiling spike; MSRV conflict reproduced.
- Architecture: HIGH for merge/transaction/limits design and the in-repo integration points (code read); MEDIUM for iOS background behaviour and the live-merge bridge (new code).
- Pitfalls: HIGH for the ones reproduced or visible in the code (MSRV, `ui_state` clobber, `toSyncState`, ISO ordering); MEDIUM for platform timing ones.

**Research date:** 2026-12-02
**Valid until:** 2026-12-30 for crate versions (axum/tokio/rusqlite move monthly); the design findings do not expire.
