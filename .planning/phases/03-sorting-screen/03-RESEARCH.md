# Phase 3: Sorting Screen - Research

**Researched:** 2026-11-29
**Domain:** Expo / React Native Web virtualised grid, optimistic counters on Dexie, accessibility on react-native-web, responsive layout
**Confidence:** HIGH on repo facts and the web-list measurements (run in this session, desktop Chromium only); MEDIUM on iPhone Safari behaviour (not measurable here, so it stays a device checkpoint)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Tap feel and safety**
- **D-01:** Taps are **optimistic**: the count, ring and "N to find" update on screen at once, and the Dexie write runs in the background. Writes are serialised per part so fast repeated taps add up exactly; the stored value is the source of truth.
- **D-02:** If a write fails (storage full, the database cannot reopen), the screen **reverts the count to the last stored value** and shows a non-blocking banner such as "Couldn't save, tap to retry". The screen never keeps showing a count that is not stored.
- **D-03:** **Tapping the count** ("found / required") **fills the part to required** (fill only, never resets). + and − stay single steps. The count needs an accessible role and label (e.g. "Mark all 12 <part> found").
- **D-04:** − remains the everyday undo (one tap back).

**Recent changes history (scope addition)**
- **D-05:** A **"Recent changes" sheet** on the sorting screen lists the **last 10 steps for this set** (e.g. "+1 Brick 2×4 · Red", "−1 …", "Filled 0→12 Plate 1×2 · Black"), each with an **Undo** button. User's words: "1 and a history, so one can check the history (like last 10 steps) and undo steps from there as well". — **Reversibility:** costly — adds a Dexie store in schema version 2; shipped schema versions are append-only, so removing it later still needs a new version entry.
- **D-06:** The history is **stored per set in Dexie** and survives closing the app (new store in Dexie schema version 2, added through the append-only `DEXIE_VERSIONS` list in `app/src/data/engines/dexie/schema.ts`; the memory engine and the shared contract get the same behaviour). Writing a history entry is part of the same transaction as the count change, so a count and its history entry are never out of step.
- **D-07:** Undo of any entry **applies the opposite delta, clamped to 0..required**, and is itself recorded as a new history entry. It never restores an old absolute value. History is local only; whether it syncs is not decided (Phase 6 must not assume it does).

**Completed tile movement**
- **D-08:** When a part completes, the tile shows "All found" and the `successBorder` at once, then **moves after a short pause (about 1 s after the last tap on it)**. A − within the pause cancels the move. Nothing jumps away under the finger.
- **D-09:** With "Hide found" on, a completing part uses the **same pause, then hides** (fade out); − within the pause keeps it.
- **D-10:** The grid has **category headings** (from `categories.json` names) between categories, sorted by category then `sizeKey`. Header rows are part of the flattening function (which already takes the column count as a parameter and is unit-tested at several widths).
- **D-11:** Completed parts collect in one final **"Found (N)" section** at the end of the pile, still sorted by category then size. With "Hide found" on, that section is not shown.
- **D-12:** A category heading **disappears when all its parts are found** (they all live in "Found").

**Pile memory and Hide found**
- **D-13:** "Hide found" is remembered **per set** (the spec's `ui_state` table: `setNum`, `hideFound`).
- **D-14:** The **pile last opened** (the one being viewed when leaving) is what the set reopens to, stored in the existing `SetRecord.currentPile`. If there is none, open the family with the most parts left (SORT-03).
- **D-15:** When the current pile becomes fully done, **stay on it**, show a short "<Pile> done" message and make the "Next: <pile>" button stand out. No automatic jump.
- **D-16:** The Sets card's "Sorting <pile> · N left" uses the **same remembered pile**; if that pile is done, the next pile with parts left. "Ready to build" when everything is found. (The shopping-list pill is Phase 7.)

**Images and iPad layout**
- **D-17:** Part images: a **placeholder now**. A dev-only switch serves a few local sample images so the image path (loading, sizing, error fallback) is exercised. No Rebrickable CDN hotlinking: its terms are still an open Phase 4 question, and the spike host's `COEP: require-corp` would block those images anyway.
- **D-18:** Missing or failed image (also in production later): the image area shows the **part number** large on `surfaceRaised`. The name and colour name below still identify the part.
- **D-19:** iPad landscape: the pile rail becomes a **vertical side column** once the window is wide (planner picks the breakpoint, around 1000 px), with the grid to its right. Narrower windows (portrait, split view) use the horizontal rail.

### Claude's Discretion
- Exact pause length (around 1 s), the move/fade animation, and how it respects reduced motion.
- Banner wording, placement and retry behaviour for D-02.
- The history sheet's exact presentation (bottom sheet vs modal), entry wording, and how the list virtualises; it must keep the 44×44 targets and accessible labels.
- The side-rail breakpoint and how rotation/split-view switch between rail layouts.
- FlashList versus a web virtualisation fallback behind the same list component (ROADMAP note), chosen from research.
- Resolving the deferred Phase 2 UI review items that this phase touches anyway: `PrimaryButton` primary/secondary variants (no amber on secondary or destructive actions), the 2 px amber keyboard-focus outline, `type.ringValue` token, multi-line `lineHeight`.

### Deferred Ideas (OUT OF SCOPE)
- Whether the change history syncs between devices: decide in Phase 6 (Sync).
- Shopping-list count on the Sets card: Phase 7 (already in ROADMAP).
- Real part images and how they are served (proxy vs pipeline download, Rebrickable terms): Phase 4.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| SORT-01 | One pile at a time, header with back, name, set number, parts to find, overall ring | Header/pile selection logic in `piles.ts`; ring a11y fix (aria-valuenow); store aggregates |
| SORT-02 | Pile rail chips, unfinished first, finished last, selected highlighted | `railOrder()` pure function, frozen order; chip a11y via `aria-pressed` (verified); denormalised `piles` on `SetRecord` |
| SORT-03 | Opens on last-worked pile, else family with most parts left | `SetRecord.currentPile` + `sets.setCurrentPile` repo method; `initialPile()` pure function |
| SORT-04 | Pile name, "N to find · M found", Hide found switch `role="switch"` | `aria-checked` is required on web (`accessibilityState.checked` is NOT mapped, verified); `ui_state` repo method |
| SORT-05 | Part tile with image, name, colour, number, stepper, 44x44 buttons | `PartTile` memo + store subscription; labels per UI-SPEC; `touchAction` verified |
| SORT-06 | Completed part disables +, complete border, moves to end / hides; sorted category then size | `flatten()` with `pendingIds`, move timer in store; category order decision (Open Question 1) |
| SORT-07 | Footer "N left in <pile>", shopping note, "Next: <pile>" | `nextPile()` over frozen rail order; footer subscribes to aggregates only |
| SORT-08 | Column count from window width, rotation/split view, vertical side rail on iPad landscape | `columnsFor()` formula verified against UI-SPEC table; `useWindowDimensions` is visualViewport based on web (verified in source); anchor-on-resize pattern verified in spike |
| SORT-09 | Largest pile of a 1,500-part set scrolls smoothly in Safari on a mid-range iPhone | Largest real pile is 282 distinct parts (BIGBOX-1), 190 in SYNTH1500-1; `FlatList` windowed single-column rows; device checkpoint required |
| SORT-10 | Accessible labels on steppers and rings; colour names as text; no status by colour alone | RNW prop mapping findings (aria-* props, role="heading"); copy table in UI-SPEC |
| SETS-02 | Set card shows state: pile in progress with N left, or Ready to build (shopping-list part is Phase 7) | Denormalised per-family totals on `SetRecord` kept in step inside the `applyChange` transaction; Dexie v2 `upgrade()` backfill; families lookup must be cached locally (Open Question 2) |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

Source: `/home/reset/Coding/rummage/.claude/CLAUDE.md` (project) and `~/.claude/CLAUDE.md` (graphify only; not relevant). Treated with the authority of locked decisions.

- Platform code behind `*.web.ts` / `*.native.ts` interfaces; native builds come later but code stays native-compatible.
- Performance: under 16 ms per tap write, under 300 ms to load a 1,500-part set, smooth scrolling of the largest pile in Safari on a mid-range iPhone.
- Offline: every added set works fully offline, images included (images are Phase 4/5; the families/categories lookup the sorting screen needs must also be available offline, see Open Question 2).
- Accessibility: never status by colour alone; colour names always in text; accessible labels on steppers and progress rings.
- Theme: dark mode first. Trademark: no "LEGO" in app name, icon, manifest or branding (note: the fixture set name "LEGO Express Deluxe" is data, never UI chrome).
- Dependencies: keep them few; **ask before adding large ones or anything that blocks native builds**.
- Code quality: ESLint + Prettier; CI runs lint, typecheck, Jest, export and Playwright (`.github/workflows/ci.yml`: `npm run lint`, `npm run typecheck`, `npm test`, `npm run export:test`, `npm run e2e`) [VERIFIED: .github/workflows/ci.yml `run:` lines].
- Follow GSD workflow: no direct repo edits outside a GSD command. Screens reach storage only through `Repositories` (ESLint bans `dexie` imports outside `src/data/engines` and `src/spike`).
- `config.json`: `security_enforcement: false`, `nyquist_validation: false` (the Validation Architecture section is included anyway because the orchestrator asked for it).

## Summary

The sorting screen is a data-and-state problem more than a list problem. The largest real pile in the whole generated catalogue is **282 distinct part rows** (`BIGBOX-1`, family `blacks`; the synthetic 1,500-row worst case has 190) [VERIFIED: python scan of `out/v1/sets/*.json`, this session]. A virtualised, single-column list of flattened rows (category headings and tile rows) is plenty. I built a throwaway Expo web export in the scratchpad with the exact app dependencies (Expo 58, RN-web 0.21.4, React 19.3) and ran both `@shopify/flash-list` 2.3.3 and React Native's built-in `FlatList` against a 600-part, 315-row grid in Chromium. Both work: FlashList mounted about 20 tiles (256 DOM nodes), `FlatList` with `windowSize={7}` about 68 tiles (784 DOM nodes). Resizing across five widths (390, 844, 820, 1180, 320) re-flattened to 2, 5, 4, 6, 2 columns with no errors in both. The difference is that FlashList, in 1 of 4 runs at a very fast synthetic scroll (4,800 px/s), left the viewport blank for about 150 frames before recovering; `FlatList` never blanked (0 of 4 runs). FlashList also carries open web issues (#2334 scrollbar layout loop, #2380 inverted lists) and is one more dependency. So "FlashList web support is weak" is not the finding; the finding is that it brings no benefit at this list size and a small extra risk, while the default `FlatList` is zero-dependency.

The other half of the phase is making a tap cheap and safe. The proven storage numbers (Dexie tap p95 0.9 to 1.6 ms on both devices, one 15.6 ms max outlier on the iPhone) leave room for one extra store write per tap, but the history entry, the denormalised per-pile totals and the history prune must all go inside the existing single `rw` transaction and be re-measured. The UI must not wait on any of it: counts live in a small external store that tiles subscribe to individually (verified: a tap re-rendered only the tapped tile), writes go through a per-part serial queue, and the grid's row structure only changes when a part is completed/un-completed/moved, not on every tap.

Three things in the repo are missing or in conflict and need a decision before planning is final: (1) nothing in `app/src` loads `families.json` or `categories.json` yet, and both the rail and the Sets card need them offline; (2) the UI-SPEC says categories sort A to Z by name, while Phase 1 D-11 produced a curated `sortOrder` in `categories.json` for exactly this purpose; (3) react-native-web 0.21.4 silently drops several React Native accessibility props that the UI-SPEC and the existing `ProgressRing` rely on (`accessibilityState.checked`/`selected`, `accessibilityValue`), and `accessibilityRole="header"` renders an `<h1>`. All three were verified by rendering in the scratch export.

**Primary recommendation:** Build `SortingGrid` on React Native's `FlatList` (no new dependency, `windowSize` 5 to 7) over rows from the pure `flatten()` function, keep counts in a per-key `useSyncExternalStore` store with a per-part serial write queue, add one transactional `progress.applyChange()` (count + history entry + per-pile totals + prune) in Dexie schema v2, use `aria-*` props instead of the RN accessibility props that RNW drops, and keep FlashList 2.3.x (Expo-pinned `~2.3.2`) as the pre-vetted drop-in if the on-device scroll check (SORT-09) fails.

## Architectural Responsibility Map

This is a client-only PWA (no SSR tier, no API in this phase). Tiers here: UI components, screen state (in-memory store), repository layer, storage engine.

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Row flattening, column count, rail order, next pile, initial pile | Pure functions (`app/src/sorting/*`) | — | Unit-tested at several widths (ROADMAP note); no React, no storage |
| Optimistic counts, pending-move set, aggregates | Screen state (external store) | — | Taps must update in the same frame (D-01); tiles subscribe per key |
| Serialised writes, revert on failure, retry | Screen state (write queue) | Repository | Queue per part key; the stored value returned by the repository is the truth (D-01/D-02) |
| Count + history + pile totals atomically | Storage engine (Dexie transaction) | Memory engine, contract | One `rw` transaction so count, history and totals never drift (D-06) |
| Families / categories lookup (names, swatches, order) | Repository (new `catalog` cache) | Catalog fetch | Needed offline by rail and Sets card; not stored anywhere today |
| Hide found per set, current pile | Repository (`ui_state`, `SetRecord.currentPile`) | — | D-13/D-14; both exist in schema, no repository method yet |
| Virtualised grid | UI (`SortingGrid`, RN `FlatList`) | — | Behind one component so the library can be swapped |
| Responsive columns and rail layout | UI (`useWindowDimensions`) | — | Window width, not device, decides (SORT-08) |
| Accessibility semantics | UI components | — | Must use `aria-*` props on web (verified) |
| Focus outline, `touch-action` | UI (web global style + style props) | — | `touchAction` verified emitted; outline injected once from theme |

## Standard Stack

### Core (all already installed; no new dependency in the primary recommendation)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| react-native `FlatList` | 0.88.1 (RN-web 0.21.4 on web) | Virtualised list of flattened rows | Built in, works on native later; tuned windowing verified in the scratch export |
| dexie | ^4.4.7 | Transactions for count + history + totals | Chosen in Phase 2 (`docs/storage-spike.md`); `guarded()` single-flight reopen already in the engine |
| react | 19.3.0 | `useSyncExternalStore` for per-tile subscriptions | Verified: only the tapped tile re-rendered |
| react-native-svg | 15.16.0 | Progress rings (existing `ProgressRing`) | Already used |
| lucide-react-native | ^1.83.0 | Icons `minus`, `arrow-right`, `history` by deep import | Existing `Icon.tsx` rule |
| jest-expo / jest / @testing-library/react-native | ~58.0.16 / ~30.5.2 / ^14.1.0 | Unit and component tests | Existing; 159 tests pass in ~1.7 s [VERIFIED: `npx jest --ci`, this session] |
| @playwright/test | ^1.65.1 | E2E against the web export | Existing |

[VERIFIED: app/package.json dependencies block] versions above are as declared there.

### Supporting (only if the fallback is triggered)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @shopify/flash-list | 2.3.3 (latest); Expo SDK 58 pins `~2.3.2` | Recycling list | Only if the iPhone scroll check shows blank areas or jank with `FlatList`. Ask the user first (new dependency, 850 KB unpacked, 82 KB min / 21.7 KB gzip chunk in the scratch export) |

[VERIFIED: `npm view @shopify/flash-list version` = 2.3.3; `app/node_modules/expo/bundledNativeModules.json:123` `"@shopify/flash-list": "~2.3.2"`; no postinstall script; peer deps `react`, `react-native`, `@babel/runtime` only]

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `FlatList` | `@shopify/flash-list` 2.3.x | Mounts ~3x fewer tiles (20 vs 68 in the test) but blanked once in 4 runs at 4,800 px/s; open web issues #2334, #2380; one more dependency. Same `data/renderItem/keyExtractor` shape, so a swap is small |
| `FlatList` | `@tanstack/react-virtual` in a `SortingGrid.web.tsx` | DOM-based, 65 KB unpacked, dynamic measurement; but needs a second native implementation, and the legitimacy check returned SUS (`too-new`, latest release 2026-11-22). Not recommended here |
| Per-key external store | React Context / `useState` for counts | Every tap would re-render all visible rows; fails the UI-SPEC performance contract |

**Installation:** none for the primary path. Fallback only (after asking): `cd app && npx expo install @shopify/flash-list`.

**Version verification:** `npm view @shopify/flash-list version` = 2.3.3 (modified 2026-11-18); `npm view @tanstack/react-virtual version` = 3.14.28 (modified 2026-11-22) [VERIFIED: npm registry, this session].

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| @shopify/flash-list | npm | years (v2 line since 2025) | ~3.3M/wk | github.com/Shopify/flash-list | OK | Not in the primary plan; approved as the fallback (ask first) |
| @tanstack/react-virtual | npm | years | ~42.5M/wk | github.com/TanStack/virtual | SUS (`too-new`: latest release 2026-11-22) | Not recommended; if ever used, planner must add a `checkpoint:human-verify` and pin an older 3.x |

Source: `gsd-tools query package-legitimacy check --ecosystem npm @shopify/flash-list @tanstack/react-virtual` [VERIFIED, this session]. Both names are well-known and came from the user's own ROADMAP note and the orchestrator brief, and `@shopify/flash-list` also appears in Expo's own `bundledNativeModules.json`.

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** `@tanstack/react-virtual` (not recommended anyway)

## Architecture Patterns

### System Architecture Diagram

```
                      /data/v1/families.json, categories.json  (fetch once, cached in Dexie `catalog`)
                                         |
Sets tab (SetCard) <-- sets.listSets() --+--> SetRecord { currentPile, piles[] (per-family required/found) }
                                         |
Open set ------> useSortingSet(setNum) --+--> sets.getSet, sets.loadParts, ui.getHideFound, catalog.get
                        |
                        v
               SortingStore (in memory, one per open set)
   counts: Map<partKey, found>   aggregates: per-family + set totals   pending: Set<partKey>   moved: Set<partKey>
        ^   |  subscribe(partKey)                    ^ subscribe(aggregates)
        |   v                                        |
 PartTile (memo, useSyncExternalStore)     Header ring/sub, PileChip ring/sub, Summary, FooterTitle
        |
   tap (+ / - / fill) ---> store.change(key, change)   [sync: optimistic count + aggregates + pending timer reset]
                                    |
                                    v
                       WriteQueue (one promise chain per partKey)
                                    |   progress.applyChange(...)            ok -> store.confirm(key, storedFound)
                                    v                                        fail -> store.revert(key, lastStored) + Banner(retry)
          Dexie rw tx over set_parts, sets, change_log:
            part.found <- clamp ; sets.partsFound/piles/updatedAt ; change_log.add ; prune to 10 per set
                                    |
                                    v  (completion/un-completion only)
   flatten(parts, columns, hideFound, pendingIds) --> rows --> SortingGrid (FlatList, 1 column of rows)
        ^                                                   rows: heading | tile-row(N keys) | Found heading | spacer
        |
   columnsFor(windowWidth, railOnSide, insets) <-- useWindowDimensions (RNW: visualViewport * scale)
```

### Recommended Project Structure

```
app/src/
├── sorting/                     # NEW, pure and React-light, all unit-tested
│   ├── flatten.ts               # columnsFor(), flatten(), row types, comparator
│   ├── piles.ts                 # pileSummaries, railOrder, initialPile, nextPile
│   ├── store.ts                 # SortingStore: counts, aggregates, pending/moved, subscribe(key)
│   ├── writeQueue.ts            # per-part serial queue, revert + retry bookkeeping
│   ├── history.ts               # entry wording, relative time
│   └── useSortingSet.ts         # loads set/parts/catalog/ui state, builds the store
├── components/                  # NEW per UI-SPEC: SortingHeader, PileRail, PileChip, SortingGrid,
│                                #   PartTile, PartImage, Stepper, SwitchRow, FooterBar, Banner, RecentChangesSheet
├── data/
│   ├── repositories.ts          # + progress.applyChange/listChanges, sets.setCurrentPile,
│   │                            #   ui.get/setHideFound, catalog.get/put
│   ├── engines/dexie/schema.ts  # + version 2 (change_log, catalog, upgrade backfill)
│   └── memory/MemoryRepositories.ts   # same behaviour
└── theme/tokens.ts              # + `sorting` export, type additions, swatchEdge (per UI-SPEC)
```

### Pattern 1: Single-column `FlatList` over flattened rows (SORT-08, SORT-09)

**What:** The list never sees columns. `flatten()` groups parts into rows of `columns` tiles plus heading rows; the list renders one row per item. Tile rows hold part *keys* only; each tile reads its own count from the store.
**When to use:** always (this is `SortingGrid`).
**Verified settings:** `initialNumToRender={8}`, `windowSize={7}` (the RN default is 21, which keeps about 10 screens each side mounted and defeats virtualisation on a 140-row pile), stable `keyExtractor` (`r-<first part key>` for tile rows so the key survives a re-flatten when possible).
**Example:**
```tsx
// Source: scratch spike (Expo 58 export, RNW 0.21.4), adapted. FlatList, not FlashList.
<FlatList
  ref={listRef}
  data={rows}                         // from flatten(); identity changes only on structure change
  renderItem={renderRow}              // stable useCallback; tile rows render <PartTile partKey=... />
  keyExtractor={rowKey}
  initialNumToRender={8}
  windowSize={7}
  onViewableItemsChanged={onViewable} // for the resize anchor, see Pattern 5
  viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
  onScrollToIndexFailed={onScrollToIndexFailed}
/>
```

### Pattern 2: Column count formula (SORT-08) [VERIFIED against UI-SPEC table by hand]

```ts
// UI-SPEC §Grid: columns = clamp(round((W + gap) / (tileTarget + gap)), 2, maxColumns)
export function columnsFor(contentWidth: number, gap = 10, target = 170, max = 6): number {
  const raw = Math.round((contentWidth + gap) / (target + gap));
  return Math.max(2, Math.min(max, raw));
}
// contentWidth = windowWidth - 2*16 - (railOnSide ? 116 : 0) - safe-area insets above 16
```
Hand-computed expectations (all match the UI-SPEC list): 320→2, 390→2, 430→2, 744→4, 820→4, 834→5 (4.51), 1024 with side rail→5 (4.92), 1180 with side rail→6, 1366 with side rail→6 (6.82, clamped). Include these as the unit-test table, plus a boundary pair either side of each `.5` step.

### Pattern 3: Per-key external store, tiles subscribe individually (D-01)

**What:** Counts are not React state of the screen. A store holds `counts`, per-family and set aggregates, and the pending/moved sets. `PartTile` uses `useSyncExternalStore` with a per-key subscribe; summary, rings and footer subscribe to the aggregates key.
**Verified:** in the scratch export, tapping a tile re-rendered exactly that tile (render counter delta 1) while the list and other tiles did not re-render.
**Pitfall found while testing:** a handler that closes over the `found` prop loses increments when taps arrive faster than a re-render. The handler must call `store.step(key, +1)` which reads the latest value synchronously.

```ts
// Shape only; planner owns the final API.
class SortingStore {
  getFound(key: string): number
  subscribeKey(key: string, cb: () => void): () => void
  subscribeAggregates(cb: () => void): () => void
  step(key: string, delta: 1 | -1): { next: number; changed: boolean }   // optimistic, sync
  fill(key: string): { next: number; changed: boolean }
  confirm(key: string, stored: number): void                              // write result is the truth
  revert(key: string, stored: number): void                               // D-02
  // pending: complete but not yet moved (D-08); one timer for the whole pile, restarted on any tap
}
```
`flatten()` consumes `complete`, `moved` and `pending` classifications, not counts, so a plain `+1` that does not complete a part never changes `rows` (the UI-SPEC performance contract).

### Pattern 4: Per-part serial write queue with revert (D-01, D-02)

One promise chain per part key; each queued item calls `progress.applyChange(...)` and its resolved value is the new "last stored" value. On rejection: drop the remaining queued items for that key, `store.revert(key, lastStored)`, keep the failed changes in an ordered list, show the banner. Retry replays that list once, in order. Different parts write concurrently (the spike's burst of 20 un-awaited writes took 15 to 21 ms and stayed consistent on both devices [CITED: docs/storage-spike.md SYNTH1500-1 `burst 20` 21.3 ms iPhone, 15.1 ms iPad]). Do not coalesce taps into one transaction: D-05 wants one history entry per step.

### Pattern 5: Keep the first visible row anchored when the column count changes (UI-SPEC)

**Verified in the scratch export** (Chromium, `FlatList`, no `getItemLayout`): `onViewableItemsChanged` also fires after a resize and overwrites the "first visible" key *before* an effect runs, so reading it in the effect anchors to the wrong row. Freeze the key during render when the column count changes, then `scrollToIndex({animated:false})` in an effect. Result: viewing part p24 at 390 px, widening to 820 px (4 columns) kept p24 at the top; a second run landed within one row. Provide `onScrollToIndexFailed` (scroll to `averageItemLength * index`, then retry) for rows outside the rendered window.

```tsx
const frozen = useRef<string | null>(null);
if (prevCols.current !== columns && frozen.current === null) frozen.current = firstKey.current; // render-time capture
useEffect(() => {
  if (prevCols.current === columns) return;
  prevCols.current = columns;
  const k = frozen.current; frozen.current = null;
  const idx = k ? rows.findIndex((r) => r.kind === 'tiles' && r.keys.includes(k)) : 0;
  listRef.current?.scrollToIndex({ index: Math.max(0, idx), animated: false });
}, [columns, rows]);
```

### Pattern 6: One transactional `applyChange` (D-05, D-06, D-07, SETS-02)

```ts
// Proposed repository method (new). Existing setFound stays as is (spike and perf guard use it).
type Change =
  | { kind: 'step'; delta: 1 | -1 }
  | { kind: 'fill' }
  | { kind: 'undo'; delta: number };           // the opposite delta of the entry being undone
interface ChangeEntry { id: number; setNum: string; partNum: string; colorId: number;
  partName: string; colorName: string; from: number; to: number; kind: 'step'|'fill'|'undo'; at: string }
applyChange(setNum, partNum, colorId, change, nowIso): Promise<{ found: number; entry: ChangeEntry | null } | null>
listChanges(setNum): Promise<ChangeEntry[]>      // newest first, at most 10
```
Inside the existing `db.transaction('rw', db.set_parts, db.sets, db.change_log, ...)`: read the part, compute `to = clamp(from + delta | required)`, return unchanged with `entry: null` if `to === from`, else update the part, update the set row (`partsFound`, the per-family totals, `updatedAt`), `add` the entry (denormalise `partName` and `colorName` so the sheet needs no join) and prune that set's entries to the newest 10. The prune reads the set's keys through the `setNum` index (at most 11 after the add, because it is pruned on every write) and `bulkDelete`s the oldest. `'++id, setNum'` avoids a compound index over an auto-increment key.
Display delta of an entry is `to - from`; wording per UI-SPEC: `+1`, `−1`, `Filled a→b` (kind `fill`), any other delta as `±n`.

### Anti-Patterns to Avoid
- **Counts in screen `useState`/context:** every tap re-renders all rows. Use the store.
- **Re-flattening on every tap:** flatten only when completion/moved/pending membership, `columns`, `hideFound` or the selected pile changes.
- **Reading the count from props inside tap handlers:** drops increments on fast taps (found in the scratch spike). Read the store.
- **Using `onViewableItemsChanged` output after the layout change:** see Pattern 5.
- **`accessibilityState` / `accessibilityValue` / `accessibilityRole="header"` alone on web:** see Pitfall 1.
- **A recycling list with stateful tiles:** if FlashList is ever adopted, tile state must derive from the key (the store already does), never from local `useState`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Windowed rendering | A scroll-position virtualiser | RN `FlatList` (`windowSize` 5 to 7) | Already works on RNW; fallback FlashList 2.3.x |
| Atomic count + history + totals | Sequential writes with manual rollback | One Dexie `rw` transaction (existing `guarded()` wrapper) | A crash between writes would break "never loses a count"; D-06 requires one transaction |
| v1 to v2 data backfill | A "check and fix on read" scattered through screens | Dexie `version(2).stores(...).upgrade(tx => ...)` | Runs once inside the versionchange transaction; the append-only list is the project rule |
| Natural part-number ordering | Regex digit splitting | `new Intl.Collator('en', { numeric: true })` | Handles `3001`, `3001a`, `10` correctly |
| Day-month text (`28 Nov`) | Month name table | `Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })` | `en-GB` gives day first [ASSUMED: ICU output not verified this session; unit-test it] |
| Keyboard focus ring | Per-component outline styles | One injected `:focus-visible` rule built from `theme.color.accent` | Verified: an injected rule produced `solid 2px rgb(245,177,61)` with offset 2px on a focused control; without it Chromium showed its default `auto` ring |
| Reduced-motion detection | `matchMedia` calls in components | `AccessibilityInfo.isReduceMotionEnabled()` + `reduceMotionChanged` | Both exist in RNW 0.21.4 [VERIFIED: `react-native-web/dist/cjs/exports/AccessibilityInfo/index.js:23,53,62`] |
| Sheet | A third-party bottom-sheet library | RN `Modal` (UI-SPEC) | No dependency; RNW renders it (verified), native later |

**Key insight:** every "hard" part of this phase (virtualising, transactions, upgrades, focus rings, reduced motion) is already provided by RN, RNW or Dexie. The custom work is the pure ordering/column/rail logic and the store and queue, and those are small and unit-testable.

## Runtime State Inventory

Not a rename/refactor phase. One migration-like item does exist (a new Dexie schema version on databases that already hold sets on the user's iPhone and iPad):

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | Existing `rummage` IndexedDB databases on the user's devices hold `sets` rows without per-family totals | Data migration: Dexie v2 `upgrade()` computes `piles` for every existing set from `set_parts`; test with a v1 database (existing test "keeps a stored set intact when a later version adds a store" shows the pattern) |
| Live service config | None. Nothing outside the repo references `currentPile`, `ui_state` or history | None |
| OS-registered state | None | None |
| Secrets and env vars | None (a build-time dev flag for sample images is new, see Pitfall 11) | None |
| Build artifacts | The installed PWA on the devices keeps an old bundle until Phase 5's service worker; not a concern for this phase | None |

## Common Pitfalls

### Pitfall 1: react-native-web drops RN accessibility props the UI-SPEC and `ProgressRing` use
**What goes wrong:** On web, `accessibilityState={{ checked }}`, `accessibilityState={{ selected }}` and `accessibilityValue={{min,max,now}}` produce **no** `aria-checked`, `aria-selected` or `aria-valuenow`. `accessibilityRole="header"` renders an `<h1>`.
**Evidence:** rendered in the scratch export and read from the DOM [VERIFIED: Chromium, RNW 0.21.4]: `role="switch"` + `accessibilityState.checked` gave `role="switch"`, no `aria-checked`; the same with `aria-checked={true}` gave `aria-checked="true"`. `role="progressbar"` + `accessibilityValue` gave only `aria-label`, no value attributes. `accessibilityRole="header"` gave `<h1>`; `role="heading" aria-level={2}` gave `<h2>`. `disabled` gives `aria-disabled="true"` and the `disabled` attribute on a `<button>`. `aria-pressed` works. `accessibilityLiveRegion="polite"` and `aria-live` both produce `aria-live`.
**How to avoid:** use the `aria-*` props (`aria-checked`, `aria-pressed`, `aria-selected`, `aria-valuemin/max/now`, `aria-live`, `aria-label`, `role`, `aria-level`) on every phase-3 component; keep the RN props only where they are known to work on native. Fix `ProgressRing` (currently `accessibilityValue` only) in this phase, since SORT-10 covers rings. `aria-*` props are accepted by React Native 0.88 [ASSUMED: RN accepts aria-* since 0.71; not re-checked against the 0.88 types this session].
**Warning signs:** a Playwright `getByRole('switch', { checked: true })` or `toHaveAttribute('aria-valuenow', ...)` assertion fails.

### Pitfall 2: `FlatList` default `windowSize` is 21
**What goes wrong:** the whole pile mounts and scrolling stutters, defeating SORT-09.
**How to avoid:** set `windowSize` 5 to 7 and `initialNumToRender` about 8. At 7 the scratch export held at most 68 tiles (784 DOM nodes) over a 315-row list and never blanked.

### Pitfall 3: Viewability fires before the effect that restores the scroll position
See Pattern 5. Freeze the anchor key during render.

### Pitfall 4: Completion moves make rows jump under the finger (D-08)
**What goes wrong:** re-flattening when a part completes moves tiles while the user is tapping the next one.
**How to avoid:** a completing part is `pending`: it stays in the open section and `flatten()` treats it as open. One timer per pile restarts on every stepper tap on any pending tile and fires 1,000 ms after the last tap (UI-SPEC). A − on a pending tile removes it from `pending`. Clear the timer on unmount, pile change, Hide found toggle and rotation (flush the move immediately for those). Tests must use fake timers and cover: complete then tap another tile (timer restarts), complete then − (stays), toggle Hide found during pending (flushes), leave the pile (flushes).

### Pitfall 5: Dexie v2 upgrade backfill
**What goes wrong:** `DexieVersion` only has `stores` today (`schema.ts`), so there is no place for `.upgrade()`. Adding the field is an additive type change (allowed), but editing the shipped version-1 entry is not.
**How to avoid:** add `upgrade?: (tx: Transaction) => Promise<void>` to `DexieVersion`, have `applyVersions` call `.upgrade` when present, and put the backfill on the new version-2 entry only. Inside the upgrade, await reads (`tx.table('set_parts').where('setNum').equals(n).toArray()`) then `update` the set row; do not use a synchronous `modify` callback for it. Test against `fake-indexeddb` with a hand-made v1 database (existing test pattern at `DexieEngine.test.ts`).

### Pitfall 6: The tap budget has more in it now
The spike measured `setFound` (two stores) at tap p95 0.9 to 1.6 ms and one 15.6 ms max on the iPhone [CITED: docs/storage-spike.md]. `applyChange` adds a store write, an indexed key scan of at most 11 keys and a larger set-row write. Extend the benchmark harness (`app/src/spike/bench.ts` calls `engine.progress.setFound` at lines 112 and 141) or add a dedicated guard so `applyChange` is measured on the 1,500-row set; keep the desktop guard's limits (32 ms p95) and re-run the two device checks.

### Pitfall 7: Families and categories are not in the app yet
`grep` over `app/src` finds no use of `families.json` or `categories.json` [VERIFIED: grep this session, no matches]. Rail names/swatches/order and category headings need them; the Sets card needs family name/swatch for the state line. They are tiny (1,030 and 3,903 bytes in `out/v1`, 14 and 76 entries) [VERIFIED: `ls -la`, `python3 len()`]. See Open Question 2.

### Pitfall 8: Existing tests that assert the placeholder screen
`app/e2e/sets-list.spec.ts` ("tapping a card opens the set screen and Back returns...") asserts `1403-1 · 3 parts` on the set screen and a `Back` button; the new header reads `<setNum> · <N> parts still to find` and the compact Back is labelled `Back to sets` (Playwright's string `name` match is a case-insensitive substring, so `Back` still matches, but the text assertion will fail). `components.test.tsx` builds the SetCard label exactly; the card label gains the state line. Update both in the same plan that changes the component.

### Pitfall 9: `Animated` on web
Use `useNativeDriver: Platform.OS !== 'web'` for the 150 ms fade and the 150 ms knob slide, and skip animation when reduced motion is on. RN `Modal` `animationType="slide"` on RNW uses its own duration, so for the 200 ms sheet either accept the built-in or animate a translate yourself with `animationType="none"` [ASSUMED: RNW slide duration not measured; low impact, Claude's discretion area].

### Pitfall 10: Double-tap zoom on iOS Safari
`touchAction: 'manipulation'` and `userSelect: 'none'` style props are emitted by RNW [VERIFIED: computed style in Chromium]; `WebkitTouchCallout` is **not** emitted (computed value empty), so put `-webkit-touch-callout: none` in the same injected global stylesheet if it is wanted. Whether Safari then never zooms on rapid taps is a device check (UI-SPEC marks it so).

### Pitfall 11: Dev sample images must not ship
Prefer sample images generated as inline `data:image/svg+xml` URIs inside a function that only runs when `process.env.EXPO_PUBLIC_DEV_IMAGES === '1'` (same pattern as `EXPO_PUBLIC_SPIKE` in `app/src/app/spike.tsx:12`). No asset files means nothing to leak into a production export. In dev, real `/img/...` URLs 404 and so already exercise the error fallback. Add an e2e step that a normal export contains no sample-image code path [ASSUMED: dead-branch elimination of the flag in production; verify by grepping the export].

### Pitfall 12: Window width on web comes from `visualViewport`
RNW's `Dimensions` uses `visualViewport.width * visualViewport.scale`, so pinch-zoom does not change it, and it updates on resize [VERIFIED: `react-native-web/dist/cjs/exports/Dimensions/index.js:43-60`]. Rotation and Stage Manager changes arrive as `useWindowDimensions` updates. Do not read `Dimensions.get('window')` once at module scope.

### Pitfall 13 (only if FlashList is adopted): recycling and web issues
Open issues relevant to web: #2334 (scrollbar width feedback loop, classic scrollbars only, iOS Safari uses overlay scrollbars), #2380 (`inverted` on RNW), #2544 (`maintainVisibleContentPosition.autoscrollToTopThreshold` has no effect on web) [CITED: github.com/Shopify/flash-list/issues/2334, /2380, /2544]. The v2 resize crash #1655 is closed [CITED: github.com/Shopify/flash-list/issues/1655]. Keep `numColumns` at 1 and feed pre-grouped rows, so a column change is a data change and never a layout-manager change.

## Code Examples

### `flatten()` contract (pure; the function the ROADMAP says to test at several widths)

```ts
// Source: derived from UI-SPEC §"Grid, rows and virtualisation" and CONTEXT D-10..D-12.
export interface PileItem {
  key: string;            // `${partNum}|${colorId}`
  categoryId: number;     // -> category name and sortOrder from the catalog
  sizeKey: number | null;
  partNum: string;
  colorName: string;
  colorId: number;
  complete: boolean;      // found >= required, from the store, not from props
}
export type Row =
  | { kind: 'heading'; key: string; title: string }
  | { kind: 'tiles'; key: string; keys: string[] }          // length <= columns; the last row is not stretched
  | { kind: 'foundHeading'; key: string; title: string }     // `Found (${n})`
  | { kind: 'spacer'; key: string };

export function flatten(
  items: PileItem[],
  columns: number,
  hideFound: boolean,
  pendingIds: ReadonlySet<string>,       // complete but not yet moved: stay in the open section
  catalog: { categoryName(id: number): string; categoryOrder(id: number): number },
): Row[];
```
Required cases: empty pile, one tile, `columns` 2/4/5/6, a category whose parts are all found has no heading (D-12), pending items stay open, `hideFound` drops the Found section and heading, `sizeKey` null sorts last, partNum natural order, row keys stable across a plain re-flatten with the same membership.

### Sorting order, with the data facts that matter

`sizeKey` is `number | null` and 347 of the 1,500 synthetic rows are null (27 of 299 in the real set) [VERIFIED: python scan of `deploy/spike/data/v1/sets/*.json`]; the pipeline derives it from the part name and null parts "sort by name after the sized ones" [CITED: 01-CONTEXT.md D-10]. Comparator: category order, then `sizeKey` ascending with null last, then name, then `partNum` (natural), then `colorName`, then `colorId`. The UI-SPEC lists `partNum` before colour name but does not mention name; adding name before `partNum` follows Phase 1 D-10 and is harmless.

### Dexie version 2 entry (shape)

```ts
// Source: extends app/src/data/engines/dexie/schema.ts (version 1 is untouched).
{
  version: 2,
  stores: { change_log: '++id, setNum', catalog: 'key' },   // ui_state already exists in v1
  upgrade: async (tx) => { /* backfill SetRecord.piles from set_parts */ },
}
```
Existing v1, quoted: `sets: 'setNum'`, `set_parts: '[setNum+partNum+colorId],setNum'`, `ui_state: 'setNum'`, `sync_state: 'id'`. The engine class already declares `ui_state!: Table<{ setNum: string; hideFound: boolean }, string>` [VERIFIED: schema.ts:15-20 and DexieEngine.ts:20].

### Per-family totals on `SetRecord` (SETS-02)

`SetRecord` today carries `currentPile: string | null;`, `partsRequired: number;`, `partsFound: number;` [VERIFIED: types.ts:48-51]. Add a derived `piles: { familyId: string; required: number; found: number }[]` (sorted by familyId, 14 families at most), built in `toSetRecord()` from `file.parts` (so both engines and every new set get it) and maintained in `applyChange`/`setFound`. Mark it local-derived and never part of the Phase 6 sync document: it can always be recomputed from `set_parts`. The Sets list then stays a single scan of `sets` (no part reads), which keeps the Sets screen fast. Decision for the planner; the alternative (a repository query scanning `set_parts` per set) costs about 4,500 row reads for three 1,500-part sets on every Sets-tab visit.

### Pile selection (SORT-03, D-14, D-16)

```ts
// initialPile: currentPile if that family exists in the set, else the family with most parts LEFT
// (required - found summed over parts; ties by family sortOrder), else null for a set with no parts.
// railOrder: unfinished by sortOrder, then finished by sortOrder; computed on entering the screen
// and on selecting a pile only. nextPile: next unfinished pile in the frozen order, wrapping; else null.
```
Parts "left" are counted in pieces (sum of `required - found`), as in `partsRequired`/`partsFound`, not in distinct rows.

### Web-only global style (focus ring, touch callout)

```tsx
// WebGlobalStyles.web.tsx (native twin renders null). Source: scratch spike, a11y probe.
useEffect(() => {
  const el = document.createElement('style');
  el.textContent =
    `:focus-visible{outline:2px solid ${theme.color.accent};outline-offset:2px}` +
    `[role=button],[role=switch]{-webkit-touch-callout:none}`;
  document.head.appendChild(el);
  return () => el.remove();
}, [theme.color.accent]);
```
`theme.color.accent` is `'#F5B13D'` [VERIFIED: tokens.ts]; the ESLint hex rule bans literals only in `src/**` outside `src/theme`, and the template uses the token, so this passes.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| FlashList v1 needed `estimatedItemSize` and was poor on web | FlashList v2 is JS-only, no estimated size, "works on RNW out of the box" per its docs | 2025 (v2 GA) | Viable fallback; still has open web issues |
| `accessibilityRole`/`accessibilityState` | `role` and `aria-*` props | RN 0.71+ | Required on web because RNW 0.21.4 does not map the old state/value props (verified) |

**Deprecated/outdated:** do not use `accessibilityRole="header"` for headings on web (renders `<h1>` at every level); `expo-sqlite` is gone (Phase 2).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `FlatList` with `windowSize` 5 to 7 is smooth on a mid-range iPhone in Safari for up to ~140 rows / ~280 tiles | Summary, Pattern 1 | SORT-09 fails on device; fallback is FlashList (ask first) behind the same component. Only a device check can settle it |
| A2 | React Native 0.88 accepts `aria-valuenow`/`aria-checked`/`aria-pressed`/`aria-level` on native | Pitfall 1 | Native build later needs adjustments; web unaffected (verified). Native is out of scope for this phase |
| A3 | A build-time `EXPO_PUBLIC_DEV_IMAGES` flag is dead-code-eliminated in production exports | Pitfall 11 | Sample-image code ships; harmless but should be checked with a grep of `dist/` |
| A4 | `setCurrentPile` and `setHideFound` should not change `SetRecord.updatedAt` (it signals count changes) | Open Question 4 | Phase 6 sync might treat these as edits; revisit in Phase 6 |
| A5 | `Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short'})` prints `28 Nov` in Node and Safari | Don't Hand-Roll | A history time string reads wrongly; cover with a unit test and a fixed fallback |
| A6 | `Modal` closes on Escape and returns focus in RNW without extra work | Sheet | Needs a small key handler; check in e2e |
| A7 | Keeping exactly 10 history entries per set (pruned in the same transaction) matches D-05 | Pattern 6 | If the user wants more history later, raise one constant |
| A8 | Caching families/categories in a Dexie `catalog` store (rather than bundling the JSON) is acceptable | Open Question 2 | Different offline strategy; user confirmation wanted |

## Open Questions

1. **Category order: curated `sortOrder` or A to Z?**
   - What we know: UI-SPEC says "categories ordered A–Z by name (locale `en`, a default the user has not seen)". Phase 1 D-11 produced a curated order (Bricks, Plates, Tiles, Bricks Sloped, ...) and `categories.json` has `sortOrder` (1 to 76) precisely "so the app can sort within a pile by category order, then `sizeKey`, then name" [CITED: 01-CONTEXT.md D-11; VERIFIED: `out/v1/categories.json` first entries `{"id":11,"name":"Bricks","sortOrder":1}`, `{"id":14,"name":"Plates","sortOrder":2}`].
   - What's unclear: whether the UI-SPEC line was meant to override the earlier locked decision.
   - Recommendation: use `sortOrder` (it is data the user already approved and the sort key is a one-line comparator). Ask the user in one question before planning; the comparator is isolated in `flatten.ts`.

2. **Where do families and categories live offline?**
   - What we know: not loaded anywhere in `app/src`; needed by the rail, the headings and the Sets card; served at `/data/v1/` (Phase 5's service worker is not here yet); Add-set requires being online anyway.
   - What's unclear: bundle vs cache.
   - Recommendation: fetch both once with `fetchJson` (add `checkFamilies`/`checkCategories` guards next to `guards.ts`), store them in a Dexie `catalog` store (schema v2) and read from there, refreshing when online. The add-set flow calls the same loader, and existing sets get it on the first Sets tab or sorting open while online. Show the plain card until it resolves (UI-SPEC S10 backstop).

3. **`FlatList` or FlashList?**
   - Recommendation above (`FlatList`, FlashList as the pre-vetted fallback). Needs a user "yes" only if the fallback is triggered; the primary path adds no dependency.

4. **Do `currentPile` and `hideFound` writes bump `updatedAt`?**
   - Recommendation: no (it currently moves only with count changes, see `setFound` contract). Revisit in Phase 6.

5. **Part-image dev stand-in format.**
   - Recommendation: inline SVG data URIs behind `EXPO_PUBLIC_DEV_IMAGES=1`; a web `Image` renders them. Native would need `SvgXml`; defer with the rest of native.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node | build, tests | yes | v24.13.0 (engines `>=22.13`) | — |
| npm | install | yes | 11.6.2 | — |
| Jest suite | unit tests | yes | 159 tests pass, ~1.7 s | — |
| Playwright Chromium | e2e, spike probes | yes | chromium-1208 and 1255 under `~/.cache/ms-playwright` | `npx playwright install chromium` |
| Expo export (`expo export --platform web`) | e2e build | yes (ran in a scratch copy) | SDK 58 | needs `RUMMAGE_DATA` or `RUMMAGE_DATA_DIR` set to an existing directory, else the Metro middleware throws |
| Pipeline output `out/v1` | real-data checks | yes | 21,388 set files | fixture data under `server/pipeline/tests/fixtures/expected` |
| `gh` CLI | none | no | — | not needed (used GitHub REST via curl for issue lookups) |
| iPhone / iPad installed PWA | SORT-09, double-tap zoom, rotation | human only | iPhone 14, iPad A16 (Phase 2) | none: human checkpoint |

**Missing dependencies with no fallback:** real-device checks (iPhone scroll smoothness, double-tap zoom, iPad rotation/split view). These belong to a human-verify checkpoint at the end of the phase (`human_verify_mode: end-of-phase`).

## Validation Architecture

> Included at the orchestrator's request although `workflow.nyquist_validation` is `false` in `.planning/config.json`.

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Jest 30.5 with jest-expo 58 and @testing-library/react-native 14; Playwright 1.65 for the web export |
| Config file | `app/package.json` `"jest"` block (preset `jest-expo`, ignores `/e2e/`); `app/playwright.config.ts` (serves `dist/` plus the fixture at `/data/v1/`, port 8100) |
| Quick run command | `cd app && npx jest --ci <path>` (whole suite takes about 2 s) |
| Full suite command | `cd app && npm run lint && npm run typecheck && npm test && npm run export:test && npm run e2e` (the CI order) |

### Phase Requirements to Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| SORT-08 | `columnsFor` at 320, 390, 430, 744, 820, 834, 1024 (side), 1180 (side), 1366 (side) | unit | `npx jest src/sorting/__tests__/flatten.test.ts` | no, Wave 0 |
| SORT-06, D-10..D-12 | flatten: heading rows, found section, hide found, pending stays open, sort order, no heading when all found | unit | same file | no, Wave 0 |
| SORT-02, SORT-03, SORT-07, D-14..D-16 | `railOrder`, `initialPile`, `nextPile` (wrap, last pile, all done), Sets-card pile choice | unit | `npx jest src/sorting/__tests__/piles.test.ts` | no, Wave 0 |
| D-01, D-02, D-04 | store + queue: ten fast taps are ten steps; revert on failure; retry replays in order; no lost increment on same-tick taps | unit (fake repo) | `npx jest src/sorting/__tests__/store.test.ts` | no, Wave 0 |
| D-08, D-09 | pending timer: restarts on any tap, − cancels, flush on leave/toggle | unit with fake timers | same file | no, Wave 0 |
| D-05..D-07 | history wording, relative time, undo clamping, undo recorded as new entry | unit | `npx jest src/sorting/__tests__/history.test.ts` | no, Wave 0 |
| D-06, SETS-02 | `applyChange` transactional: count, `partsFound`, per-family totals, history entry, prune to 10; unchanged count writes nothing; `currentPile`; `hideFound`; catalog get/put | contract (memory, Dexie in Jest, Dexie in browser) | `npx jest src/data` and the contract runner in `e2e/spike.spec.ts` | extend `app/src/data/contract/cases.ts` |
| D-06 | v1 database upgrades to v2 and keeps sets, gains `piles` | Dexie unit | `npx jest src/data/engines/dexie` | extend `DexieEngine.test.ts` |
| SORT-05, SORT-10 | Stepper/PartTile labels exactly per UI-SPEC copy table; disabled states; count button label | component (RNTL) | `npx jest src/components` | extend `components.test.tsx` or new files |
| SORT-04, SORT-10 | DOM: `role="switch"` has `aria-checked`; rings have `aria-valuenow`; headings are `h2/h3`; chips `aria-pressed` | e2e DOM assertions | `npx playwright test e2e/sorting.spec.ts` | no, Wave 0 |
| SORT-01..07 | open 4535-1 (167 parts, 12 families): rail order, pile heading, tap, complete tile, move after 1 s, Next, reload keeps counts and pile | e2e | same | no, Wave 0 |
| SORT-08 | `page.setViewportSize` 390 / 820 / 1180: column count, rail switches to the side at >= 1000 | e2e | same | no, Wave 0 |
| SORT-09 | SYNTH1500-1: biggest pile (browns, 190) mounts a bounded number of tiles while scrolling; scroll has no blank frames; tap p95 under the desktop guard | e2e (desktop guard, 2x budget) | `npx playwright test e2e/perf-guard.spec.ts e2e/sorting.spec.ts` | extend `perf-guard.spec.ts` |
| SORT-09 (device), double-tap zoom, rotation, Larger Text | smooth scroll, no zoom, rotation anchor | manual on iPhone 14 / iPad | n/a | human checkpoint |

### Sampling Rate
- **Per task commit:** `cd app && npx jest --ci` (about 2 s) plus `npm run lint` and `npm run typecheck`.
- **Per wave merge:** add `npm run export:test && npm run e2e`.
- **Phase gate:** full CI order green, then the device checklist before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `app/src/sorting/__tests__/{flatten,piles,store,history}.test.ts`: pure logic, written before implementation.
- [ ] Contract cases for `applyChange`, `listChanges`, `setCurrentPile`, `ui.get/setHideFound`, `catalog`, per-family totals; same cases must pass memory, Dexie (Jest) and Dexie (browser).
- [ ] A v1-to-v2 Dexie upgrade test (hand-built v1 database with a set and parts).
- [ ] `app/e2e/sorting.spec.ts` using fixture set 4535-1 (167 parts, 12 families) and `routeSynthetic1500` for the big pile; update `sets-list.spec.ts` assertions listed in Pitfall 8.
- [ ] Extend the tap benchmark to `applyChange` (history + totals) and keep the desktop guard limits.
- [ ] No new framework install needed.

## Security Domain

`security_enforcement` is `false` in `.planning/config.json`, so no ASVS table is required. Phase-relevant notes only: this phase adds no network surface; the two new fetches (`families.json`, `categories.json`) go through the existing `fetchJson` and should get shape guards like `guards.ts` (never trust the body). Set numbers in routes are already validated by `isValidSetNum`. History entries store only part and colour names already in the user's data.

## Sources

### Primary (HIGH confidence)
- Repo files read this session: `app/src/data/{repositories,types,fromSetFile}.ts`, `engines/dexie/{DexieEngine,schema}.ts`, `memory/MemoryRepositories.ts`, `contract/cases.ts`, `RepositoriesProvider.tsx`, `components/*`, `theme/tokens.ts`, `app/set/[setNum].tsx`, `e2e/*`, `docs/storage-spike.md`, `.planning` CONTEXT/UI-SPEC/REQUIREMENTS/ROADMAP, Phase 1 CONTEXT D-10/D-11.
- Scratch experiments (Expo 58 web export with the app's exact dependencies, Playwright Chromium): list behaviour, resize, anchor, accessibility DOM mapping, focus outline. Not on iOS Safari.
- `app/node_modules/react-native-web` source (Dimensions, AccessibilityInfo, createDOMProps) and `app/node_modules/expo/bundledNativeModules.json`.
- npm registry and `gsd-tools query package-legitimacy check`.
- Data scans of `out/v1` and `deploy/spike/data/v1` (largest pile 282 rows; categories and families files).

### Secondary (MEDIUM confidence)
- FlashList v2 announcement: https://shopify.engineering/flashlist-v2 ("works a lot better on the web compared to v1"; no web limitations listed). Docs mirror claiming RNW works without configuration: https://www.mintlify.com/shopify/flash-list/installation.
- FlashList issues on web: https://github.com/Shopify/flash-list/issues/2334, /2380, /2544, /1655 (queried through the GitHub REST API).
- FlashList known issues: https://shopify.github.io/flash-list/docs/known-issues (three entries, none web-specific).

### Tertiary (LOW confidence)
- None relied on without a local check.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH. Everything is already installed; FlashList facts verified by install and export.
- Architecture: HIGH for the store, flatten, transaction and upgrade design (exercised or read against real code); MEDIUM for the exact repository method names (planner's call).
- Pitfalls: HIGH for the accessibility mapping and the list behaviour (observed in a real export); MEDIUM for iOS Safari behaviour (not measurable here).

**Research date:** 2026-11-29
**Valid until:** 2026-12-29 for stack facts (FlashList and RNW move quickly); the repo facts stay valid until the code changes.

## Resolved Open Questions (user, 2026-11-29)

1. **Category order:** use the curated `sortOrder` from `categories.json`, then size. This supersedes the UI-SPEC's "A–Z by name" wording, which should be updated to match.
2. **Offline home for families/categories:** fetch them once with the catalogue and cache them in a Dexie `catalog` store added in schema v2. Do not bundle them.
3. **FlashList:** primary path is `FlatList`. FlashList is only a fallback if the on-device scroll checkpoint fails.
4. **`setCurrentPile` / `setHideFound`:** do not bump `updatedAt`. Revisit in Phase 6.
5. **Dev images:** inline SVG data URIs behind `EXPO_PUBLIC_DEV_IMAGES=1`.
