---
phase: 06-sync
plan: 14
subsystem: sync
tags: [sync, sorting-store, live-merge, history, dexie, playwright]

requires:
  - phase: 06-sync
    provides: "applyRemoteSet and the engine's subscribeResults (06-05), the history sheet and listChanges (06-03), SyncStartup with the restorer (06-10)"
provides:
  - "'sync' history kind written or coalesced by applyRemoteSet in both engines, in the merge's own transaction"
  - "syncBridge: registerOpenSet(setNum, handler) and deliverResults(batch) hand merge results to the mounted sorting"
  - "SortingStore.applyRemote(key, found): shows merged counts on idle keys only"
  - "useSortingSet ready state fields remoteUpdate and removedElsewhere; no-op actions after a removal elsewhere"
  - "screen copy: Counts updated from another device. / This set was removed on another device. / Synced from another device"
  - "e2e/sync-two-devices.spec.ts: six tests of two contexts on one key"
affects: [06-15, phase-07-shopping-list]

actuals:
  tokens: 12000
  tasks: 3
  commits: 4
plan_head_before: 26d1e2860a9183d23671123ea6a592668322daca
plan_head_after: f697714e3b031f9adeeaaad9a139cd1fabaa9612

tech-stack:
  added: []
  patterns:
    - "Open-set registry (module-level Map of Sets) between the engine and the mounted screen, no React context"
    - "Derived announcement text instead of an effect that sets state (eslint react-hooks/set-state-in-effect)"

key-files:
  created:
    - app/src/sync/syncBridge.ts
    - app/e2e/sync-two-devices.spec.ts
  modified:
    - app/src/data/types.ts
    - app/src/data/repositories.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/sorting/history.ts
    - app/src/sorting/store.ts
    - app/src/sorting/useSortingSet.ts
    - app/src/sync/SyncStartup.tsx
    - app/src/components/RecentChangesSheet.tsx
    - "app/src/app/set/[setNum].tsx"
    - app/src/sorting/__tests__/store.test.ts
    - app/src/sorting/__tests__/history.test.ts
    - app/src/sorting/__tests__/useSortingSet.test.tsx
    - app/src/components/__tests__/recentChanges.test.tsx

key-decisions:
  - "store.applyRemote acts only when shown === stored; a key with a tap waiting is left to its own settle, which reads the merged database value plus the tap's delta"
  - "The sync entry coalesces by updating `at` and `to` only; `from` stays the total before the first merge of the run"
  - "A merge that changes no count (only shopping flag or pile) writes no entry and sends no event to the open set"
  - "restoreSet over a live row writes a sync entry like applyRemoteSet (same decision); restoring a missing set writes none"
  - "The removed-elsewhere state replaces the whole sorting screen with the missing-set layout and swaps the actions for no-ops, so the Recent changes sheet and part detail go with it"

patterns-established:
  - "History rows that name no part (partNum '') must never reach store.getFound: undoState() in the sheet is the one place that reads a row's part"

requirements-completed: [SYNC-06, SYNC-08, SYNC-12]

coverage:
  - id: D1
    description: "The open set shows the other device's counts live (tile, rings, summary, footer) with no reload, and screen readers hear Counts updated from another device."
    requirement: SYNC-08
    verification:
      - kind: e2e
        ref: "app/e2e/sync-two-devices.spec.ts#the open set updates live from the other device"
        status: pass
      - kind: unit
        ref: "app/src/sorting/__tests__/useSortingSet.test.tsx#puts the merged counts into the store and counts the update"
        status: pass
    human_judgment: false
  - id: D2
    description: "A tap still waiting in the write queue is never touched by a live update; a tap made during a held sync request survives the reply."
    requirement: SYNC-12
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/store.test.ts#changes nothing on a key with a tap waiting, and the tap settles on the merged count plus its delta"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-two-devices.spec.ts#a local tap is never reverted by a merge"
        status: pass
    human_judgment: false
  - id: D3
    description: "Each merge that changed counts leaves one Synced from another device entry, written in the merge transaction, coalesced, with no Undo, and never part of the sync document."
    requirement: SYNC-06
    verification:
      - kind: integration
        ref: "app/src/data/contract/cases.ts#applyRemoteSet that changes counts adds one sync history entry in the same transaction (memory and Dexie)"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-two-devices.spec.ts#a merge adds one Synced from another device line"
        status: pass
    human_judgment: false
  - id: D4
    description: "The selected pile does not move on a merge; a set removed on another device shows the removed message with Back; two devices converge on the same counts."
    requirement: SYNC-12
    verification:
      - kind: e2e
        ref: "app/e2e/sync-two-devices.spec.ts#the selected pile does not move, a set removed on another device closes here, both devices end with the same counts"
        status: pass
    human_judgment: false
  - id: D5
    description: "Tapping on an iPad while an iPhone syncs never loses or reverts a tap on real devices, and concurrent syncs of one key lose no tap (SYNC-12 device check)."
    requirement: SYNC-12
    verification: []
    human_judgment: true
    rationale: "Two real devices on real networks and Safari timing; the Playwright contexts share one fake server and one machine."

duration: 50min
completed: 2026-12-06
status: complete
---

# Phase 6 Plan 14: Live merge into the open set Summary

**The set open on screen follows the other device through a sync bridge and `store.applyRemote` (idle keys only), each merge leaves one coalesced, non-undoable "Synced from another device" history line written in the merge transaction, and a set removed elsewhere closes with a message and Back.**

## Performance

- **Duration:** about 50 min (most of it Expo exports and Playwright runs)
- **Completed:** 2026-12-06
- **Tasks:** 3
- **Files modified:** 17 (2 new)

## Accomplishments

- Live update: `SyncStartup` hands every engine result batch to `deliverResults`; the mounted `useSortingSet` registers its set with `registerOpenSet`, applies each changed part with `store.applyRemote` and bumps `remoteUpdate`; the screen announces `Counts updated from another device.` in its existing polite live region. No remount, no scroll reset, no toast. A merge that completes a part marks it pending, so it moves only after the normal move delay.
- No reverted tap: `applyRemote` does nothing for a key whose shown count differs from its stored count; the tap's own settle shows the merged database count plus its delta.
- History: `ChangeKind` gains `'sync'`. `applyRemoteSet` (and `restoreSet` over a live row) add one entry `{partNum '', colorId 0, empty names, from partsFoundBefore, to partsFoundAfter}` inside the same transaction, or update the newest entry's `at` and `to` when it is already a sync entry. No count change, no entry. The sheet row has a `refresh` icon and no Undo button or empty slot.
- Removed elsewhere: a `removed` result for the open set sets `removedElsewhere`; the screen shows `This set was removed on another device.` with Back and no grid, and the actions become no-ops.
- Six Playwright tests with two browser contexts on one shared fake server (live update, one history line, tap during a held request, pile kept, convergence, removal).

## Task Commits

1. **Task 1: tracer, the iPad's open set shows the iPhone's counts as they arrive** - `f66d6a1` (feat)
2. **Task 2: Synced from another device history entry and the store rules under test** - `adcaca8` (feat)
3. **Task 3: two-device rules in the browser** - `ec45182` (feat)
4. **Task 3 follow-up: sample the tile inside the page** - `f697714` (test)

**Plan metadata:** committed with this SUMMARY (docs: complete plan).

_Task 2 is marked `tdd="true"` but its tests were written after the implementation in the same task, so there was no separate RED commit. I checked that the tests detect the feature by disabling `recordSyncEntry` in the memory engine: 4 contract cases failed, then I restored it._

## Files Created/Modified

- `app/src/sync/syncBridge.ts` - open-set registry: `registerOpenSet`, `deliverResults`
- `app/src/sorting/store.ts` - `applyRemote(key, found)`
- `app/src/sorting/useSortingSet.ts` - registers the open set, `remoteUpdate`, `removedElsewhere`, no-op actions
- `app/src/app/set/[setNum].tsx` - derived live-region text, removed-elsewhere layout
- `app/src/data/engines/dexie/DexieEngine.ts`, `app/src/data/memory/MemoryRepositories.ts` - sync entry write and coalescing in the merge transaction; Dexie's history prune factored into `pruneHistory`
- `app/src/data/types.ts`, `app/src/data/repositories.ts` - `'sync'` kind and the documented rule
- `app/src/sorting/history.ts`, `app/src/components/RecentChangesSheet.tsx` - words, disabled undo, sync row, `undoState()`
- `app/src/data/contract/cases.ts` and the unit tests listed in the frontmatter
- `app/e2e/sync-two-devices.spec.ts` - the six two-device tests

## Decisions Made

See `key-decisions` in the frontmatter. Remote `currentPile` is stored by the merge but the open screen never reads it, so the user is not moved (UI-SPEC default 7); it applies the next time the set opens.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The Recent changes sheet threw on a sync row**
- **Found during:** Task 3 (e2e "a merge adds one Synced from another device line" failed: the row never rendered)
- **Issue:** `ChangeRow` and `undoIsDisabled` called `store.getFound('|0')` for the sync entry's empty part key, and the store throws for an unknown key. The existing comment claimed unknown parts were handled, but only `store.part()` was inside the try.
- **Fix:** One `undoState(store, entry)` helper reads the part inside a try and short-circuits sync entries; both the row and the focus-after-undo logic use it.
- **Files modified:** `app/src/components/RecentChangesSheet.tsx`
- **Verification:** new component test in `recentChanges.test.tsx` (sync row, no Undo, the step row below it keeps its Undo) and the e2e test pass.
- **Committed in:** `ec45182`

**2. [Rule 3 - Blocking] eslint `react-hooks/set-state-in-effect` rejected the announcement effect**
- **Found during:** Task 1
- **Issue:** the plan's "live region says X when remoteUpdate changes" written as an effect that calls `setAnnouncement` fails lint.
- **Fix:** the announcement text is derived: the pile-sort note stores the `remoteUpdate` value at the time it was set, and a later merge wins by comparison.
- **Files modified:** `app/src/app/set/[setNum].tsx`
- **Committed in:** `f66d6a1`

---

**Total deviations:** 2 auto-fixed (1 bug, 1 blocking)
**Impact on plan:** no scope change.

## Issues Encountered

- The worktree has no `node_modules`; I symlinked `app/node_modules` to the main checkout's (untracked, not committed).
- Port 8100 was taken by the parallel plan 06-13's Playwright run. To keep each run on its own build I ran Playwright through an untracked copy of the config on ports 8200/8201 (`app/playwright.local.config.ts`, not committed) with `TMPDIR` set to the scratchpad for the pwa project's dist copy. See the verification note below for what that means for `persistence.spec.ts`.
- Known narrow gap, not closed: the open set registers with the bridge in an effect after its load. A merge that applies in the few milliseconds between the parts read and that registration would not be shown until the set is reopened. The database is still right.
- Known narrow gap, not closed: a set with no parts (`empty` status) is not registered, so a removal elsewhere is not shown on that screen until it is reopened.

## Verification

- `npm --prefix app test`: 46 suites, 951 tests pass. `typecheck`, `lint` and `prettier --check` clean.
- Playwright (chromium project, own ports): `sync-two-devices` 6/6, `history` 6/6, `a11y` 4/4, `sorting` 4/4, `perf-guard` 1/1.
- Full Playwright suite, both projects (chromium and pwa), 157 tests: 155 passed on the first run. The two failures were `persistence.spec.ts` (it hard-codes port 8100, which my run did not serve because that port belonged to the parallel plan's run; it passed 1/1 on the standard config once the port was free) and my own test "a local tap is never reverted by a merge" (it sampled the tile from Playwright and got 2 samples in 3 s under load). I moved the sampling into the page (`f697714`); the chromium project then passed `persistence` and all six `sync-two-devices` tests on the standard config and ports.
- I did not re-run the whole 157-test suite after the sampling change; the changed test and `persistence` were re-run, and no application code changed in that commit.

## Known Stubs

None.

## Threat Flags

None. The new surface is in-process (a module registry fed by the engine); no new endpoint, auth path or schema at a trust boundary. T-06-37 (a merge reverting a tapped count) is mitigated by `applyRemote`'s idle-key rule plus the in-transaction merge decision, and covered by the store unit test and the held-request e2e. T-06-38 (history leaving the device) is covered by a contract case that `readForSync` carries only the set row and its counts.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Ready for 06-15. The two SYNC-12 device checks (iPad taps while the iPhone syncs, simultaneous syncs of one key) remain a human check on real devices.
- Per-set last write wins still holds: two devices that edit the same set at the same moment keep one device's whole set entry (the spec rules out per-part merging). This plan guarantees that a device never reverts its own newer tap.

---
*Phase: 06-sync*
*Completed: 2026-12-06*

## Self-Check: PASSED

- FOUND: `app/src/sync/syncBridge.ts`, `app/e2e/sync-two-devices.spec.ts`
- FOUND commits: `f66d6a1`, `adcaca8`, `ec45182`, `f697714`
