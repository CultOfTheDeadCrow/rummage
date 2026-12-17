# Phase 6: Sync - Context

**Gathered:** 2026-12-02
**Status:** Ready for planning

<domain>
## Phase Boundary

Found counts survive iOS storage wipes and move between iPhone and iPad, with no account and no lost taps.
In scope: the anonymous sync key (generate, show as text and QR, enter an existing one, generate a new one),
the Rust Axum + SQLite sync service (`GET`/`PUT /api/v1/progress`, `GET /api/v1/health`), the pure
last-write-wins merge on server and client with shared fixtures, client sync triggers, restoring sets that are
not yet on the device, the Settings sync section (SETT-01), and the server's deploy, logging, cleanup and backup
(SYNC-01 to SYNC-12, SETT-01; completes DEPL-07 and DEPL-08). The three folded UI todos (undo rework, pile sort
options, part detail modal) are also in this phase; see Folded Todos.

The spec, Part 3 of the root `PROJECT.md`, already fixes the API, the document format, the merge rules, the sync
triggers and the server's security; this file only records what the spec leaves open. Shopping-list screens
(Phase 7) and data-version refresh (Phase 8) stay out.

</domain>

<decisions>
## Implementation Decisions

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

### Post-research decisions (2026-12-02, after 06-RESEARCH.md)
- **D-20 (SETT-01 rows):** Settings adds two rows inside the existing card: **Storage used** (from
  `navigator.storage.estimate()`) and **Data version** (the `meta.json` `dataVersion`).
- **D-21 (sync extensions):** Beyond the spec triggers, the client also **pulls when the app becomes visible**
  (`visibilitychange` → visible), the 5 s debounce has a **30 s max wait**, and uploads **clamp future-dated
  `updatedAt` values to now** so a once-fast clock never wedges sync.
- **D-22 (Rust dependencies):** Approved for `server/sync`: axum, tokio, rusqlite (`bundled`), governor, sha2, time,
  tracing (versions per RESEARCH). The CI MSRV job narrows to `cargo +1.85 check -p rummage-pipeline --all-targets --locked`.
- **D-23 (limits and key):** Request body limit is **1 MB** (not 512 KB). The key is **exactly 128 random bits**
  encoded as Crockford base32.
- **D-24 (SYNC-06 merge granularity, recorded from review WR-04, 2026-12-17):** The merge is **per set,
  last write wins**, not per part. The newer `updatedAt` replaces the other side's entry whole, so when two
  devices both change the same set while offline, the older side's counts for that set are discarded and
  only a "Synced from another device" history line remains. This is accepted: a family usually sorts one set
  on one device at a time, and a per-part merge needs a per-part timestamp or a max-count rule, a schema change
  and a server change. The consequence for the family: do not count the same set on two devices at once
  before they sync. Different sets on different devices merge without loss. The user has not asked to change
  the model; a per-part merge, or a notice when a merge replaced newer local counts (`partsFoundBefore` in
  `ApplyRemoteResult` already carries what is needed), is a later phase if it ever matters. CR-01 (a set with
  no progress never replaces one with progress) and WR-03 (a local write always stamps `updatedAt` after the
  row's current one) narrow the cases where this model loses counts; they do not change it.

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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Sync spec (source of truth)
- `PROJECT.md` §"Part 3: Progress sync" — identity, API, document format, merge rules, sync triggers, server
  implementation, security, clean-up, backups, tests
- `PROJECT.md` §"Part 2 → Data model" — `sets` fields (`updatedAt`, `deletedAt`), `sync_state`, `ui_state` not synced
- `PROJECT.md` §"Part 2 → Screens → 4. Settings / About" — Settings contents (SETT-01)
- `PROJECT.md` §"Part 4: Hosting and deployment" — same-origin, Traefik, image-based deploy

### Requirements and roadmap
- `.planning/REQUIREMENTS.md` — SYNC-01 to SYNC-12, SETT-01, DEPL-07, DEPL-08
- `.planning/ROADMAP.md` §"Phase 6: Sync" — success criteria and notes (Traefik router priority, Uptime Kuma
  monitor on `/api/v1/health`, backup path, access-log header check, device verification)

### Prior phase decisions
- `.planning/phases/05-pwa-and-offline/05-CONTEXT.md` — tombstones on remove (D-08/D-09), download card and Retry,
  offline is not an error
- `.planning/phases/04-staging-deployment/04-CONTEXT.md` — image-based deploy, Traefik edge, alias tags
- `.planning/phases/03-sorting-screen/03-CONTEXT.md` — write queue, history D-05 to D-07 (delta-based undo)

### Infra (separate repo)
- `~/Coding/hetzner-deployment/docs/ONBOARDING-NEW-APP.md` — adding a service, step 11 backups
- `~/Coding/hetzner-deployment/docs/BACKUPS.md` — restic to Cloudflare R2
- `~/Coding/hetzner-deployment/compose/edge.yml` — Traefik access log settings (ask before changing)

### Operations
- `docs/operations.md` — runbook; backup restore section to be added (DEPL-08)

### Folded todos
- `.planning/todos/pending/2026-11-30-recent-changes-undo-limited-and-missing-from-history.md`
- `.planning/todos/pending/2026-11-30-pile-sort-options-by-parts-left.md`
- `.planning/todos/pending/2026-11-30-part-detail-modal-on-card-tap.md`

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `app/src/data/types.ts`: `SetRecord` already has ISO-8601 UTC `updatedAt` and `deletedAt` ("match the sync
  document ... no conversion in Phase 6"); `SyncState { syncKey, lastSyncedAt, lastError }` exists.
- `app/src/data/repositories.ts`: `SyncStateRepository` (`get`, `update`), `UiStateRepository` (for the per-set pile
  sort), `removeSet` already writes a tombstone and keeps `dataVersion`/`addedAt`/`partsRequired` for sync.
- `app/src/data/contract/`: the shared repository contract every engine must pass; extend it for new methods.
- `app/src/offline/offlineDownloads.ts` + `offlineStore.ts` + `SetOfflineStatus.tsx`: per-set download with progress
  and Retry, reused for restored sets (D-12).
- `app/src/components/`: `ConfirmDialog`, `Banner`, `SwitchRow`, `PrimaryButton`, `AppText`, `RecentChangesSheet`,
  `PartTile`, `PartImage`, `PileRail`, `Stepper`.
- `react-native-svg` 15.16.0 is already installed (QR rendering, D-01).
- `server/` is a Cargo workspace with only `pipeline`; `sync` becomes a new member. Server CI (fmt, clippy, test) exists.

### Established Patterns
- Platform code behind `*.web.ts` / `*.native.ts` / `*.d.ts` triples (e.g. `persistence`, `installState`).
- Taps update the screen first and write through a per-part queue (`app/src/sorting/writeQueue.ts`,
  `queueRegistry.ts`); a merge must respect pending writes (D-14).
- Offline ends a download run at once with no backoff; offline is never an error.
- Timestamps are ISO-8601 UTC strings compared lexicographically.
- Plain string comparison (no `localeCompare`) for orderings that must match across devices.
- Deploy: GHCR images + infra dispatch (`deploy/dispatch.sh`), `deploy/check.sh` for live checks.

### Integration Points
- Settings screen `app/src/app/(tabs)/settings.tsx` (sync section, switch, key, QR, status).
- Sets screen `app/src/app/(tabs)/index.tsx` / `SetsList.tsx` (empty-state key offer D-04, action-needed errors D-13).
- App start / `OfflineStartup.tsx` (sync on start), `visibilitychange` (keepalive push), `online` event.
- Sorting store `app/src/sorting/store.ts` and `history.ts` (live merge into the open set D-14, history entry D-15,
  undo rework D-16/D-17), `piles.ts` (sort orders D-18), `PartTile.tsx` (modal D-19).
- nginx `deploy/web/nginx.conf` access log must not record `Authorization`; `/api` gets its own Traefik router.

</code_context>

<specifics>
## Specific Ideas

- Empty Sets screen wording: "Using Rummage on another device? Enter your sync key".
- Unknown key message: "No saved progress for this key. Check it and try again."
- New-key dialog: shows the current key with Copy, "You'll need this key to get back to the old progress."
- History summary entry: "Synced from another device".
- Device verification: restore on a freshly installed app, and iPhone → iPad sync (SYNC-12).

</specifics>

<deferred>
## Deferred Ideas

None. The discussion stayed within the phase scope (the three folded todos were the user's explicit choice).

</deferred>

---

*Phase: 06-sync*
*Context gathered: 2026-12-02*
