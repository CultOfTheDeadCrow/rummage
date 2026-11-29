# Phase 3: Sorting Screen - Pattern Map

**Mapped:** 2026-11-29
**Files analyzed:** 33 (new and modified)
**Analogs found:** 29 / 33 (all analog paths verified git-tracked under `app/`)

All paths below are relative to `/home/reset/Coding/rummage/app/`.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `src/data/repositories.ts` (mod: `applyChange`, `listChanges`, `setCurrentPile`, `ui.get/setHideFound`, `catalog.get/put`) | repository interface | CRUD | itself (`ProgressRepository.setFound` doc style) | exact |
| `src/data/types.ts` (mod: `SetRecord.piles`, `ChangeEntry`, catalog types) | model | CRUD | itself | exact |
| `src/data/fromSetFile.ts` (mod: `toSetRecord` builds `piles`) | utility | transform | itself | exact |
| `src/data/engines/dexie/schema.ts` (mod: v2 entry, `upgrade?`) | config / migration | batch | itself (append-only list) | exact |
| `src/data/engines/dexie/DexieEngine.ts` (mod) | service | CRUD, transactional | `progress.setFound` in the same file | exact |
| `src/data/memory/MemoryRepositories.ts` (mod) | service | CRUD | `progress.setFound` in the same file | exact |
| `src/data/contract/cases.ts` (mod: new cases) | test | CRUD | existing `subsetCases` / `fullCases` | exact |
| `src/data/engines/dexie/__tests__/DexieEngine.test.ts` (mod: v1 to v2 upgrade) | test | batch | test "keeps a stored set intact when a later version adds a store" (line 110) | exact |
| `src/sorting/flatten.ts` | utility | transform | none in app; `src/catalog/searchIndex.ts` (pure fn style) | partial |
| `src/sorting/piles.ts` | utility | transform | `src/format.ts` (pure fn) | partial |
| `src/sorting/store.ts` | store | event-driven | none (`RepositoriesProvider.tsx` for context style) | no analog |
| `src/sorting/writeQueue.ts` | utility | event-driven | `guarded()` single-flight in `DexieEngine.ts` | partial |
| `src/sorting/history.ts` | utility | transform | `src/format.ts` | partial |
| `src/sorting/useSortingSet.ts` | hook | request-response | effect in `src/app/set/[setNum].tsx` | role-match |
| `src/sorting/__tests__/{flatten,piles,store,history}.test.ts` | test | transform | `src/theme/__tests__/theme.test.ts`, `src/catalog/__tests__/catalog.test.ts` | role-match |
| `src/app/set/[setNum].tsx` (mod: replace placeholder) | screen | request-response | itself | exact |
| `src/components/SetCard.tsx` (mod: state line D-16) | component | request-response | itself | exact |
| `src/components/PrimaryButton.tsx` (mod: variants) | component | request-response | itself | exact |
| `src/components/ProgressRing.tsx` (mod: aria-valuenow, `ringValue`) | component | request-response | itself | exact |
| `src/components/SortingHeader.tsx` | component | request-response | `BackButton.tsx` + `SetCard.tsx` | role-match |
| `src/components/PileRail.tsx`, `PileChip.tsx` | component | request-response | `SetCard.tsx` (Pressable + ring) | role-match |
| `src/components/SortingGrid.tsx` | component | streaming (virtualised) | `SetsList.tsx` | role-match |
| `src/components/PartTile.tsx`, `Stepper.tsx` | component | event-driven | `PrimaryButton.tsx` (Pressable, 44 px) | role-match |
| `src/components/PartImage.tsx` | component | file-I/O | none | no analog |
| `src/components/SwitchRow.tsx`, `FooterBar.tsx`, `Banner.tsx` | component | request-response | `PrimaryButton.tsx` | role-match |
| `src/components/RecentChangesSheet.tsx` | component | request-response | none (no modal yet) | no analog |
| `src/components/WebGlobalStyles.web.tsx` + `.native.tsx` (null) | component | config | `src/data/createRepositories.web.ts` / `.native.ts` split | role-match |
| `src/theme/tokens.ts` (mod: `sorting`, `type.ringValue`, `swatchEdge`) | config | transform | itself | exact |
| `src/catalog/guards.ts` (mod: `checkFamilies`, `checkCategories`) + `fetchJson` use | utility | request-response | itself and `fetchSetFile.ts` | exact |
| `src/components/__tests__/components.test.tsx` (mod) | test | request-response | itself | exact |
| `e2e/sorting.spec.ts` | test | e2e | `e2e/sets-list.spec.ts` | exact |
| `e2e/sets-list.spec.ts` (mod: header text assertion) | test | e2e | itself | exact |
| `e2e/perf-guard.spec.ts` (mod) | test | e2e | itself | exact |

## Pattern Assignments

### `src/data/repositories.ts` (interface additions)

**Analog:** same file, lines 22-42. Every method has a doc comment stating clamping, no-op, null and rejection behaviour; the contract cases mirror those sentences.

```typescript
export interface ProgressRepository {
  /** Stores a found count: fractions are truncated, then the value is clamped to 0..required. In the
   * same write the set's partsFound moves by the delta and its updatedAt becomes nowIso. A count
   * equal to the stored one changes nothing (updatedAt stays). Returns the stored value, or null
   * (changing nothing) when the part does not exist. Rejects with a RangeError, storing nothing,
   * when `found` is not a finite number. */
  setFound(setNum, partNum, colorId, found, nowIso): Promise<number | null>;
}
```

Add `applyChange` (count, `partsFound`, `piles`, history entry, prune to 10, all in one tx) the same way. Keep `setFound` for the spike bench (`src/spike/bench.ts` lines 112 and 141 call it). `Repositories` (line 51) gains the new groups; `createDexieRepositories` (DexieEngine.ts last function) must return them too.

### `src/data/engines/dexie/schema.ts` (v2)

**Analog:** same file, lines 10-24. Never edit the v1 entry.

```typescript
export interface DexieVersion { version: number; stores: Record<string, string>; }
export const DEXIE_VERSIONS: DexieVersion[] = [
  { version: 1, stores: { sets: 'setNum', set_parts: '[setNum+partNum+colorId],setNum', ui_state: 'setNum', sync_state: 'id' } },
];
export function applyVersions(db: Dexie, versions: DexieVersion[]): void {
  for (const { version, stores } of versions) { db.version(version).stores(stores); }
}
```

Add `upgrade?: (tx: Transaction) => Promise<void>` to the interface, chain `.upgrade` in `applyVersions`, and append `{ version: 2, stores: { change_log: '++id,setNum', catalog: 'key' }, upgrade }`. The upgrade backfills `piles`, awaiting reads (see RESEARCH Pitfall on `modify`). `ui_state` already exists in v1, so no store change for `hideFound`.

### `src/data/engines/dexie/DexieEngine.ts` (applyChange etc.)

**Analog:** `progress.setFound`, lines 120-140. Copy: validate before storage, wrap in `guarded()`, one `db.transaction('rw', ...)` listing every table touched.

```typescript
setFound: (setNum, partNum, colorId, found, nowIso) => {
  if (!Number.isFinite(found)) {
    return Promise.reject(new RangeError(`setFound: ${found} is not a finite count`));
  }
  return guarded(() =>
    db.transaction('rw', db.set_parts, db.sets, async () => {
      const part = await db.set_parts.get([setNum, partNum, colorId]);
      if (!part) return null;
      const next = Math.max(0, Math.min(part.required, Math.trunc(found)));
      if (next === part.found) return next;
      await db.set_parts.update([setNum, partNum, colorId], { found: next });
      await db.sets.where('setNum').equals(setNum).modify((s) => {
        s.partsFound += next - part.found; s.updatedAt = nowIso; });
      return next;
    }),
  );
},
```

Also: class fields for new tables (lines 18-23: `ui_state!: Table<...>` pattern; add `change_log`, `catalog`); the engine returns an object literal of groups (line 78 onward); every call must go through `guarded()` (CR-01: concurrent writes use the single-flight reopen, lines 60-82). Syncstate `update` (lines 154-162) is the get-merge-put pattern to copy for `ui` / `catalog`.

### `src/data/memory/MemoryRepositories.ts`

**Analog:** `progress.setFound`, lines 70-86: same clamp, same no-op, same `RangeError`, mutate the in-memory rows, return copies (`{ ...s }`). Keep behaviour identical to Dexie so one contract suite passes both.

### `src/data/contract/cases.ts` (new cases)

**Analog:** lines 98-160. Framework-free (no Jest, no Node APIs), use `check` / `checkEqual` (lines 21-30), fixture builders `part()` / `file()` (lines 32-58), timestamps `T1..T3`. Case shape:

```typescript
{
  name: 'addSet twice gives added then already-present and keeps found counts',
  async run({ sets, progress }) { checkEqual(await progress.setFound('TEST1-1', '10', 1, 2, T2), 2, 'setFound'); ... },
},
```

Types: cases use `SubsetTarget` (line 11) or full `Repositories`; new cases need the full target, so add to `fullCases`. `describeRepositoryContract.ts` iterates `allCases` automatically for memory and Dexie. Cases to add: applyChange (count, `partsFound`, per-family totals, entry, prune to 10, unchanged count writes nothing), undo clamping, `currentPile`, `hideFound`, catalog get/put. Fixture note: `part()` hard-codes `familyId: 'whites'`; add an optional family parameter for multi-pile cases.

### `src/data/engines/dexie/__tests__/DexieEngine.test.ts` (upgrade test)

**Analog:** lines 110-135 (hand-made v1 database via `applyVersions(v1, [DEXIE_VERSIONS[0]])`, then reopen with `[...DEXIE_VERSIONS, v2]`). Imports (lines 1-8): `fake-indexeddb/auto`, `Dexie`, contract helpers, `createDexieEngine`, `applyVersions, DEXIE_VERSIONS`. The "numbers ascending" test at line 146 keeps working.

### `src/sorting/*.ts` (pure logic)

**Analog:** style from `src/format.ts` (plain exported functions, no React, plain code-unit comparison as in `MemoryRepositories.ts` lines 9-13):

```typescript
function compare<T extends string | number>(a: T, b: T): number { return a < b ? -1 : a > b ? 1 : 0; }
```

Use this comparator style for category then `sizeKey` (null last) then natural `partNum`. `flatten(parts, columns, hideFound, pendingIds)` signature and required cases are in RESEARCH lines 391-418. Tests go in `src/sorting/__tests__/` and run under the existing `jest-expo` preset (see `src/theme/__tests__/theme.test.ts`).

### `src/sorting/writeQueue.ts`

**Analog (concept):** `guarded()` / `reopen()` single-flight in `DexieEngine.ts` lines 60-82: a shared promise plus a `generation` counter so concurrent failures do not stomp each other. The per-part serial queue chains each part's writes on a promise (`tail = tail.then(op)`), reverts to the last stored value on failure (D-02), and retry replays in order.

### `src/sorting/store.ts`, `useSortingSet.ts`

No store analog exists (`useSyncExternalStore` is new here). For hook and loading style copy the effect in `src/app/set/[setNum].tsx` lines 29-53: cancelled flag, tagged result `{ setNum, ... }` so a result for another set counts as loading, `console.warn` on failure, error distinguished from "not on this device".

```typescript
useEffect(() => {
  if (setNum === null) return;
  let cancelled = false;
  sets.getSet(setNum).then(
    (set) => { if (!cancelled) setResult({ setNum, set }); },
    (e: unknown) => { console.warn('Could not load the set:', e);
      if (!cancelled) setResult({ setNum, set: null, error: true }); });
  return () => { cancelled = true; };
}, [sets, setNum]);
```

### `src/app/set/[setNum].tsx` (replace placeholder)

**Analog:** itself. Keep: imports (lines 1-12), `useRepositories()`, `isValidSetNum` param parsing (lines 24-27), the three states (pending shows only Back; `missing` and `failed` messages lines 69-79), container (lines 58-67: `paddingTop: Math.max(HEADER_TOP, insets.top + space.l)`, `paddingBottom: insets.bottom`, `layout.contentMax` centred column). The new screen reuses `BackButton` and `HEADER_TOP`. Note the sorting layout needs a wider column on iPad (side rail, D-19), so `contentMax` 640 is only for the narrow case. The exact "Not on this device" and "Couldn't read this set. Your data is not deleted..." strings are asserted by e2e; keep them.

### `src/components/SetCard.tsx` (live state line)

**Analog:** itself, lines 46-50 (the `Not started` conditional `AppText variant="meta" color="textMuted"`). Replace it with the D-16 lines ("Sorting <pile> · N left", "Ready to build") using `set.piles` and `set.currentPile` via `piles.ts`. Accessibility label at line 25 (`${set.name}, ${set.setNum}, ${percent} percent found`) gains the state line; `components.test.tsx` builds that label exactly and must change in the same plan. `makeSet()` (test lines 14-29) needs `piles`.

### `src/components/PrimaryButton.tsx` (variants)

**Analog:** itself, lines 15-46. Add `variant?: 'primary' | 'secondary'`; secondary uses `color.surfaceRaised` with `color.text`, no amber. Keep: `accessibilityRole="button"`, `accessibilityLabel`, `accessibilityState={{ disabled }}`, `minHeight: size.touch`, `radius.control`, pressed `opacity: 0.85`. Text style `fontFamily('body', 600)`.

### `src/components/ProgressRing.tsx` (a11y fix)

**Analog:** itself, lines 28-36. The wrapper uses RN `accessibilityValue={{ min: 0, max: 100, now: percent }}`, which RN-web drops (RESEARCH: use `aria-*`). Add `aria-valuenow={percent}`, `aria-valuemin`, `aria-valuemax` alongside; keep `accessibilityLabel` and the always-visible percent text (never colour alone). Replace the inline `fontSize` at line 66 with `type.ringValue`.

### Components new (`PartTile`, `Stepper`, `PileChip`, `FooterBar`, `Banner`, `SwitchRow`, `SortingHeader`)

**Analog:** `SetCard.tsx` lines 1-10 and 23-35 (imports and the Pressable) and `PrimaryButton.tsx`. Conventions to copy:
- Imports: `react-native` first, blank line, relative imports (`../theme/ThemeProvider`, `./AppText`).
- Colours, spacing and radii only through `useTheme()` (`const { color, radius, space, size } = useTheme();`). No hex literals in `src` outside `src/theme` (ESLint).
- Pressable: `accessibilityRole`, `accessibilityLabel`, `minHeight: size.touch` and `minWidth` for 44x44 targets, `style={({ pressed }) => ({...})}`.
- Text only through `AppText variant=... color=...`.
- Icons only through `Icon.tsx` (deep imports of lucide, see its header).
- Selected or disabled state via `accessibilityState` plus RN-web `aria-pressed` / `aria-checked` / `role="switch"` (RESEARCH: RNW drops several RN accessibility props, so use `aria-*`).
- Platform split: any web-only code goes in `*.web.tsx` with a `*.native.tsx` twin (pattern: `src/data/createRepositories.web.ts` / `.native.ts` / `.d.ts`; `src/spike/browser.*`).

### `src/components/SortingGrid.tsx`

**Analog:** `src/components/SetsList.tsx` (list container, 32 lines; read before writing). Use RN `FlatList` with `initialNumToRender={8}`, `windowSize={7}`, stable `keyExtractor`, stable `renderItem` (RESEARCH Pattern 1, lines 217-270). Tiles read counts from the store by key, never from local state.

### `src/theme/tokens.ts`

**Analog:** itself, `type` (lines 38-50, each entry `{ family, size, weight }`), `size` (lines 74-80), `layout` (line 83), `darkTheme` (lines 85-92). Add `ringValue` type entry, a `sorting` export (grid constants, rail breakpoint), `swatchEdge`; extend `darkTheme` if the components read it via `useTheme()`. `AppText` reads `theme.type[variant]`, so a new type entry is picked up automatically (and `'letterSpacing' in t` handles optional fields; add `lineHeight` handling there for the multi-line item).

### `src/catalog/guards.ts` / `fetchJson.ts`

**Analog:** same files plus `fetchSetFile.ts` (guard then typed return). New `checkFamilies` / `checkCategories` follow the existing `check*` shape; all network JSON goes through `fetchJson` and is guarded, never trusted.

### `e2e/sorting.spec.ts`

**Analog:** `e2e/sets-list.spec.ts`: helper `addRacingLeopard(page)` (lines 3-7), `page.getByRole('button', { name: ... })`, `getByText(..., { exact: true })`, `.filter({ visible: true })` for duplicate tab/stack text (line 31). For the big pile use `routeSynthetic1500(page)` from `e2e/synthetic.ts` and the guard style in `e2e/perf-guard.spec.ts` (limits at twice device budgets, lines 3-9). Update `sets-list.spec.ts` line ~31 (`1403-1 · 3 parts` on the set screen becomes the new header text; Back is labelled `Back to sets`).

## Shared Patterns

### Storage access only via Repositories
**Source:** `src/data/RepositoriesProvider.tsx` (`useRepositories()`), `src/app/set/[setNum].tsx` line 22. **Apply to:** all sorting hooks and screens. ESLint bans `dexie` imports outside `src/data/engines` and `src/spike`.

### Every storage change has a contract case
**Source:** `src/data/contract/cases.ts`. **Apply to:** every new repository method; runs against memory, Dexie in Jest, Dexie in browser (`/spike` page, `e2e/spike.spec.ts`).

### Connection loss recovery
**Source:** `DexieEngine.ts` `guarded()` lines 66-82. **Apply to:** every new Dexie method, no exceptions (CR-01).

### Theme access
**Source:** `SetCard.tsx` line 18 and `AppText.tsx`. **Apply to:** all components. Never import palette values directly; no hex outside `src/theme`.

### Never colour alone
**Source:** `ProgressRing.tsx` (percent text plus label). **Apply to:** tile "All found", pile chips, switch, banner: text or icon always accompanies colour; colour names always shown.

### Screen load states
**Source:** `src/app/set/[setNum].tsx` lines 29-57. **Apply to:** sorting screen and any new data hook (cancelled flag, tagged results, error is not "missing").

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `src/sorting/store.ts` | store | event-driven | No external store or `useSyncExternalStore` use exists; follow RESEARCH Pattern (per-key subscribe) |
| `src/components/PartImage.tsx` | component | file-I/O | No image component yet; follow UI-SPEC and D-17/D-18, dev flag pattern `EXPO_PUBLIC_SPIKE` in `src/app/spike.tsx:12` |
| `src/components/RecentChangesSheet.tsx` | component | request-response | No modal or sheet yet; follow UI-SPEC |
| `src/sorting/writeQueue.ts` | utility | event-driven | Only a conceptual analog (`guarded`) |

## Metadata

**Analog search scope:** `app/src/{data,components,app,theme,catalog,spike}`, `app/e2e`
**Files scanned:** about 25 read in full or in part
**Pattern extraction date:** 2026-11-29
