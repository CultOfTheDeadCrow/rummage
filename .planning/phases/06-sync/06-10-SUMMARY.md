---
phase: 06-sync
plan: 10
subsystem: sync-restore
tags: [sync, restore, dexie, offline-images, playwright, progress-ring]

requires:
  - phase: 06-sync
    provides: "06-05 applyRemoteSet and the sync engine results; 06-06 triggers; 06-08 SyncStartup wiring; 06-09 Sets revision reload"
provides:
  - "sync.restoreSet(file, remote, nowIso): one transaction writes the set row and part rows with counts clamped to required (both engines, contract cases)"
  - "restorer (pool of 2, code-unit order, offline waiting, failure with Retry, image hand-off, removal release) wired to the sync engine's results"
  - "in-memory restoreStore and useRestoreEntries for the Sets list"
  - "releaseRemovedSet: cancel a removed set's downloads, then drop its unused images"
  - "RestoringSetCard in its three states and ProgressRing pending"
affects: [06-11, 06-12, 06-13, 06-14]

actuals:
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "The rows a restore writes come from one pure function (data/remoteApply.ts restoredRows) that both engines call inside their own transaction"
    - "applyRemoteSet's body is a shared inner function per engine, reused by restoreSet for a set that is already live"
    - "Restore state lives in a tiny external store like offlineStore and syncStore, in memory only"

key-files:
  created:
    - app/src/sync/restore.ts
    - app/src/sync/restoreStore.ts
    - app/src/offline/releaseRemovedSet.ts
    - app/src/sync/__tests__/restore.test.ts
    - app/e2e/sync-restore.spec.ts
  modified:
    - app/src/data/repositories.ts
    - app/src/data/remoteApply.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/sync/SyncStartup.tsx
    - app/src/components/SetsList.tsx
    - app/src/components/SetCard.tsx
    - app/src/components/ProgressRing.tsx

key-decisions:
  - "restoreSet over a local tombstone restores only when the remote beats it (planRemote says not-on-device); a newer local tombstone gives 'kept-local' and a remote tombstone gives 'unchanged', so a deliberately removed set is never brought back by an older entry (same rule as 06-05)"
  - "A waiting or failed card whose set a later sync no longer reports as missing is cleared (added by hand meanwhile, or removed elsewhere)"
  - "Queued and running restores both show 'restoring'; images are handed to the downloader as each restore completes, and the downloader itself serialises sets in the order it receives them"
  - "The card title is the set number until the set file arrives; the restoring entry's name stays null because the app keeps no set index (plan's flagged assumption)"

requirements-completed: [SYNC-06, SYNC-07]

coverage:
  - id: D1
    description: "A set on the server but not on the device appears at once as a restoring card (words only, empty ring, disabled), downloads, gets clamped counts and saves its images"
    requirement: SYNC-07
    verification:
      - kind: e2e
        ref: "app/e2e/sync-restore.spec.ts#a set from the server is restored with clamped counts"
        status: pass
    human_judgment: false
  - id: D2
    description: "restoreSet is atomic and clamps: min(remote, required), absent 0, unknown parts ignored, remote updatedAt, addedAt now; live row runs the applyRemoteSet decision; tombstones honoured"
    requirement: SYNC-07
    verification:
      - kind: unit
        ref: "app/src/data/contract/cases.ts restoreSet cases (memory and dexie)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Pool of 2 in code-unit order, invalid set numbers never fetched, offline waits, other failures wait for Retry, no duplicate starts, removal cancels then drops"
    requirement: SYNC-07
    verification:
      - kind: unit
        ref: "app/src/sync/__tests__/restore.test.ts (11 tests)"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-restore.spec.ts (offline waits, a failure offers Retry, removed on another device)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A half-restored set is never pushed: while the set file is held, a background push carries no entry for the set and the server keeps the other device's counts"
    requirement: SYNC-07
    verification:
      - kind: e2e
        ref: "app/e2e/sync-restore.spec.ts#a half-restored set is never pushed"
        status: pass
    human_judgment: false
  - id: D5
    description: "Y8 populated: a fresh install restored from a key shows every set, each downloads, counts match the other device"
    requirement: SYNC-12
    verification:
      - kind: backstop
        ref: "SYNC-12 device check (not run here)"
        status: not-run
    human_judgment: true
    rationale: "Needs two real devices and iOS Safari; plan 06-13 adds the key entry that leads here"

duration: not measured
completed: 2026-12-02
status: complete
plan_head_before: e87b42e8461c2c0de1c373e554928f15e4a90c6d
plan_head_after: c83091b854f96c83bc8d85feab9e017de4d0fd62
commits: 4
---

# Phase 6 Plan 10: Restore sets from sync Summary

**A set that exists on the server but not on this device shows up in the Sets list at once as a restoring card, downloads its set file, lands with counts clamped to what it needs through one atomic `sync.restoreSet` transaction, and hands its images to the Phase 5 downloader; a set another device removed leaves this one and frees its images.**

## Accomplishments

- `SyncRepository.restoreSet(file, remote, nowIso)` in both engines. One transaction (Dexie) or one synchronous step (memory) writes the set row and every part row, so a half-restored set (a row with zero counts that a sync could push) never exists. The rows come from `restoredRows` in `data/remoteApply.ts`: each count is `min(remote, required)`, an absent part is 0, an unknown remote part is ignored, `updatedAt` is the remote's, `onShoppingList` and `currentPile` come from the remote, `addedAt` is now. A live row runs the `applyRemoteSet` decision in the same transaction instead.
- `restore.ts`: `handle(batch)` takes every `not-on-device` result with a live remote entry and a valid set number (`isValidSetNum`), shows it as `restoring` at once, and runs the set files through a pool of `RESTORE_POOL_SIZE = 2` in code-unit order. Offline gives `waiting` (retried by the next sync), any other failure gives `failed` (retried only by Retry), a set already restoring is never started twice, and a `removed` result calls `releaseRemovedSet` (cancel, then drop) and bumps the revision. `SyncStartup` creates the app restorer and subscribes it to the engine's results.
- `restoreStore.ts` (in memory only, stable sorted snapshot, `useRestoreEntries`), `releaseRemovedSet.ts` (never rejects).
- UI: `ProgressRing pending` (empty track, no percent text, hidden from assistive tech); `RestoringSetCard` (set number as the title, `Restoring your counts…` / `Waiting for a connection to restore this set` / `Couldn't restore this set` plus a sibling secondary `Retry` labelled `Retry restoring <set number>`; disabled; labels `<title>, restoring from sync` and so on); `SetsList` shows restoring cards above the stored ones, and instead of the empty line when nothing is stored yet.

## Task Commits

1. Task 1 (tracer): `5569685` feat - restoreSet in both engines, restorer happy path, store, restoring card, e2e "restored with clamped counts"
2. Task 2 RED: `535a241` test - restoreSet contract cases and restore.test.ts (with a no-op `releaseRemovedSet` stub so the tests fail on behaviour)
3. Task 2 GREEN: `7250a50` feat - live-row and tombstone decision in restoreSet, pool, waiting, failed, Retry, removal release
4. Task 3: `c83091b` feat - waiting, failed and Retry card states and the other four e2e tests

## TDD notes (honest account)

- Plan type is `execute` with `tdd` only on Task 2; the `tdd-red-evidence` classifier was not run (Jest output).
- The tracer deliberately carried a placeholder: `restoreSet` handled only "no live row" (a live row gave `unchanged`, a tombstone was always replaced), and the restorer was sequential with no pool, no waiting or failed state, no Retry and no removal release.
- **RED (`535a241`)**: 4 contract failures (2 on memory, 2 on Dexie: "keeps a newer local tombstone" and "live local row") and 6 restore.test.ts failures (pool/order, offline waiting, failure and Retry, stale waiting entry, removal release, `releaseRemovedSet`). Three of the five new contract cases (empty store, empty remote list, replacing an older tombstone) and five restore tests passed immediately because the tracer already implemented them, so for those there was no RED run.
- **GREEN (`7250a50`)**: all 11 restore tests and all 153 data tests pass.

## Verification (actual results)

- `npm --prefix app run typecheck`: clean. `npm --prefix app run lint`: clean. `prettier --check src e2e scripts`: clean.
- `npm --prefix app test`: 46 suites, 893 tests passed (restore.test.ts 11, `src/data` 153).
- `RUMMAGE_DATA=fixture npm --prefix app run export:test`, then Playwright chromium project on my own port 8110 through a temporary uncommitted config (deleted before the final commit): 132 of 133 passed on the full run. The one failure, `persistence.spec.ts`, hard-codes `http://localhost:8100` in its own `launchPersistentContext`, so it cannot reach a server on 8110; a temporary copy pointed at 8110 passed. Not caused by this plan.
- Task gates: `sync-restore.spec.ts` (5 tests), `sets-list.spec.ts`, `a11y.spec.ts`, `offline-prefetch.spec.ts` all pass.
- Acceptance greps: `restoreSet` in repositories.ts 1+, `useRestoreEntries` in SetsList.tsx 1+, `pending` in ProgressRing.tsx 1+, `RESTORE_POOL_SIZE = 2` in restore.ts 1, `Waiting for a connection to restore this set` in SetCard.tsx 1, `Retry restoring` in SetCard.tsx 1+.
- Not run: `--project=pwa`, the Rust suite (untouched), any real device or iOS Safari (SYNC-12 device check, Y8 populated backstop).

## Deviations from Plan

**1. [Rule 3 - Blocking] `data/remoteApply.ts` modified (outside `files_modified`)**
- Both engines need the same row-building rules, so `restoredRows` lives next to `planRemote` instead of being written twice. **Commit:** 5569685.

**2. [Rule 1 - Bug] restoreSet over a tombstone honours a newer local tombstone**
- The plan says no live row "(none or a tombstone)" writes the rows. Taken literally, a user's removal that raced the restore would be undone by an older remote entry. restoreSet asks `planRemote` first: only `not-on-device` (the remote beats the tombstone) restores; otherwise it gives `kept-local` or `unchanged`, matching 06-05's rule. Pinned by a contract case. **Commit:** 7250a50.

**3. [Rule 2 - Correctness] Stale waiting and failed cards are cleared**
- A waiting or failed card for a set a later sync no longer reports as missing (added by hand, or removed elsewhere) would stay on screen forever. `handle` clears it. Covered by a unit test. **Commit:** 7250a50.

**4. Task 1 e2e image assertion differs from the plan's wording**
- The plan expects the restored card to show `Saving for offline`. The offline downloader saves one set at a time in the order it receives them, and 1403-1 sorts before 65415-1, so with held images the Racing Leopard card shows `Saving for offline` and the Bionicle card shows `Waiting to save for offline`. The spec asserts that pair (it also proves the one-set-at-a-time ordering). **Commit:** 5569685.

Also: `RestoringSetCard` takes an optional `name` prop (the title falls back to the set number) beyond the plan's `{ setNum, state, onRetry }`; the `releaseRemovedSet` test lives inside `restore.test.ts` (no separate file); `releaseRemovedSet` accepts an optional `downloads` argument for tests.

**Total deviations:** 4 (1 Rule 3, 1 Rule 1, 1 Rule 2, 1 test wording). **Impact:** none on scope.

## Issues Encountered

- The sandbox refuses some compound or heredoc shell commands, so file edits were made with the editing tools and git calls were split.
- `playwright.config.ts` pins ports 8100/8101 and reuses an existing server; specs ran through a temporary config on 8110 with `reuseExistingServer: false`, deleted before the final commit. No server of mine is left running.

## Known Stubs

None.

## Known limitations (not defects of the plan, worth a look at the device check)

- Between the restore finishing (the card entry is cleared) and the Sets list finishing its reload on the revision bump, the card can briefly disappear for a frame or two. Not observed to be user-visible in Chromium; not checked on a device.
- Images are handed to the downloader in restore-completion order, which equals code-unit order unless two restores in the pool finish out of order.
- A set whose `dataVersion` differs from the served file is restored from the currently served file with counts clamped to it (CONTEXT default; Phase 8 owns refresh).

## Threat Flags

None beyond the plan's register. T-06-25 (only `isValidSetNum` set numbers are fetched; `fetchSetFile` also checks the file with `checkSetFile`; unit test with `../x` and `a/b`), T-06-26 (one transaction; e2e "a half-restored set is never pushed") and T-06-27 (pool of 2; images through the paced downloader) are implemented.

## Next Phase Readiness

Plan 06-13's key entry can end in a sync whose results the restorer already acts on. `getSyncEngine().subscribeResults` still has a single new subscriber (the restorer); plan 06-14's history entry can use the same results.

## Self-Check: PASSED

- Files exist: app/src/sync/restore.ts, app/src/sync/restoreStore.ts, app/src/offline/releaseRemovedSet.ts, app/src/sync/__tests__/restore.test.ts, app/e2e/sync-restore.spec.ts.
- Commits 5569685, 535a241, 7250a50, c83091b are on the branch (`git log e87b42e..HEAD`).
