---
phase: 05-pwa-and-offline
plan: 02
subsystem: ui
tags: [remove-set, tombstone, dexie, react-native-web, modal, accessibility, playwright]

requires:
  - phase: 03-sorting
    provides: sorting screen header, RecentChangesSheet modal pattern, PrimaryButton, focusNode
  - phase: 02-data
    provides: SetsRepository contract with Dexie and Memory engines, contract cases
provides:
  - SetsRepository.removeSet(setNum, nowIso) returning RemovedSet { setNum, unusedImageUrls } in both engines
  - tombstone rules: getSet null and listSets omission for a removed set, addSet over a tombstone starts fresh
  - OverflowMenu ("More actions" trigger and popover) and ConfirmDialog (centred alertdialog) components
  - PrimaryButton destructive variant and buttonRef prop
  - offline token export and four icons (share, ellipsis, trash, refresh) for plans 05-03 to 05-05
  - focusNodeWhenReady, a focus helper that survives react-native-web Modal open and close timing
affects: [05-06 image cache cleanup and download cancel, 06-sync merge rule for deleted sets]

actuals:
  tokens: 15400
  tasks: 3
  commits: 3
plan_head_before: 5cc7106e9a603fe7fca4fcbb9881a632ce2b0fc8
plan_head_after: d1a0cf4d4ff8b6f5e836e28c92b6c81d3710cd25
commits: 3

tech-stack:
  added: []
  patterns:
    - "Tombstone row: removed set keeps identity, addedAt and partsRequired; deletedAt and updatedAt set; progress fields cleared; child rows deleted in the same transaction"
    - "Reference-checked image cleanup: removeSet reports image URLs no live set uses, computed in the same transaction"
    - "Modal focus: focusNodeWhenReady retries focus on the web through the hidden first commit and the fade-out"

key-files:
  created:
    - app/src/components/OverflowMenu.tsx
    - app/src/components/ConfirmDialog.tsx
    - app/src/components/__tests__/removeSet.test.tsx
    - app/e2e/remove-set.spec.ts
  modified:
    - app/src/data/repositories.ts
    - app/src/data/fromSetFile.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
    - app/src/theme/tokens.ts
    - app/src/components/Icon.tsx
    - app/src/components/PrimaryButton.tsx
    - app/src/components/SortingHeader.tsx
    - app/src/components/focusNode.ts
    - app/src/app/set/[setNum].tsx

key-decisions:
  - "Tombstone helpers (toTombstone, imageUrlsOf, unusedUrls) live in fromSetFile.ts so both engines build the same row and the same sorted URL list"
  - "The menu panel renders invisible until the trigger is measured, and focus moves to the first menu item on open, because react-native-web handles Escape per Modal only once it is active"
  - "Closing the confirm dialog retries focus on the More actions trigger until the Modal's fade-out has released its focus trap"

patterns-established:
  - "Confirm dialog opens on Cancel, never on the destructive action; both buttons disabled and the scrim inert while the action runs"
  - "Roles on non-interactive containers (menu, alertdialog) are asserted in Jest through testIDs, because Testing Library only matches accessible elements"

requirements-completed: [SETS-05]

coverage:
  - id: D1
    description: "Remove a set from the More actions menu behind a confirm dialog that names the set and the found counts lost; the set is gone from the list, after a reload and at its URL"
    requirement: SETS-05
    verification:
      - kind: e2e
        ref: "app/e2e/remove-set.spec.ts#remove a set from the More actions menu"
        status: pass
    human_judgment: false
  - id: D2
    description: "Tombstone contract: removed set invisible, fresh re-add, null on unknown or removed, other sets untouched, unused image URLs by reference check, in Dexie and Memory"
    requirement: SETS-05
    verification:
      - kind: unit
        ref: "app/src/data/contract/cases.ts removeSet cases via DexieEngine.test.ts and MemoryRepositories.test.ts"
        status: pass
      - kind: e2e
        ref: "app/e2e/remove-set.spec.ts#a removed set can be added again and starts from zero"
        status: pass
    human_judgment: false
  - id: D3
    description: "Dialog and menu states: zero-found body, Removing, failure line, Cancel focus, Escape, outside click, ARIA roles, 320 px header"
    requirement: SETS-05
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/removeSet.test.tsx"
        status: pass
      - kind: e2e
        ref: "app/e2e/remove-set.spec.ts (dialog, menu and 320 px tests)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Removal state is never carried by colour alone: Remove set is always words, danger colour only accompanies them"
    verification: []
    human_judgment: true
    rationale: "A visual judgement of the dialog and menu on a real device; no test asserts it"

duration: 75min
completed: 2026-12-01
status: complete
---

# Phase 5 Plan 02: Remove a Set Summary

**Remove a set from a "More actions" menu behind a confirm dialog, with a Dexie/Memory tombstone that keeps the row for sync, lets the set be added again fresh, and reports which cached images no live set still uses.**

## Performance

- **Duration:** about 75 min
- **Completed:** 2026-12-01
- **Tasks:** 3
- **Files modified:** 16 (4 created, 12 modified)

## Accomplishments

- `SetsRepository.removeSet` tombstones the set row and deletes its part rows, history and Hide found flag in one transaction in both engines; it returns `unusedImageUrls` (distinct part and set image URLs no other live set uses, plain code-unit order), or null for an unknown or already removed set.
- `getSet` and `listSets` hide a tombstone; `addSet` over a tombstone stores the set from scratch (added, 0 found, new `addedAt`, listed first), so the Add set modal no longer shows a removed set as Added.
- UI: `OverflowMenu` (44 px trigger, `aria-haspopup`, popover with one `menuitem`), `ConfirmDialog` (alertdialog, opens on Cancel, Removing... state, failure line, inert scrim while busy), `PrimaryButton variant="destructive"`, header wiring, and the same Remove set flow on the no-parts screen.
- Shared additions for later plans: `offline` token export, `share`, `ellipsis`, `trash`, `refresh` icons.
- 5 contract cases for removeSet run on Memory and Dexie (fake-indexeddb) and again in the browser on the /spike page; a Dexie test pins the tombstone row shape; 7 Jest component tests; 6 Playwright tests.

## Task Commits

1. **Task 1: End-to-end Remove set (tracer)** - `54c6db8` (feat)
2. **Task 2: Tombstone contract, fresh re-add, unused image URLs** - `1c1c6e1` (feat)
3. **Task 3: Dialog and menu states, focus fixes** - `d1a0cf4` (test)

**Plan metadata:** the commit that adds this file (docs).

## Files Created/Modified

- `app/src/data/repositories.ts` - `RemovedSet`, `SetsRepository.removeSet`, updated JSDoc for `getSet` and `addSet`
- `app/src/data/fromSetFile.ts` - `toTombstone`, `imageUrlsOf`, `unusedUrls` shared by both engines
- `app/src/data/engines/dexie/DexieEngine.ts`, `app/src/data/memory/MemoryRepositories.ts` - `removeSet`, tombstone-aware `getSet` and `addSet`
- `app/src/data/contract/cases.ts` - `imgUrl` on the builders and the `removeSet ...` cases
- `app/src/components/OverflowMenu.tsx`, `ConfirmDialog.tsx` - new components
- `app/src/components/PrimaryButton.tsx`, `SortingHeader.tsx`, `Icon.tsx`, `focusNode.ts` - destructive variant and `buttonRef`, `onRemove` and `moreButtonRef`, four icons, `focusNodeWhenReady`
- `app/src/app/set/[setNum].tsx` - `useRemoveSet` flow used by the ready screen and the new `EmptySet` screen
- `app/src/theme/tokens.ts` - `offline` constants
- `app/e2e/remove-set.spec.ts`, `app/src/components/__tests__/removeSet.test.tsx`, `DexieEngine.test.ts` - tests

## Decisions Made

- Tombstone helpers sit in `fromSetFile.ts` so Dexie and Memory cannot drift on the row shape or the URL ordering.
- `removeSet` reads the other live sets' images inside the same Dexie transaction, so the reference check sees one consistent state.
- Plan 05-06 hooks into `useRemoveSet`'s confirm handler (image-cache delete using `unusedImageUrls`, download cancel); the handler currently ignores the returned list.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] react-native-web Modal focus and Escape timing**
- **Found during:** Task 3
- **Issue:** The plan's `setTimeout(..., 0)` focus did not work: react-native-web renders Modal content hidden for its first commit (Cancel never received focus), keeps a closing Modal's focus trap alive through a 250 ms fade (focus did not return to More actions), and handles Escape only once the Modal is active (the menu ignored Escape while focus stayed on the trigger).
- **Fix:** Added `focusNodeWhenReady` (retries focus until it holds, web only); the menu focuses its first item on open; the dialog focuses Cancel and the set screen refocuses the trigger with it.
- **Files modified:** `app/src/components/focusNode.ts`, `ConfirmDialog.tsx`, `OverflowMenu.tsx`, `app/src/app/set/[setNum].tsx`
- **Commit:** `d1a0cf4`

**2. [Rule 3 - Blocking] Menu opened only after a measure callback**
- **Found during:** Task 3 (Jest)
- **Issue:** `measureInWindow` never calls back in Jest, so the menu never opened in the component test; on a real device an unanswered measure would also leave a tap with no result.
- **Fix:** The menu opens at once and stays invisible (opacity 0) until the trigger is measured.
- **Files modified:** `app/src/components/OverflowMenu.tsx`
- **Commit:** `d1a0cf4`

**3. [Rule 3 - Blocking] Escape e2e racing react-native-web's Modal activation**
- **Found during:** Task 3
- **Issue:** The Modal gets its `dialog` role and Escape listener one commit after the 250 ms fade-in ends; a key pressed in that gap is lost.
- **Fix:** The e2e waits for the Modal's `role="dialog"` wrapper and retries the Escape press with `toPass`. No product change.
- **Files modified:** `app/e2e/remove-set.spec.ts`

### Plan-shape notes

- `getSet` hiding tombstones landed in Task 1 (not Task 2): the Task 1 tracer proves "/set/1403-1 says this set isn't on this device", which needs it. The tombstone helpers were added to `fromSetFile.ts`, a file not in the plan's `files_modified`. `DexieEngine.test.ts` gained a tombstone-shape test.
- The failure line ("Couldn't remove this set...") is proven at component level only, as the plan states; `removeSet` rejection inside the route screen is not exercised.

**Total deviations:** 3 auto-fixed (1 bug, 2 blocking). **Impact:** no scope change; UI-SPEC copy unchanged.

## Issues Encountered

- Port 8100 was held by the parallel plan's Playwright server serving a different `dist`, so the first e2e run saw a stale build. Verification used a temporary Playwright config on another port (not committed); `persistence.spec.ts`, which hardcodes 8100, was re-run on the standard config once the port was free.
- `app/node_modules` in this worktree is a symlink to the main checkout's install (not committed).

## Known Stubs

None.

## Threat Flags

None. No new network endpoints or auth paths; removal is local to IndexedDB.

## Verification

- `npx tsc --noEmit`, `npx eslint .`, `npx prettier --check`: clean
- `npx jest --ci`: 21 suites, 483 tests pass (includes the removeSet contract cases on Memory and Dexie)
- `npx playwright test` (all specs, port 8109) plus `persistence.spec.ts` on 8100: all pass

## Next Phase Readiness

Plan 05-06 can read `RemovedSet.unusedImageUrls` from the `removeSet` call in `useRemoveSet` (`app/src/app/set/[setNum].tsx`) to delete cached images and cancel a running download. Plans 05-03 to 05-05 can use the `offline` tokens, the four icons and `PrimaryButton variant="destructive"`.

## Self-Check: PASSED
