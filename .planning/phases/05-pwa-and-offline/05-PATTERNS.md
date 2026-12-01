# Phase 5: PWA and Offline - Pattern Map

**Mapped:** 2026-11-30
**Files analyzed:** 27 (new and modified)
**Analogs found:** 24 / 27

All paths are relative to `/home/reset/Coding/rummage/app/` unless they start with `deploy/` or `.planning/`. All analogs are git-tracked source (checked from `git ls-files` listing of scripts/e2e; src files are tracked app source).

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `scripts/build-sw.mjs` (new) | build script | batch | `scripts/serve-export.mjs` (ESM + `createRequire` of CJS helpers) | role-match |
| `scripts/sw-config.js` (new) | config | transform | `scripts/data-dir.js` (CJS shared helper) | role-match |
| `scripts/serve-export.mjs` (mod: `DIST_DIR`, `/img/` stub, Cache-Control) | server | request-response | itself | exact |
| `package.json` (mod: export scripts), `deploy/web/Dockerfile` (mod), `deploy/check.sh` (mod) | config | batch | existing lines (RESEARCH cites package.json:11-12, Dockerfile:18-20) | exact |
| `public/manifest.webmanifest`, `public/index.html` (mod: `id`, meta) | config | n/a | themselves | exact |
| `src/offline/cacheNames.ts` (new) | utility | n/a | none needed; mirror `scripts/sw-config.js` | no analog |
| `src/offline/imageCache.d.ts` / `.web.ts` / `.native.ts` (new) | service | file-I/O | `src/data/createRepositories.d.ts` + `.web.ts` + `.native.ts` | exact (split) |
| `src/offline/imageUrls.ts` (new) | utility | transform | `src/data/fromSetFile.ts` | role-match |
| `src/offline/imageDownloader.ts` (new) | service | streaming/batch | `src/sorting/writeQueue.ts` (injected deps, per-key promise chain, retry, listeners) | role-match |
| `src/offline/offlineStore.ts` (new) | store | pub-sub | `src/sorting/store.ts` (`SortingStore.subscribeTotals` used with `useSyncExternalStore`) | role-match |
| `src/offline/useOfflineBootstrap.ts` (new) | hook | event-driven | `src/data/RepositoriesProvider.tsx` | role-match |
| `src/offline/serviceWorker.{d,web,native}.ts` (new) | service | event-driven | `src/components/WebGlobalStyles.{d.ts,web.tsx,native.tsx}` | exact (split) |
| `src/offline/persistence.*`, `src/offline/installState.*` (new) | service | request-response | same split pattern | exact (split) |
| `src/sorting/queueRegistry.ts` (new); `src/sorting/writeQueue.ts` (mod: `idle()`) | utility | event-driven | `src/sorting/writeQueue.ts` | exact |
| `src/data/repositories.ts` (mod: `removeSet`, `ImagesRepository`) | model/interface | CRUD | itself (`SetsRepository`) | exact |
| `src/data/engines/dexie/schema.ts` (mod: version 3) | migration | CRUD | versions 1 and 2 in the same file | exact |
| `src/data/engines/dexie/DexieEngine.ts` (mod: `addSet`, `getSet`, `removeSet`, images) | service | CRUD | itself | exact |
| `src/data/memory/MemoryRepositories.ts` (mod) | service | CRUD | itself | exact |
| `src/data/contract/cases.ts` (mod: remove cases) | test | CRUD | itself | exact |
| `src/components/Banner.tsx` (mod: info tone, action) | component | request-response | itself | exact |
| `src/components/InstallBanner.tsx`, `UpdateBanner.tsx` (new) | component | event-driven | `src/components/Banner.tsx` | role-match |
| `src/components/SetCard.tsx` (mod: progress/missing line + Retry) | component | pub-sub | itself | exact |
| `src/components/SortingHeader.tsx` (mod: "..." menu) | component | request-response | itself (`onHistory` + `historyButtonRef` button) | exact |
| `src/app/add.tsx` (mod: start prefetch after `addSet`) | screen | request-response | itself, lines 100-125 | exact |
| `src/app/_layout.tsx` (mod: SW registration, bootstrap, update banner) | screen/provider | event-driven | itself | exact |
| `src/app/(tabs)/settings.tsx` (mod: Storage row) | screen | request-response | itself | exact |
| `playwright.config.ts` (mod: `pwa` project), `e2e/pwa/*.spec.ts` (new) | test | request-response | `playwright.config.ts`, `e2e/add-set.spec.ts` | role-match |

## Pattern Assignments

### Platform-split services (`serviceWorker`, `persistence`, `installState`, `imageCache`)

**Analog:** `src/data/createRepositories.d.ts` and `src/data/createRepositories.web.ts`; `src/components/WebGlobalStyles.d.ts`

The `.d.ts` is the single interface, `.web.ts` and `.native.ts` implement it, and callers import the bare name.

```typescript
// createRepositories.d.ts
import type { Repositories } from './repositories';
// The one platform-split seam for storage (APP-02): createRepositories.web.ts and
// createRepositories.native.ts implement it. Engine files carry no platform suffix.
export declare function createRepositories(): Promise<Repositories>;
```
```typescript
// WebGlobalStyles.d.ts
export declare function WebGlobalStyles(): null;   // .native.tsx renders nothing
```
Native stubs should return "unsupported" values (persistence `'unknown'`, no install banner, image store `supported: false`). Keep Cache API and `navigator` use only in `.web.ts`.

### Remove set and tombstone (`repositories.ts`, `DexieEngine.ts`, `MemoryRepositories.ts`, `cases.ts`)

**Analog:** `src/data/engines/dexie/DexieEngine.ts` lines 108-133.

Current `addSet` that must change (a tombstoned row must allow a re-add, D-08):
```typescript
getSet: (setNum) => guarded(async () => (await db.sets.get(setNum)) ?? null),   // must return null if deletedAt !== null

addSet: (file: SetFile, nowIso: string) =>
  guarded(() =>
    db.transaction('rw', db.sets, db.set_parts, async () => {
      if (await db.sets.get(file.setNum)) return 'already-present' as const;   // change: only when deletedAt === null
      await db.sets.add(toSetRecord(file, nowIso));                            // change: put() over a tombstone
      await db.set_parts.bulkAdd(toPartRecords(file));
      return 'added' as const;
    }),
  ),
```
Rules to copy: wrap every method in `guarded(...)`, use one `db.transaction('rw', ...)` over all touched tables (`sets`, `set_parts`, `change_log`, `ui_state`), single-field updates via `db.sets.update(...)`, plain code-unit comparisons (no `localeCompare`). `listSets` already filters `deletedAt === null` (line 110).
Interface docs: add the method to `SetsRepository` in `src/data/repositories.ts` (line 17 comment says remove was left for later) with a JSDoc contract in the same style (behaviour on unknown set stated). Add `ImagesRepository` (`listGone`, `markGone`, `forget`) to `Repositories`; ESLint forbids `dexie` outside `src/data/engines`.
`MemoryRepositories.ts` mirrors it: Map-based, returns copies (`copySet`), `compare()` helper.
Contract cases: in `src/data/contract/cases.ts` use `check`, `checkEqual`, `T1/T2/T3` timestamps and `file(setNum, name, parts)` / `part(...)` builders (lines 12-60); both engines run them via `describeRepositoryContract`.

### Dexie version 3 (`schema.ts`)

**Analog:** `src/data/engines/dexie/schema.ts` lines 35-52 (append-only version list).
```typescript
{
  // change_log is first written by plan 03-02 ... declared here so the phase ships exactly one new version.
  version: 2,
  stores: { change_log: '++id,setNum', catalog: 'key' },
  upgrade: backfillPiles,
},
```
Add `{ version: 3, stores: { image_gone: 'url' } }` with a comment; no upgrade function. Never edit versions 1 and 2.

### `idle()` on the write queue and `queueRegistry.ts`

**Analog:** `src/sorting/writeQueue.ts`. Per-key state is `{ tail: Promise, queued: number, dropping }` in `states` (Map), and `enqueue` chains `s.tail = s.tail.then(...)` (lines 88-131). The returned object (line 133 on) is `{ enqueue, failures, subscribeFailures, retry, subscribeStored }`.
Implement `idle()` as a loop: `await Promise.all([...states.values()].map(s => s.tail))` until every `s.queued === 0`. Add it to the `WriteQueue` interface near `retry`. Listener subscription style to copy (`subscribeFailures`):
```typescript
subscribeStored(cb) {
  storedListeners.add(cb);
  return () => { storedListeners.delete(cb); };
},
```
`queueRegistry.ts`: a module-level `Set<WriteQueue>`, `registerQueue(q): () => void` returning the unregister, `drainAll(): Promise<boolean>` that awaits `idle()` then returns `false` if any `failures().length > 0`. Call `registerQueue` where the sorting screen creates its queue (`createSorting` / `useSortingSet`; find the exact file with `grep -rn createSorting src`).

### `imageDownloader.ts` (service, batch with retry)

**Analog:** `src/sorting/writeQueue.ts` for the dependency-injected options object (`apply`, `onSettled`, `onFailed`), per-key promise chains, listener sets and a try/catch that logs `console.warn('Could not store a count:', e)` and continues. Take only the structure. Pacing, 404/429/Quota rules come from RESEARCH Pattern 3. No Jest/DOM globals in the file: inject `ImageStore`, `fetch`, clock and the `gone` repository so Jest can test it (existing tests live in `__tests__` folders next to sources).

### `offlineStore.ts` and `SetCard` progress

**Analog:** `src/components/SortingHeader.tsx` lines 36-53 for the external-store read pattern:
```typescript
function SubLine({ setNum, store }: { setNum: string; store: SortingStore }) {
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);
  const { required, found } = store.setTotals();
```
Provide `subscribe` and `getSnapshot` (per-setNum) from `offlineStore`, publish throttled to 250 ms. `SetCard.tsx` (lines 28-50) already composes `stateText(state)` and an `accessibilityLabel` built from parts; add the offline line ("Saving for offline · 142 / 380", "N images not saved for offline" + Retry) the same way and include it in the label. Use `AppText variant="meta"`; tokens come from `useTheme()` (`color`, `space`, `radius`, `size`); no hex literals outside `src/theme`.

### `Banner.tsx`, `InstallBanner.tsx`, `UpdateBanner.tsx`

**Analog:** `src/components/Banner.tsx` (whole file). Reusable bits:
```typescript
export interface BannerProps { tone: 'success' | 'danger'; title: string; body?: string; onPress?: () => void; }
...
if (onPress) {
  return (<Pressable role="button" accessibilityRole="button" aria-label={title}
    accessibilityLabel={title} aria-live={live} accessibilityLiveRegion={live} onPress={onPress} style={style}>
```
Extend `tone` with a quiet `'info'` (surface background, border, `AppText` + `Icon`) and an optional dismiss action; keep `minHeight: size.touch`, text always present (accessibility). The update banner label must match the e2e name "A new version is ready. Reload." given in RESEARCH. Icons go through `src/components/Icon.tsx` (names such as `share`, `ellipsis`, `trash-2`, `refresh-cw` must be registered there; read the file before adding).

### `settings.tsx` Storage row

**Analog:** `src/app/(tabs)/settings.tsx` lines 18-60. Copy the row exactly:
```tsx
<View style={rowStyle}>
  <AppText variant="body">Build</AppText>
  <AppText variant="body" color="textMuted">{BUILD_ID}</AppText>
</View>
<View style={{ height: 1, backgroundColor: color.border }} />
```
Insert a "Storage" row (text "Protected" / "Not protected" / "Unknown") after "Set data", then a `caption` hint line like the one below the card (`AppText variant="caption" color="textMuted"`).

### `SortingHeader.tsx` "..." menu

**Analog:** the same file: `onHistory` prop plus `historyButtonRef?: Ref<ComponentRef<typeof Pressable>>` (lines 11-21). Add `onMore`/`onRemove` props with the same optional-prop style and ref for focus return. Confirm dialog wording per D-07; counts via `formatCount` from `src/format`. Placement is in the header controls beside the ring (ring and controls never shrink).

### `add.tsx` hook point

**Analog:** `src/app/add.tsx` lines 100-122. Insert the enqueue after `await loadCatalog(catalog);` and before `close();`, fire-and-forget:
```typescript
const file = await fetchSetFile(entry.setNum);
await sets.addSet(file, new Date().toISOString());
await loadCatalog(catalog);   // never rejects
// NEW: void offline.enqueueSet(entry.setNum)  (must not await, must not throw)
close();
```
Failure copy conventions: `Couldn't ... Check your connection and try again.`

### `build-sw.mjs` and `serve-export.mjs`

**Analog:** `scripts/serve-export.mjs` lines 1-25: header comment listing env vars, `createRequire(import.meta.url)` to load CJS helpers, `fileURLToPath` for `here`, `path.resolve(here, '..', 'dist')`. Replace the hard-coded dist with `process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : ...`. `TYPES` map (lines 29-39) has no `.svg`/`.webp`; add types needed by `/img/` stubs. Use RESEARCH Pattern 1 for the `generateSW` body; shared names come from `scripts/sw-config.js` (CJS, like `scripts/data-dir.js`), tested from `scripts/__tests__/*.test.js` (see `data-middleware.test.js`).

### Playwright `pwa` project

**Analog:** `playwright.config.ts` (single `chromium` project, one `webServer`, `baseURL` 8100) and `e2e/add-set.spec.ts` (use `getByRole('button', { name: 'Add set' })`, `getByLabel('Search sets')`, `toHaveURL`). Existing project must gain `serviceWorkers: 'block'`; RESEARCH "Playwright project split" gives the config. New specs go in `e2e/pwa/` with `testIgnore: /pwa\//` on the default project.

## Shared Patterns

### Repository access only
**Source:** `src/data/repositories.ts`, `src/data/RepositoriesProvider.tsx` (`useRepositories()` as used in `add.tsx` line 41). Apply to: all UI and offline code; never import `dexie` outside `src/data/engines`.

### Theme tokens and accessibility
**Source:** `Banner.tsx` (`useTheme()` -> `color, radius, space, size`; `aria-live`; text always carries the status). Apply to: every new component.

### Error handling
**Source:** `add.tsx` try/catch with `console.warn(...)` plus a user-facing message; `writeQueue.ts` swallow-and-record. Apply to: downloader, bootstrap (never reject into the UI; never lose counts).

### Plain string compare
Use `a < b ? -1 : a > b ? 1 : 0` (see `MemoryRepositories.ts` `compare`), never `localeCompare`.

## No Analog Found

| File | Role | Reason |
|---|---|---|
| `src/offline/cacheNames.ts` | config | New constant mirror; add a Jest test that equals `scripts/sw-config.js` |
| `scripts/build-sw.mjs` runtime logic (Workbox) | build | No SW code exists; use RESEARCH Pattern 1 |
| `src/offline/serviceWorker.web.ts` logic | service | No SW registration exists; use RESEARCH Pattern 2 |

## Metadata

**Analog search scope:** `app/src/{data,sorting,components,app,app/(tabs)}`, `app/scripts`, `app/e2e`, `app/playwright.config.ts`
**Not fully read:** `deploy/web/Dockerfile`, `deploy/check.sh`, `Icon.tsx`, `store.ts`, `RepositoriesProvider.tsx`, `_layout.tsx` (planner/executor must read before editing; locations come from RESEARCH and CONTEXT)
**Pattern extraction date:** 2026-11-30
