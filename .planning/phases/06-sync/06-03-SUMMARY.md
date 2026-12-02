---
phase: 06-sync
plan: 03
subsystem: data
tags: [undo, history, dexie, paging, recent-changes, contract-tests]

requires:
  - phase: 03-sorting
    provides: delta-based clamped undo (D-07), the Recent changes sheet, the write queue
provides:
  - "Change undo variant { kind: 'undo'; delta; entryId } that deletes the undone history entry in the same storage transaction and writes no entry"
  - "HISTORY_KEEP = 200 and HISTORY_PAGE = 10 (replace HISTORY_LIMIT), listChanges(setNum, { limit?, beforeId? }) skipping legacy undo rows"
  - "SortingStore.undo / SortingActions.undo with entryId; actions.undo reports whether it applied"
  - "Recent changes sheet with Show older paging, row removal on Undo, focus handling, failed-undo restore and the History stays on this device. footnote"
affects: [06-05, 06-06, 06-10, 06-14]

actuals:
  tokens: 14400
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Undo is a delta plus the id of the entry it undoes; storage deletes the entry and a missing entry is a no-op, so a step cannot be undone twice"
    - "Paged reads by id (beforeId) with a one-page prefetch so Show older needs no spinner"

key-files:
  created: []
  modified:
    - app/src/data/types.ts
    - app/src/data/repositories.ts
    - app/src/data/changes.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/sorting/store.ts
    - app/src/sorting/createSorting.ts
    - app/src/components/RecentChangesSheet.tsx
    - app/src/sorting/__tests__/store.test.ts
    - app/src/sorting/__tests__/history.test.ts
    - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
    - app/src/components/__tests__/recentChanges.test.tsx
    - app/e2e/history.spec.ts

key-decisions:
  - "An undo whose entry no longer exists (or belongs to another part) returns { found: stored, entry: null } and writes nothing; an undo whose clamped count does not move still deletes its entry"
  - "The sheet reads a window of rows (one page, plus one page per Show older) after every stored write, so a write elsewhere never shrinks the list; undone ids stay hidden until their write fails"
  - "actions.undo returns a boolean so the sheet only drops a row that was really undone (writes frozen or a no-op count change keep the row)"

patterns-established:
  - "Prune check by index count first, primary keys fetched only when more than HISTORY_KEEP rows exist (keeps the tap write cheap at 200 entries)"

requirements-completed: [SYNC-06]

coverage:
  - id: D1
    description: "Undo applies the clamped opposite delta and deletes the undone entry in one transaction; no undo entry is written; a second undo of the same entry changes nothing (both engines)"
    requirement: "SYNC-06"
    verification:
      - kind: unit
        ref: "app/src/data/contract/cases.ts#undo deletes the entry it undoes (memory and dexie)"
        status: pass
      - kind: e2e
        ref: "app/e2e/history.spec.ts#undo removes the step and adds none"
        status: pass
    human_judgment: false
  - id: D2
    description: "Legacy stored undo rows are never listed and do not count toward a page; 200 entries kept per set; listChanges pages by beforeId"
    requirement: "SYNC-06"
    verification:
      - kind: unit
        ref: "app/src/data/engines/dexie/__tests__/DexieEngine.test.ts#never lists stored undo rows"
        status: pass
      - kind: unit
        ref: "app/src/data/contract/cases.ts#listChanges pages newest first by id; a set keeps exactly its newest 200 entries"
        status: pass
    human_judgment: false
  - id: D3
    description: "Recent changes sheet: Show older (10 per tap, correct accessible label, gone after the last page), footnote, failed undo restores the row with the retry banner"
    requirement: "SYNC-06"
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/recentChanges.test.tsx"
        status: pass
      - kind: e2e
        ref: "app/e2e/history.spec.ts#every step is reachable with Show older"
        status: pass
    human_judgment: false
  - id: D4
    description: "After Undo removes a row, focus lands on the next row's Undo or the sheet title and a screen reader announces it"
    verification:
      - kind: e2e
        ref: "app/e2e/history.spec.ts#undo removes the step and adds none (keyboard focus on the next Undo)"
        status: pass
    human_judgment: true
    rationale: "Screen-reader announcement is the Y9 populated backstop; only DOM focus is asserted, a VoiceOver check on the device is still needed"

duration: 55min
completed: 2026-12-02
status: complete
plan_head_before: fc007b8c8b3a65287b6282218907bd0fb229e61f
plan_head_after: 6934827bc614af9cb45a25e988549c44135e4c76
---

# Phase 6 Plan 03: Undo removes the step Summary

**Undo now applies the clamped opposite delta and deletes the step it undoes in the same Dexie/memory write (no new history entry, never twice), legacy undo rows are hidden, 200 steps are kept per set and the Recent changes sheet reaches every one of them 10 at a time with Show older.**

## Performance

- **Duration:** ~55 min
- **Completed:** 2026-12-02
- **Tasks:** 3 (Task 2 as RED then GREEN)
- **Files modified:** 14

## Accomplishments

- D-16: `Change` undo carries `entryId`; both engines delete that entry inside the existing transaction, write no entry, and treat a missing or foreign entry as a no-op. The sheet drops the row in the same state update and moves focus to the next row's Undo (or the title); a failed write puts the row back and shows the usual retry banner.
- D-17: `HISTORY_KEEP = 200`, `HISTORY_PAGE = 10`, `listChanges(setNum, { limit, beforeId })` (newest first by id, legacy undo rows skipped and not counted). The sheet prefetches the next page so `Show older` appends instantly, labelled `Show 10 older changes` or `Show older changes`, and disappears after the last page.
- Footnote is `History stays on this device.`; the empty state is unchanged and returns after undoing the only step.

## Task Commits

1. **Task 1: tracer, undo removes the step end to end** - `bfc09fb` (feat)
2. **Task 2 RED: contract cases for undo, legacy rows, paging, 200 kept** - `3faeba9` (test)
3. **Task 2 GREEN: listChanges paging by id** - `efd36ae` (feat)
4. **Task 3: the sheet (Show older, focus, failed undo, footnote)** - `6934827` (feat)

Tracer gate: the Task 1 `<verify>` (typecheck, lint, Jest for data/sorting/components, fixture export, history + sorting e2e) was re-run end to end before expanding; all green.

## Files Created/Modified

See `key-files` above. No new files; STATE.md and ROADMAP.md untouched (orchestrator owns them).

## Decisions Made

See `key-decisions`. The 200-entry prune counts all stored rows of the set (legacy undo rows included); they are only hidden from listing.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Updated `history.test.ts` for the removed `HISTORY_LIMIT`**
- **Found during:** Task 1
- **Issue:** `app/src/sorting/__tests__/history.test.ts` imported `HISTORY_LIMIT`, which the plan removes (acceptance: 0 mentions in repositories.ts); the file is not in `files_modified`.
- **Fix:** it now asserts `HISTORY_PAGE === sorting.historyLimit === 10` and `HISTORY_KEEP === 200`.
- **Files modified:** app/src/sorting/__tests__/history.test.ts
- **Committed in:** bfc09fb

**2. [Rule 2 - Missing critical] `actions.undo` returns a boolean**
- **Found during:** Task 3
- **Issue:** the sheet removes a row optimistically; with writes frozen (CR-01 update reload) or a no-op count change the action does nothing, so the row would vanish without an undo.
- **Fix:** `SortingActions.undo(key, delta, entryId): boolean`; the sheet drops the row only when it returns true. Compatible with the plan's signature.
- **Files modified:** app/src/sorting/createSorting.ts, app/src/components/RecentChangesSheet.tsx
- **Committed in:** 6934827

**3. [Rule 3 - Blocking] Task 2 RED had fewer failures than expected**
- The undo cases already passed because Task 1 (the tracer) had implemented undo in both engines; the RED run failed on the paging, 200-kept and legacy-row cases (5 failures), which is the behaviour Task 2 added.

---

**Total deviations:** 3 (1 Rule 2, 2 Rule 3). **Impact:** none on scope; all needed for correctness or to keep the suite compiling.

## Issues Encountered

- Port 8100 was held by another executor's Playwright run, so my first runs of `history`/`a11y`/`save-failure` failed with `ERR_ABORTED`/`ERR_CONNECTION_REFUSED`. I re-ran them on a private port with a temporary, uncommitted copy of `playwright.config.ts` (deleted afterwards): all passed. `e2e/persistence.spec.ts` hard-codes `localhost:8100`, so it failed on that private port and passed (1/1) on the stock config once the port was free.
- Not verified: the pwa Playwright project (`--project=pwa`) was not run; the plan's `--project=chromium` verification was.
- The Y9 screen-reader announcement after Undo (backstop) needs a VoiceOver check on the device; only DOM focus is asserted in e2e.

## Verification Results

- `npm --prefix app test`: 35 suites, 702 tests passed
- `npm --prefix app run typecheck`, `npm --prefix app run lint`: clean; `prettier --check` clean on source and e2e
- `RUMMAGE_DATA=fixture npm --prefix app run export:test` then chromium e2e: 107/108 on the private port, the one failure being `persistence.spec.ts` (hard-coded 8100) which passes alone on the stock config; history.spec.ts (6), sorting, a11y and save-failure all pass
- Acceptance greps: `entryId` in types.ts (1), `HISTORY_KEEP = 200` (1), `HISTORY_LIMIT` in repositories.ts (0), `beforeId` in repositories.ts (2), footnote (1), old footnote (0), `Show 10 older changes` in the sheet (1)

## Known Stubs

None.

## Threat Flags

None. No new network, auth or file surface; history stays local and is not part of the sync document.

## Next Phase Readiness

The undo/paging contract is in place for 06-05, 06-06, 06-10 and 06-14. Plans adding a `Synced from another device` entry kind must keep `listChanges` filtering and the `entryId` undo contract in mind.

## Self-Check: PASSED
