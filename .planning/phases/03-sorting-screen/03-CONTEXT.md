# Phase 3: Sorting Screen - Context

**Gathered:** 2026-11-29
**Status:** Ready for planning

<domain>
## Phase Boundary

The set screen becomes the sorting screen: one colour pile at a time, a pile rail of family chips, a pile view with "Hide found", part tiles with steppers, a "Next: <pile>" footer, a responsive virtualised grid, and the Sets card's live state (SORT-01 to SORT-10, SETS-02 except the shopping-list count, which is Phase 7). Counts must feel instant and never be lost.

**Scope addition agreed in discussion (beyond SORT-01..10):** a small per-set "Recent changes" history with undo (D-05 to D-07). It is in Phase 3 by the user's choice and is recorded here as an addition to the roadmap scope.

</domain>

<decisions>
## Implementation Decisions

### Tap feel and safety
- **D-01:** Taps are **optimistic**: the count, ring and "N to find" update on screen at once, and the Dexie write runs in the background. Writes are serialised per part so fast repeated taps add up exactly; the stored value is the source of truth.
- **D-02:** If a write fails (storage full, the database cannot reopen), the screen **reverts the count to the last stored value** and shows a non-blocking banner such as "Couldn't save, tap to retry". The screen never keeps showing a count that is not stored.
- **D-03:** **Tapping the count** ("found / required") **fills the part to required** (fill only, never resets). + and − stay single steps. The count needs an accessible role and label (e.g. "Mark all 12 <part> found").
- **D-04:** − remains the everyday undo (one tap back).

### Recent changes history (scope addition)
- **D-05:** A **"Recent changes" sheet** on the sorting screen lists the **last 10 steps for this set** (e.g. "+1 Brick 2×4 · Red", "−1 …", "Filled 0→12 Plate 1×2 · Black"), each with an **Undo** button. User's words: "1 and a history, so one can check the history (like last 10 steps) and undo steps from there as well". — **Reversibility:** costly — adds a Dexie store in schema version 2; shipped schema versions are append-only, so removing it later still needs a new version entry.
- **D-06:** The history is **stored per set in Dexie** and survives closing the app (new store in Dexie schema version 2, added through the append-only `DEXIE_VERSIONS` list in `app/src/data/engines/dexie/schema.ts`; the memory engine and the shared contract get the same behaviour). Writing a history entry is part of the same transaction as the count change, so a count and its history entry are never out of step.
- **D-07:** Undo of any entry **applies the opposite delta, clamped to 0..required**, and is itself recorded as a new history entry. It never restores an old absolute value. History is local only; whether it syncs is not decided (Phase 6 must not assume it does).

### Completed tile movement
- **D-08:** When a part completes, the tile shows "All found" and the `successBorder` at once, then **moves after a short pause (about 1 s after the last tap on it)**. A − within the pause cancels the move. Nothing jumps away under the finger.
- **D-09:** With "Hide found" on, a completing part uses the **same pause, then hides** (fade out); − within the pause keeps it.
- **D-10:** The grid has **category headings** (from `categories.json` names) between categories, sorted by category then `sizeKey`. Header rows are part of the flattening function (which already takes the column count as a parameter and is unit-tested at several widths).
- **D-11:** Completed parts collect in one final **"Found (N)" section** at the end of the pile, still sorted by category then size. With "Hide found" on, that section is not shown.
- **D-12:** A category heading **disappears when all its parts are found** (they all live in "Found").

### Pile memory and Hide found
- **D-13:** "Hide found" is remembered **per set** (the spec's `ui_state` table: `setNum`, `hideFound`).
- **D-14:** The **pile last opened** (the one being viewed when leaving) is what the set reopens to, stored in the existing `SetRecord.currentPile`. If there is none, open the family with the most parts left (SORT-03).
- **D-15:** When the current pile becomes fully done, **stay on it**, show a short "<Pile> done" message and make the "Next: <pile>" button stand out. No automatic jump.
- **D-16:** The Sets card's "Sorting <pile> · N left" uses the **same remembered pile**; if that pile is done, the next pile with parts left. "Ready to build" when everything is found. (The shopping-list pill is Phase 7.)

### Images and iPad layout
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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and scope
- `.planning/ROADMAP.md` §"Phase 3: Sorting Screen" — goal, success criteria, notes (FlashList check, image stand-in, flattening function tested at several widths)
- `.planning/REQUIREMENTS.md` — SORT-01 to SORT-10, SETS-02
- `.planning/PROJECT.md` — core value, performance budgets, accessibility constraints

### Design
- `docs/design/DESIGN.md` §Components (`ProgressRing`, `SetCard`, `PileChip`, `PartTile`, `Stepper`, `Switch`, `FooterBar`) and §Layout rules — exact sizes, colours, labels; no Missing/Found segmented control
- `docs/design/mockups/SetDetail.dc.html` — sorting screen mockup
- `docs/design/mockups/Main.dc.html` — Sets card states

### Prior phase decisions and evidence
- `.planning/phases/02-app-skeleton-and-storage-spike/02-CONTEXT.md` — D-09 dark only, themable tokens; D-13 card states before sorting
- `docs/storage-spike.md` — Dexie chosen; device tap/load numbers; the 15.6 ms Dexie tap max on SYNTH1500-1 (iPhone) to watch
- `.planning/phases/02-app-skeleton-and-storage-spike/02-UI-REVIEW.md` — deferred UI items this phase should resolve
- `.planning/phases/02-app-skeleton-and-storage-spike/02-REVIEW.md` CR-01 — why concurrent writes must go through the single-flight reopen

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `app/src/data/repositories.ts`: `ProgressRepository.setFound` (rejects non-finite, truncates, no-op keeps `updatedAt`) and `SetsRepository.loadParts` (ordered by partNum, colorId).
- `app/src/data/engines/dexie/DexieEngine.ts`: `guarded()` single-flight reopen; transactions over `set_parts` and `sets` keep `partsFound` in step.
- `app/src/data/engines/dexie/schema.ts`: append-only `DEXIE_VERSIONS`; version 2 adds the history store (and any `ui_state` change).
- `app/src/data/types.ts`: `SetRecord.currentPile` already exists; `SetFilePart` has `familyId`, `categoryId`, `sizeKey`, `colorName`, `colorHex`.
- `app/src/components/ProgressRing.tsx`, `SetCard.tsx`, `SetsList.tsx`, `BackButton.tsx` (shared Back, `HEADER_TOP = 54`), `PrimaryButton.tsx`, `AppText.tsx`, `Icon.tsx`.
- `app/src/theme/tokens.ts`: theme tokens (D-09).
- Data files: `families.json` (family ids, names, swatches), `categories.json` (category names).

### Established Patterns
- Screens reach storage only through `Repositories` (ESLint bans `dexie` imports outside `src/data/engines` and `src/spike`).
- Every storage behaviour change gets a shared contract case in `app/src/data/contract/cases.ts`, run against memory, Dexie in Jest and Dexie in the browser.
- `app/e2e/perf-guard.spec.ts` guards tap p95 and 1,500-row load on desktop at twice the device budgets; `app/e2e/synthetic.ts` serves the 1,500-row set.

### Integration Points
- `app/src/app/set/[setNum].tsx`: the placeholder set screen this phase replaces.
- `app/src/components/SetCard.tsx`: gains the live state line (D-16).

</code_context>

<specifics>
## Specific Ideas

- History wording example: "+1 Brick 2×4 · Red", "Filled 0→12 Plate 1×2 · Black", each with Undo.
- Pile-done moment: a short "Reds done" message plus an emphasised "Next: <pile>" button.

</specifics>

<deferred>
## Deferred Ideas

- Whether the change history syncs between devices: decide in Phase 6 (Sync).
- Shopping-list count on the Sets card: Phase 7 (already in ROADMAP).
- Real part images and how they are served (proxy vs pipeline download, Rebrickable terms): Phase 4.

</deferred>

---

*Phase: 03-sorting-screen*
*Context gathered: 2026-11-29*
