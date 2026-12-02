---
phase: 06-sync
plan: 02
subsystem: ui
tags: [react-native-web, modal, accessibility, focus, useSyncExternalStore, playwright]

requires:
  - phase: 03-sorting
    provides: PartTile, Stepper, PartImage, SortingStore, write queue and the Recent changes failure banner
  - phase: 05-offline
    provides: ConfirmDialog technique (transparent Modal, scrim, fade, focusNodeWhenReady)
provides:
  - Part detail modal (D-19): large picture, facts in text and the reused Stepper, opened from the tile body
  - partDetail module store (open key plus focus-return registry) that keeps tiles free of modal state
  - sync token export with the detail sizes (later plans add keys to it)
affects: [06-sync live merge, 06-15 device check, Phase 7 shopping list]

actuals:
  tokens: 8800
  tasks: 2
  commits: 2
plan_head_before: fc007b8c8b3a65287b6282218907bd0fb229e61f
plan_head_after: 76fed4fde97c067fbe802f520d789861c73c96c4

tech-stack:
  added: []
  patterns:
    - "Modal open state in a module store read with useSyncExternalStore, so the grid re-renders nothing"
    - "Focus-return registry: a mounted tile body registers its node by key; close focuses it, else the pile heading"

key-files:
  created:
    - app/src/sorting/partDetail.ts
    - app/src/components/PartDetailModal.tsx
    - app/src/components/__tests__/partDetail.test.tsx
    - app/e2e/part-detail.spec.ts
  modified:
    - app/src/components/PartTile.tsx
    - app/src/components/PartImage.tsx
    - app/src/components/PileHeader.tsx
    - app/src/theme/tokens.ts
    - app/src/app/set/[setNum].tsx

key-decisions:
  - "The tile body testID is tile-body-<key>, not part-tile-body-<key>: existing specs count tiles with getByTestId(/^part-tile-/)"
  - "PileHeader registers its heading node (callback ref, tabIndex -1) so focus has a target when the tile has moved or gone"
  - "The screen calls resetPartDetail() on unmount or set change (no focus move) and closePartDetail() everywhere else (focus returns)"

requirements-completed: [SORT-05, SORT-10]

coverage:
  - id: D1
    description: "Tapping a tile's image-and-text block opens a dialog with a large picture, the part name, part number, colour name in text with a decorative swatch, the category and the found / required stepper"
    requirement: SORT-05
    verification:
      - kind: e2e
        ref: "app/e2e/part-detail.spec.ts#the tile body opens the part detail and its stepper counts"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/partDetail.test.tsx#shows the name, part number, colour name, category and the Stepper"
        status: pass
    human_judgment: false
  - id: D2
    description: "The modal's stepper writes through the same actions as the tile; stepper taps on the tile never open the modal and the tile body never changes a count"
    requirement: SORT-05
    verification:
      - kind: e2e
        ref: "app/e2e/part-detail.spec.ts#a stepper tap on the tile never opens the detail"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/partDetail.test.tsx#opens the detail from the body, never from the Stepper, and the body never counts"
        status: pass
    human_judgment: false
  - id: D3
    description: "Accessible roles and labels (tile body button with hint, dialog with aria-modal labelled by the name, Close part details) and focus in and out (name on open; tile body or pile heading on close via Close, scrim, Escape)"
    requirement: SORT-10
    verification:
      - kind: e2e
        ref: "app/e2e/part-detail.spec.ts#the detail closes with Escape and the scrim and gives focus back"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/partDetail.test.tsx#PartTile body"
        status: pass
    human_judgment: false
  - id: D4
    description: "Opening or closing the modal re-renders no part tile; tile taps stay fast"
    requirement: SORT-05
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/partDetail.test.tsx#is not re-rendered when the detail opens or closes"
        status: pass
      - kind: e2e
        ref: "app/e2e/perf-guard.spec.ts#tap p95 stays under 32 ms and the 1,500-row load under 600 ms"
        status: pass
    human_judgment: false
  - id: D5
    description: "Y11 states: failed save banner inside the modal, unknown category omits the row, phone landscape shrinks the picture to the 120 floor and the rest scrolls"
    verification:
      - kind: e2e
        ref: "app/e2e/part-detail.spec.ts#a failed save shows inside the detail"
        status: pass
      - kind: e2e
        ref: "app/e2e/part-detail.spec.ts#phone landscape keeps the picture small"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/partDetail.test.tsx#omits the Category row for a category the catalog does not know"
        status: pass
    human_judgment: false
  - id: D6
    description: "The cached part image looks acceptable scaled to 220 px on an iPhone, and tile-body versus stepper taps behave on a real touch screen under 16 ms"
    verification: []
    human_judgment: true
    rationale: "Image quality and real-touch behaviour on an iPhone cannot be asserted in desktop Chromium; the plan assigns both to the device check in plan 06-15"

duration: 50min
completed: 2026-12-02
status: complete
---

# Phase 6 Plan 02: Part detail modal Summary

**Tapping a part tile's body opens a centred dialog with a large picture, the part's facts in text and the same Stepper, held in a module store so opening it re-renders no tile.**

## Performance

- **Duration:** about 50 min
- **Completed:** 2026-12-02
- **Tasks:** 2 (a tracer and an auto/tdd task)
- **Files modified:** 9 (4 created, 5 modified)

## Accomplishments

- The image, name and `<colour> · <part number>` block of each tile is one 44 px+ pressable (role button, label `<name>, <colour>, details`, hint `Opens a larger picture and details.`); the Stepper stays a sibling outside it, so a stepper tap can never open the dialog and a body tap can never count.
- `PartDetailModal` is a transparent RN `Modal` (the ConfirmDialog technique): scrim at 70% that closes on press, role dialog with aria-modal labelled by the part name, Close control `Close part details`, large `PartImage`, `Part number` / `Colour` (swatch plus colour name in text) / `Category` rows and the reused `Stepper` on the same `actions.step` / `actions.fill` path as the tile.
- Focus moves to the part name on open and returns to the tile body on Close, scrim tap or Escape, falling back to the pile heading when the tile is not mounted.
- Y11 states covered: failed-save banner inside the modal, unknown category omits its row, picture shrinks to 30% of window height (floor 120) in phone landscape with the content scrolling inside the 80% cap.
- Perf guard and a11y specs still pass unchanged; a Profiler test shows a mounted tile does not render when the detail opens or closes.

## Task Commits

1. **Task 1: tracer, tile body opens the part detail and its stepper counts** - `140138a` (feat)
2. **Task 2: modal rules, states, focus, no tile re-render (tests)** - `76fed4f` (test)

**Plan metadata:** this SUMMARY is committed after `76fed4f` (docs).

## Files Created/Modified

- `app/src/sorting/partDetail.ts` - open-key store (`openPartDetail`, `closePartDetail`, `resetPartDetail`, `subscribePartDetail`, `getPartDetailKey`, `usePartDetailKey`) and the tile-body / pile-heading focus registry
- `app/src/components/PartDetailModal.tsx` - the dialog
- `app/src/components/PartTile.tsx` - body pressable, registers its node, calls `openPartDetail`
- `app/src/components/PartImage.tsx` - optional `height` and `large`
- `app/src/components/PileHeader.tsx` - registers the heading node as the focus fallback
- `app/src/theme/tokens.ts` - `sync = { detailMaxWidth: 480, detailImageHeight: 220, detailImageMinHeight: 120 }`
- `app/src/app/set/[setNum].tsx` - hosts `PartDetailModal` once; resets the store on unmount or set change
- `app/src/components/__tests__/partDetail.test.tsx` - 9 component tests
- `app/e2e/part-detail.spec.ts` - 5 Playwright tests

## Decisions Made

- Body testID is `tile-body-<key>`: a first draft used `part-tile-body-<key>` and broke three existing specs that count tiles with `getByTestId(/^part-tile-/)`.
- The Modal stays mounted with `visible={key !== null}` and renders its content only while open, as ConfirmDialog does, so the fade-out runs and focus return can retry until react-native-web's focus trap lets go.
- The fade uses the Modal's own `animationType="fade"` (react-native-web fixes it at 250 ms), as ConfirmDialog does; `sorting.fadeMs` is not applied to a Modal.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] PileHeader touched to give focus a fallback target**
- **Found during:** Task 2 (focus on close)
- **Issue:** The plan requires focus to fall back to the pile heading when the tile has moved or gone, but `PileHeader.tsx` is not in `files_modified` and exposed no handle to the heading.
- **Fix:** The heading `AppText` takes a callback ref (`registerPileHeading`) and `tabIndex={-1}`; the registry lives in `partDetail.ts`. The change went into the Task 1 commit because the close path is shared.
- **Files modified:** `app/src/components/PileHeader.tsx`
- **Commit:** `140138a`

**2. [Rule 1 - Bug] Tile-body testID collided with the tile counter**
- **Found during:** Task 1 verify (sorting.spec.ts)
- **Issue:** `part-tile-body-<key>` matched `getByTestId(/^part-tile-/)`, so existing specs saw two elements per tile.
- **Fix:** renamed to `tile-body-<key>` before the commit.
- **Files modified:** `app/src/components/PartTile.tsx`
- **Commit:** `140138a`

**3. [Plan note] Task 2 RED could not fail on a missing implementation**
- Task 1, a tracer that must be production quality, already delivers the modal, the failure banner, the unknown-category rule and the focus registry, so every Task 2 unit test passed on first run (no honest RED). To show the tests are not vacuous, three mutations were applied and reverted: the failure banner disabled, the category row forced on, and a tile subscribed to the open key. Each failed exactly the matching test (3 of 9 failed), then the mutations were reverted. The RED and GREEN commits are therefore a single `test(06-02)` commit plus the earlier `feat(06-02)`; there is no `test` commit before `feat`.

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug), 1 TDD process note. **Impact:** none on behaviour; PileHeader is a small extra file.

## Verification

All run in `app/` of this worktree:

- `npm run typecheck`: pass. `npm run lint`: pass. `npx prettier --check src e2e`: pass.
- `npm test`: 36 suites, 690 tests pass (partDetail: 9 of 9; `src/components`: 118 of 118).
- `RUMMAGE_DATA=fixture npm run export:test`: pass.
- Playwright (chromium): `part-detail.spec.ts` 5 of 5, `sorting.spec.ts`, `perf-guard.spec.ts` and `a11y.spec.ts` all pass.
- Full chromium suite: 110 of 111 pass. The one failure is `persistence.spec.ts`, see Issues.
- Not run: the `pwa` Playwright project, and the Safari / iPhone checks (see backstops).
- Acceptance greps all hold: `PartDetailModal` in `[setNum].tsx` (2), `openPartDetail` in `PartTile.tsx` (2), `detailMaxWidth: 480` (1), `Close part details` (2), `Couldn't save. Tap to retry.` in the modal (1 or more).

## Issues Encountered

- **Playwright run setup:** the default `playwright.config.ts` uses fixed ports 8100 and 8101 and a shared `/tmp/rummage-pwa-dist`; a sibling executor was running Playwright at the same time and the runs hung or aborted `page.goto`. To avoid testing another executor's server, all e2e results above came from an untracked, local config (one chromium project, private port 8317, own server, never committed and deleted afterwards) instead of `npm run e2e`. The specs and app code are identical either way.
- **`persistence.spec.ts` fails under that setup:** it hard-codes `http://localhost:8100` and opens its own browser, so with the private port it can never reach a server. It is unrelated to this plan (no part detail involved) and was not re-run against 8100, because that port was shared with the other executor. It should be re-run once on the default config after the wave.
- The first full `npm run e2e` attempt on the default ports aborted with `net::ERR_ABORTED` for the same shared-port reason, not because of the change.

## Known Stubs

None.

## Threat Flags

None. No new network endpoint, auth path or storage; the picture is the tile's cached image, no larger image is requested.

## Next Phase Readiness

Ready for the remaining wave-1 plans. Device backstops stay open for plan 06-15: the 220 px picture quality on an iPhone, and stepper-versus-body taps and tile tap time under 16 ms on a real touch screen.

## Self-Check: PASSED

- Created files exist: `app/src/sorting/partDetail.ts`, `app/src/components/PartDetailModal.tsx`, `app/src/components/__tests__/partDetail.test.tsx`, `app/e2e/part-detail.spec.ts`.
- Commits `140138a` and `76fed4f` are on `worktree-agent-a2b4ee889ee29dc7f`.
