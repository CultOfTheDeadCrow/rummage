# Phase 6: Sync - Pattern Map

**Mapped:** 2026-12-02
**Files analyzed:** ~45 (new and modified, from RESEARCH "Recommended Project Structure" and CONTEXT integration points)
**Analogs found:** 40 / 45 (all paths verified git-tracked)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `server/Cargo.toml` (members += sync) | config | n/a | itself (`members = ["pipeline"]`) | exact |
| `server/sync/Cargo.toml` | config | n/a | `server/pipeline/Cargo.toml` | exact |
| `server/sync/src/{main,lib,config}.rs` | entrypoint/config | request-response | `server/pipeline/src/{main,lib,cli}.rs` | role |
| `server/sync/src/error.rs` / `api.rs` error mapping | utility | request-response | `server/pipeline/src/error.rs` (thiserror enum) | role |
| `server/sync/src/{doc,merge,keyauth,store,limits,jobs}.rs` | service | CRUD/transform | none in Rust (pipeline is batch CSV) | no analog |
| `server/sync/tests/{api,jobs,merge_fixtures}.rs` | test | request-response | `server/pipeline/tests/build_cli.rs` (integration style, tempfile) | role |
| `server/sync/tests/fixtures/merge/*.json` | test fixture | transform | `server/pipeline/tests/fixtures/` | role |
| `deploy/sync/Dockerfile` | config | n/a | `deploy/web/Dockerfile` | role |
| `deploy/smoke.sh`, `deploy/check.sh` (modify) | script | n/a | themselves | exact |
| `.github/workflows/{ci,deploy,promote}.yml` (modify) | config | n/a | themselves (ci.yml MSRV job lines 47-62) | exact |
| `app/src/sync/key.ts` | utility | transform | `app/src/catalog/setNum.ts` (pure normalise/validate) | role |
| `app/src/sync/document.ts` | utility | transform | `app/src/data/fromSetFile.ts` | role |
| `app/src/sync/merge.ts` | utility | transform | `app/src/sorting/history.ts` (pure, unit-tested), `app/src/data/changes.ts` | role |
| `app/src/sync/api.ts` | service | request-response | `app/src/catalog/fetchJson.ts` / `fetchSetFile.ts` | role |
| `app/src/sync/syncEngine.ts` | service | event-driven | `app/src/offline/offlineDownloads.ts` (`createOfflineDownloads` with injected parts, singleton getter) | role |
| `app/src/sync/scheduler.ts` | utility | event-driven | `app/src/offline/offlineStore.ts` (injectable `now`/`schedule`) | role |
| `app/src/sync/syncStore.ts`, `restoreStore.ts` | store | pub-sub | `app/src/offline/offlineStore.ts` | exact |
| `app/src/sync/triggers.{d,web,native}.ts`, `clipboard.{d,web,native}.ts` | utility | event-driven | `app/src/offline/persistence.{d,web,native}.ts` | exact |
| `app/src/sync/qr.ts` | utility | transform | none (wraps qrcode-generator) | no analog |
| `app/src/sync/__tests__/*` | test | n/a | `app/src/offline/__tests__/offlineStore.test.ts` | exact |
| `app/src/offline/OfflineStartup.tsx` (modify: sync start) | provider | event-driven | itself | exact |
| `app/src/data/{repositories,types}.ts`, `engines/dexie/DexieEngine.ts`, `memory/MemoryRepositories.ts`, `contract/cases.ts` (modify) | model/repo | CRUD | themselves (`syncState`, `ui` blocks) | exact |
| `app/src/app/sync-key.tsx`, `components/{SyncCard,SyncStatusLine,SyncKeyBox,QrCode,SyncNotice,KeyOffer}.tsx` | component | request-response | `app/src/app/(tabs)/settings.tsx` (StorageRow), `SwitchRow.tsx`, `Banner.tsx` | role |
| `app/src/components/PartDetailModal.tsx` | component | request-response | `app/src/components/ConfirmDialog.tsx` (Modal + focus) | role |
| `app/src/app/(tabs)/settings.tsx`, `index.tsx`, `components/SetsList.tsx` (modify) | component | request-response | themselves | exact |
| `app/src/sorting/{history,piles,store,writeQueue,queueRegistry}.ts` (modify) | service | CRUD | themselves | exact |
| `app/src/components/{PartTile,RecentChangesSheet}.tsx` (modify) | component | request-response | themselves | exact |

## Pattern Assignments

### `server/sync/Cargo.toml` (config)
**Analog:** `server/pipeline/Cargo.toml` lines 1-22.
```toml
[package]
name = "rummage-pipeline"
version = "0.1.0"
edition = "2024"
rust-version = "1.85"      # sync uses "1.89" per RESEARCH
publish = false
[[bin]]
name = "pipeline"
path = "src/main.rs"
[dependencies]
serde = { version = "1.0", features = ["derive"] }
thiserror = "2"
[dev-dependencies]
tempfile = "3"
```
Add `members = ["pipeline", "sync"]` to `server/Cargo.toml` (currently `members = ["pipeline"]`, resolver "3"). Reuse serde/serde_json/thiserror/tempfile versions. Edition 2024.

**CI:** `.github/workflows/ci.yml` line 62 is `cargo +1.85 check --workspace --all-targets --locked`. Change to `-p rummage-pipeline` (D-22, Pitfall 1). Fmt/clippy/test (lines 41-45) already run `--workspace`, so they pick up sync with no change.

### `server/sync/src/error.rs` and api error mapping (utility)
**Analog:** `server/pipeline/src/error.rs` lines 1-30: one `#[derive(Debug, Error)]` enum with `#[error("...")]` messages via `thiserror`. For sync, map variants to `(StatusCode, {"error": code})` in `api.rs`. Messages must never contain the key (Pitfall 12).

### `server/sync/tests/*.rs` (test)
**Analog:** `server/pipeline/tests/build_cli.rs` lines 1-40: integration test with `tempfile` dirs, helper fns (`run`, `build`, `names_in`). Copy the helper-first layout. For API tests use `tower::ServiceExt::oneshot` against `router(AppState)` as RESEARCH Pattern 3 says; no CLI binary is spawned.

### `deploy/sync/Dockerfile` (config)
**Analog:** `deploy/web/Dockerfile`: header comment with the build command and context (repo root), multi-stage build, `LABEL org.opencontainers.image.source="https://github.com/CultOfTheDeadCrow/rummage"` plus `org.opencontainers.image.title`, a writable volume dir created with `chown`. Copy the label and comment style; stage 1 is the Rust build (bundled SQLite needs a C compiler, Pitfall 13), final stage minimal, non-root user, `/data` volume.

### `app/src/sync/syncStore.ts`, `restoreStore.ts` (store, pub-sub)
**Analog:** `app/src/offline/offlineStore.ts`.
```typescript
import { useSyncExternalStore } from 'react';
export interface OfflineStoreOptions { now(): number; schedule(fn: () => void, ms: number): () => void; throttleMs?: number; }
export interface OfflineStore {
  publish(setNum: string, status: SetDownloadStatus | null): void;
  subscribe(cb: () => void): () => void;
  /** The same object until the status changes */
  get(setNum: string): SetDownloadStatus | null;
}
export function createOfflineStore(options) { const statuses = new Map(); const listeners = new Set<() => void>(); const notify = () => listeners.forEach((cb) => cb()); ... }
```
Factory with injected clock/scheduler, stable object identity until change, `useSyncExternalStore` hook. `restoreStore` mirrors per-setNum publish/get. Test it like `app/src/offline/__tests__/offlineStore.test.ts` lines 1-40 (fake clock, `scheduled` list, `advance(ms)`); reuse that harness for `scheduler.ts` (debounce 5 s, 30 s max wait, D-21).

### `app/src/sync/triggers.*`, `clipboard.*` (platform triples)
**Analog:** `app/src/offline/persistence.{d,web,native}.ts`.
```typescript
// persistence.d.ts
export declare function requestPersistentStorage(): Promise<StorageProtection>;
// persistence.web.ts
function storageApi() { return typeof navigator === 'undefined' ? undefined : navigator.storage; }
let requested: Promise<StorageProtection> | null = null;
// persistence.native.ts
export async function requestPersistentStorage() { return 'unknown'; }
```
Header comment names the seam; web file guards `typeof navigator === 'undefined'`; native is a safe no-op that never rejects. `triggers.web.ts` subscribes to `visibilitychange` and `online`, returns an unsubscribe.

### `app/src/sync/syncEngine.ts` (service, event-driven)
**Analog:** `app/src/offline/offlineDownloads.ts`: `createOfflineDownloads(inject: OfflineDownloadsParts = {})` (line 112) with injectable parts for tests, module singleton `getOfflineDownloads()` (line 210), `attachImageRepository(images)` (line 64), `startOfflineBootstrap(repositories)` (line 218). Restored sets are handed to `getOfflineDownloads()` (D-12, reuse its concurrency). Offline ends a run at once with no backoff and is never an error.

**Pending-write drain (D-14):** `app/src/sorting/queueRegistry.ts` lines 1-79 already has `registerQueue`, `trackWrite`, `retryAll`, `freezeWrites`, and a `drainAll` (see below line 60). Call `drainAll()` before applying a merge; extend this module rather than creating a second registry.

### `app/src/sync/api.ts` (service, request-response)
**Analog:** `app/src/catalog/fetchJson.ts` and `fetchSetFile.ts` plus `guards.ts` (runtime guards for server replies). Copy: fetch wrapper, validate shape with guards, typed failure classes. Differences: key goes only in the `Authorization: Bearer` header, `cache: 'no-store'` (Pitfall 6), never logged.

### `app/src/sync/key.ts`, `document.ts`, `merge.ts` (pure utilities)
**Analogs:** `app/src/catalog/setNum.ts` (pure clean/validate), `app/src/data/fromSetFile.ts` (record conversion), `app/src/sorting/history.ts` (pure functions, constants at top, unit-tested; clamp style `Math.max(0, Math.min(required, currentFound + delta))` line 54). Compare strings with `<`/`>` only, never `localeCompare` and never `Date` (D-18, Pitfall 8), as in `DexieEngine.ts` `bySetListOrder`:
```typescript
if (a.addedAt !== b.addedAt) return a.addedAt < b.addedAt ? 1 : -1;
return a.setNum < b.setNum ? -1 : 1;
```
`merge.ts` and `server/sync/src/merge.rs` must pass the same `server/sync/tests/fixtures/merge/*.json`.

### Data layer (modify) `repositories.ts`, `types.ts`, `DexieEngine.ts`, `MemoryRepositories.ts`, `contract/cases.ts`
**Analog:** the `syncState` block. Interface (`repositories.ts` lines 101-107): `get(): Promise<SyncState>`, `update(patch)`. Dexie (lines 286-300):
```typescript
syncState: {
  get: () => guarded(async () => { const row = await db.sync_state.get(SYNC_ROW_ID); return row ? toSyncState(row) : { ...EMPTY_SYNC }; }),
  update: (patch) => guarded(() => db.transaction('rw', db.sync_state, async () => {
    const row = await db.sync_state.get(SYNC_ROW_ID);
    const next: SyncState = { ...(row ? toSyncState(row) : EMPTY_SYNC), ...patch };
    await db.sync_state.put({ id: SYNC_ROW_ID, ...next }); return next; })),
},
```
Pitfall 10: `toSyncState` (line 62) copies only three fields, so any new `SyncState` field (e.g. sync-enabled flag) must be added to `toSyncState`, `EMPTY_SYNC` (line 22), and the memory engine, or it is silently dropped.
- Per-set pile sort (D-18): extend `UiStateRepository` (`getHideFound`/`setHideFound`, lines 117-126) with the same pair for sort order; do not touch the set row's `updatedAt` (doc comment line 123).
- Undo rework (D-16): `applyChange` (lines 89-95, Dexie line 239) already takes an undo delta; add deleting the original entry in the same transaction. `listChanges` (Dexie ~ line 280, `where('setNum').equals(...).reverse().limit(HISTORY_LIMIT)`) gets an offset/limit for "Show older" (D-17).
- Every new method gets a case in `contract/cases.ts` (`ContractCase<T> = { name, run(target) }`, helpers `check`, `checkEqual`, timestamps T1..T3) and runs for both engines through `describeRepositoryContract`.

### Sorting (modify) `history.ts`, `piles.ts`, `store.ts`
- `history.ts` `entryText` (lines 18-23): add a "Synced from another device" kind (D-15, no undo; `undoChange` lines 48-56 must treat it as not undoable). Hide stored 'undo' entries (D-16).
- `piles.ts` ordering: add four comparators with plain comparison (D-18).
- `store.ts`: subscribe the open set to the sync revision and reload counts after drain (D-14, Pitfall 14).

### `OfflineStartup.tsx` (modify)
**Analog:** itself, lines 13-35. Follow the two-effect shape: effect keyed `[repositories]`, StrictMode-safe (Pitfall 9: two start effects must not generate two keys, so use a module-level single-flight promise as in `persistence.web.ts` `requested`). Delayed start uses `setTimeout` with cleanup, lines 29-32.

### Settings UI (modify `settings.tsx`; new `SyncCard.tsx`, `SyncKeyBox.tsx`, `SyncStatusLine.tsx`)
**Analog:** `settings.tsx` `StorageRow` lines 23-66: `useFocusEffect` with a `cancelled` flag, `accessible role="group"` with a composed `accessibilityLabel`, row `minHeight: 44`, `AppText variant="body"` / `variant="meta" color="textMuted"`, theme via `useTheme()` (`space`, `color`). Status never by colour alone (include text). New Storage-used and Data-version rows (D-20) copy this row shape. Sync on/off switch uses `SwitchRow` (`label`, `value`, `onChange`; role switch, min 44). Subscribe via `syncStore` hook, not focus reload (Pitfall 14). Pure copy helpers go in a separate file like `storageStatus.ts` (`storageRowCopy`) so wording is unit-tested.

### `PartDetailModal.tsx`, new-key confirm dialog (components)
**Analog:** `ConfirmDialog.tsx` lines 1-25: React Native `Modal`, `ScrollView`, `useReducedMotion`, `focusNodeWhenReady` from `focusNode.ts`, `PrimaryButton`, props `visible/title/body/confirmLabel/busy/error/onCancel/onConfirm`. The D-09 dialog needs the key and a Copy button; extend `body` to accept a node or compose a new dialog on the same Modal and focus handling. `PartDetailModal` reuses the Modal and focus pattern, the `PartImage` and `Stepper` components, and the existing instant write path (`PartTile.tsx`); tile body press opens it, stepper presses must not (stop propagation).

### `RecentChangesSheet.tsx` (modify)
Add "Show older" paging (10 per tap) and filter out stored `kind === 'undo'` entries (D-16, D-17); keep the existing tests in `components/__tests__/recentChanges.test.tsx`.

## Shared Patterns

### Platform split
**Source:** `app/src/offline/persistence.{d,web,native}.ts`. **Apply to:** triggers, clipboard, any browser API. Native files are safe no-ops.

### Injectable time and scheduling
**Source:** `app/src/offline/offlineStore.ts` options and its test harness. **Apply to:** scheduler, syncEngine, restoreStore. No `Date.now()` or `setTimeout` directly in testable logic.

### Plain-code-unit ordering and ISO timestamps
**Source:** `DexieEngine.ts` `bySetListOrder`, `MemoryRepositories.ts` `compare`. **Apply to:** merge.ts, pile sort, any sort shared across devices.

### Repository contract
**Source:** `app/src/data/contract/{cases.ts,describeRepositoryContract.ts}`. **Apply to:** every new repository method, on Dexie and Memory.

### Error classes, no leaked secrets
**Source:** `server/pipeline/src/error.rs` (thiserror). **Apply to:** all sync server errors; never format the Authorization header or key into messages or tracing fields.

### Write queue discipline
**Source:** `app/src/sorting/queueRegistry.ts`. **Apply to:** sync apply (drain before merge, D-14).

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `server/sync/src/{doc,merge,keyauth,store,limits,jobs}.rs` | service | CRUD/request-response | Pipeline crate is a CSV batch tool; no axum, rusqlite or governor code exists. Use RESEARCH Patterns 1-4 and Code Examples. |
| `server/sync/src/main.rs` server setup | entrypoint | request-response | Pipeline `main.rs` is a CLI; no async runtime precedent. |
| `app/src/sync/qr.ts`, `components/QrCode.tsx` | utility/component | transform | No QR or SVG-matrix code exists; use RESEARCH Pattern 8 with `react-native-svg`. |
| `app/src/sync/clipboard.web.ts` | utility | file-I/O | No clipboard code yet; follow the persistence triple shape. |

## Metadata

**Analog search scope:** `server/`, `deploy/`, `.github/workflows/`, `app/src/{offline,sorting,data,components,catalog,app}`.
**Files scanned:** tracked-file list via `git ls-files` (all analogs above are tracked source; no `.gsd` mirrors involved).
**Pattern extraction date:** 2026-12-02
