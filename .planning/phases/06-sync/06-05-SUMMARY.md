---
phase: 06-sync
plan: 05
subsystem: sync-client
tags: [sync, key, merge, dexie, last-write-wins, settings, playwright-fake]

requires:
  - phase: 06-sync
    provides: "06-01 shared merge fixtures and the server contract; 06-03 undo/history contract"
provides:
  - "128-bit sync key (26 Crockford chars) created once at start, shown in Settings, sync on by default"
  - "Repositories.sync (readForSync with future-timestamp clamp, applyRemoteSet decided inside storage) and syncState.ensureSyncKey / syncEnabled on both engines"
  - "TypeScript merge that passes all 29 shared fixtures; document builder and reply guard; api client with status classification"
  - "single-flight sync engine, status store, SyncStartup, minimal Sync & backup card"
  - "Playwright sync fake (e2e/syncFake.ts) built on the TS merge"
affects: [06-06, 06-07, 06-08, 06-09, 06-10, 06-11, 06-14]

actuals:
  tokens: 23200
  tasks: 3
  commits: 5

tech-stack:
  added: []
  patterns:
    - "The remote-apply decision is one pure function (data/remoteApply.ts planRemote) that both engines call inside their own transaction against the freshly read row"
    - "removeSet's body is a shared inner function per engine, reused by the remote tombstone so the two cannot drift"
    - "The e2e fake imports the app's own merge, so specs see the rules of the real service"

key-files:
  created:
    - app/src/sync/key.ts
    - app/src/sync/merge.ts
    - app/src/sync/document.ts
    - app/src/sync/api.ts
    - app/src/sync/syncStore.ts
    - app/src/sync/syncEngine.ts
    - app/src/sync/SyncStartup.tsx
    - app/src/data/remoteApply.ts
    - app/src/components/SyncCard.tsx
    - app/e2e/syncFake.ts
    - app/e2e/sync-settings.spec.ts
    - app/src/sync/__tests__/key.test.ts
    - app/src/sync/__tests__/merge.test.ts
    - app/src/sync/__tests__/document.test.ts
    - app/src/sync/__tests__/api.test.ts
    - app/src/sync/__tests__/syncEngine.test.ts
  modified:
    - app/src/data/types.ts
    - app/src/data/repositories.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/contract/cases.ts
    - app/src/app/(tabs)/settings.tsx
    - app/src/app/_layout.tsx
    - app/scripts/serve-export.mjs
    - app/e2e/shell.spec.ts

key-decisions:
  - "A local tombstone newer than a remote live entry gives 'kept-local', not 'not-on-device', so a deliberately removed set is never offered for restore by an older remote entry"
  - "Applying a remote that wins but changes nothing (same clamped counts, same updatedAt, shopping flag and pile) reports 'unchanged', which makes a re-applied reply idempotent even when the remote count was clamped"
  - "checkDocument rejects all-digit set keys: they are no real set numbers and a JS object would iterate them first, out of code-unit order"
  - "keyProblem reports a bad character before a wrong length"
  - "Settings became a ScrollView so the footnote stays reachable when the card grows (see deviations)"

requirements-completed: [SYNC-01, SYNC-02, SYNC-06, SYNC-08]

coverage:
  - id: D1
    description: "First start creates one 128-bit Crockford key (also under a double start), shown in groups of 4 in Settings; sync on by default"
    requirement: SYNC-01
    verification:
      - kind: unit
        ref: "app/src/sync/__tests__/key.test.ts; contract cases ensureSyncKey (memory and dexie); syncEngine.test.ts#start stores one key"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-settings.spec.ts#a fresh app creates one sync key and backs up a tap"
        status: pass
    human_judgment: false
  - id: D2
    description: "Settings Sync & backup card text: Your sync key, the key, Creating your sync key..., Synced <time> / Not synced yet"
    requirement: SYNC-02
    verification:
      - kind: e2e
        ref: "app/e2e/sync-settings.spec.ts (key regex, sync-status text)"
        status: pass
    human_judgment: true
    rationale: "Copy, QR and the full card are plan 06-09; visual fit of the minimal card at small sizes was only checked at 320 px by the shell spec"
  - id: D3
    description: "TypeScript merge passes every shared fixture, incl. clock_ahead; client applies the reply per set inside storage and never overwrites a newer local tap"
    requirement: SYNC-06
    verification:
      - kind: unit
        ref: "app/src/sync/__tests__/merge.test.ts (29 fixtures)"
        status: pass
      - kind: unit
        ref: "app/src/data/contract/cases.ts applyRemoteSet cases (memory and dexie); syncEngine.test.ts#keeps a tap made while the PUT is held open"
        status: pass
    human_judgment: false
  - id: D4
    description: "Start sync: drain queue, upload full document with Authorization only, apply merged reply clamped; offline is not an error; error codes stored; single flight; keepalive only when hidden and small"
    requirement: SYNC-08
    verification:
      - kind: unit
        ref: "app/src/sync/__tests__/api.test.ts and syncEngine.test.ts"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-settings.spec.ts (both tests)"
        status: pass
    human_judgment: false

duration: not measured (a run interrupted once by an API limit and resumed)
completed: 2026-12-02
status: complete
plan_head_before: 09ebb41cfe043dfe1aec5064ee7528c2be727c31
plan_head_after: dc7605e
---

# Phase 6 Plan 05: Client sync core Summary

**A fresh app creates its 128-bit Crockford sync key, shows it in Settings, backs its sets up to /api/v1/progress at start and applies the merged reply set by set inside storage, so a tap made during the request is never overwritten; the TypeScript merge passes all 29 shared Rust fixtures.**

## Accomplishments

- Key: `generateKey` (16 `crypto.getRandomValues` bytes, two leading zero bits, 26 symbols), `cleanKey`, `formatKey`, `keyProblem`. `ensureSyncKey` is one storage transaction (Dexie) or a synchronous check-and-set (memory); `syncEnabled` (absent reads true) is copied by both engines' read paths.
- Data layer: `Repositories.sync.readForSync(nowIso)` (every row, tombstones included, found > 0 in code-unit order, future `updatedAt`/`deletedAt` clamped and stored in the same transaction) and `applyRemoteSet` (re-reads the row and parts inside the transaction; remote wins only when newer; counts `min(remote, required)`, absent part 0, unknown part ignored, piles and `partsFound` recomputed, remote `updatedAt` verbatim, `dataVersion`/`addedAt` kept; remote tombstone removes like `removeSet`; `not-on-device`, `kept-local`, `unchanged`). The decision lives in `data/remoteApply.ts`.
- Client: `merge.ts` (same total order as `merge.rs`), `document.ts` (`buildDocument`, `checkDocument`), `api.ts` (status classification, 15 s deadline, keepalive only for hidden pages and bodies up to 60,000 bytes, key only in the `Authorization` header, no result or thrown text carries it), `syncStore`, single-flight `syncEngine` (drain queue, upload, apply, dirty re-run, offline records nothing), `SyncStartup` (1 s delay, StrictMode-safe).
- UI and tooling: minimal `SyncCard` above the Settings rows; `serve-export.mjs` destroys the socket for `/api/` paths so specs without the fake see the app as offline; `e2e/syncFake.ts` (GET 404/200, PUT create or merge with the clock check, recorded requests, `failNext`, `setOffline`, `shared` mode).

## Task Commits

1. Task 1 (tracer): `882eae5` feat - key, repository methods, client, Settings card, fake and spec
2. Task 2 RED: `cd0725d` test - fixtures, key, document, api tests
3. Task 2 GREEN: `d4fac7d` feat - full merge rules
4. Task 3 RED: `bf03d55` test - contract cases and engine tests
5. Task 3 GREEN: `dc7605e` feat - remote tombstone branch (shared with removeSet) and the upload clamp

## TDD notes (honest account)

- **Task 1 (tracer)** carried a deliberate placeholder merge (newer `updatedAt` wins plus union; `sortFound` only) and no tombstone branch or clamp in the engines, so Tasks 2 and 3 had a real RED to start from.
- **Task 2 RED (`cd0725d`)**: before the code, `npx jest src/sync` gave 16 failures. Four were faults in my own tests (set-key order expectation, a keepalive body that was too small); I fixed those tests, re-ran, and the remaining 14 failures were the planned ones: 12 shared fixtures (03, 05, 07, 08, 09, 10, 18, 20, 22, 23, 27, 28) plus the tie-break and `compareFound` unit tests, all on the placeholder rules. The commit holds the corrected tests. GREEN replaced the placeholder with the full merge; all 29 fixtures pass.
- **Task 3 RED (`bf03d55`)**: 6 contract failures (3 cases on each of memory and Dexie): the two `readForSync` clamp cases and the remote-tombstone case. The other new contract cases (ensureSyncKey, syncEnabled, readForSync order, the other applyRemoteSet branches) and all 12 `syncEngine.test.ts` tests **passed immediately** because the tracer engine already implemented them, so for those there was no RED run. GREEN (`dc7605e`) fixed the 6.
- `plan` type is `execute`, not `tdd`; the `tdd-red-evidence` classifier was not run (Jest output, same as 06-01), the failures above are real Jest output.

## Verification (actual results)

- `npm --prefix app run typecheck`: clean. `npm --prefix app run lint`: clean. `prettier --check src e2e scripts`: clean.
- `npm --prefix app test`: 41 suites, 816 tests passed (79 in `src/sync`, 133 in `src/data`). Jest printed once "A worker process has failed to exit gracefully" on the full run; `src/sync` alone does not, and I did not trace it further.
- `RUMMAGE_DATA=fixture npm --prefix app run export:test` then `npm --prefix app run e2e -- --project=chromium`: 115 passed (default ports 8100/8101).
- Task 1 gate: `sync-settings.spec.ts`, `shell.spec.ts`, `storage-row.spec.ts` 17 passed before expanding.
- Acceptance greps: `syncEnabled` in DexieEngine 4, `ensureSyncKey` in repositories 1, `applyRemoteSet` 1, `SyncStartup` in _layout 2, `SyncCard` in settings 2, `/api/` in serve-export 1, `sendBeacon` outside comments 0, `localeCompare` outside comments in merge.ts 0, `fixtures/merge` in merge.test.ts present.
- Not run: `--project=pwa`; the Rust suite (untouched; the fixtures were read, not edited); a real device.

## Deviations from Plan

**1. [Rule 3 - Blocking] Settings is now a ScrollView and shell.spec.ts was adjusted**
- **Found during:** Task 1 verify. The Sync & backup card (142 px) pushed the Rebrickable footnote under the tab bar at 320 x 568, failing the existing `shell.spec.ts` 320 px test; no layout fits both on that screen.
- **Fix:** `settings.tsx` wraps its content in a ScrollView (bottom padding `space.xxl`); the shell spec now scrolls the footnote into view before asserting it is fully visible above the tab bar, and checks the "Set data" row instead of the build stamp being in view.
- **Files:** app/src/app/(tabs)/settings.tsx, app/e2e/shell.spec.ts (the latter is outside `files_modified`). **Commit:** 882eae5.

**2. [Rule 2 - Correctness] A newer local tombstone beats an older remote live entry ('kept-local')**
- The plan says a live remote for a set with no live local row is `not-on-device`; taken literally an older remote entry would offer a set the user removed here for restore (plan 06-10). A local tombstone that the remote does not beat gives `kept-local`; only a remote that wins gives `not-on-device`. Covered by a contract case.

**3. [Rule 1 - Bug] Re-applying a clamped reply**
- A remote that wins by tie-break but whose clamped result equals the local row would apply again forever; `planRemote` returns `unchanged` for a no-op apply (also pinned by the contract and engine tests).

Also: the e2e second test reads the key from Settings via `page.goto('/settings')` (the set screen has no tab bar) instead of a tab click; `checkDocument` also rejects all-digit set keys (decision above). `nowIso` stays unused by `applyRemoteSet`, as the plan says.

**Total deviations:** 3 (1 Rule 3, 1 Rule 2, 1 Rule 1). **Impact:** none on scope.

## Issues Encountered

- The first run was interrupted by an API limit and resumed from the uncommitted worktree state; nothing was lost.
- The sandboxed shell refuses compound git commands, so git calls were split; the per-plan ledger file under the git dir was not written. `commits: 5` and `plan_head_before` are measured against the base 09ebb41 given by the orchestrator (the SUMMARY commit comes after this count).
- Not verified: iOS/Safari behaviour (resume pull, keepalive, background push) and the visual look of the card; these are plans 06-06 and later and the SYNC-12 device check.

## Known Stubs

None. `SyncCard` is intentionally minimal (key and status only); the switch, Copy, QR and key rows are plan 06-09. `not-on-device` results are reported by the engine and not acted on yet (plan 06-10).

## Threat Flags

None beyond the plan's register. T-06-12 (CSPRNG key, unit-tested), T-06-13 (key only in the Authorization header; e2e asserts no query and no key in the body; api tests assert no key in results), T-06-14 (reply guard, clamp, unknown parts ignored), T-06-15 (decision inside the transaction; engine test holds the PUT open while a tap lands) and T-06-16 (keepalive only for small hidden pushes, single flight, no retry loop) are implemented.

## Next Phase Readiness

The engine exposes `sync(reason)`, `setEnabled`, `reload`, `subscribeResults` and `syncStore.revision`; plans 06-06 (triggers), 06-09 (full card), 06-10 (restore of `not-on-device` sets) and 06-14 (history entry using `nowIso` and `changed`) build on them. The Playwright fake supports `shared`, `failNext` and `setOffline` for those specs.

## Self-Check: PASSED

- Files exist: all `key-files.created` entries (checked by the commits listing and the passing suites).
- Commits 882eae5, cd0725d, d4fac7d, bf03d55, dc7605e are on the branch (`git log 09ebb41..HEAD`).
