---
phase: 02-app-skeleton-and-storage-spike
plan: 08
subsystem: storage
tags: [dexie, indexeddb, repositories, migrations, playwright, storage-spike]
requires:
  - phase: 02-app-skeleton-and-storage-spike
    provides: "02-07 engine pick (Dexie, spares not stored), 02-02 repository contract, 02-05 spike harness, 02-06 synthetic set"
provides:
  - "createRepositories.web.ts backed by Dexie on the `rummage` database, with complete sets, progress and syncState repositories"
  - "DEXIE_VERSIONS append-only migration list with a tested version-1 to version-2 upgrade"
  - "persistence e2e (close and reopen a browser profile) and a desktop perf guard (tap p95 < 32 ms, 1,500-row load < 600 ms)"
  - "docs/storage-spike.md closed: Decision, Round 2 results, Phase 4 COOP/COEP conclusion, What was removed"
affects: [phase-3, phase-4, phase-5, phase-6]
actuals:
  tokens: 40000
  tasks: 3
  commits: 3
plan_head_before: 58dfd1fc2ad6b849fe0c041cb5ac3bae89bed6f8
plan_head_after: 6f9197fe5ccbbd6cc7c079ef8aa8a2c074e04ad5
key-files:
  created:
    - app/src/data/engines/dexie/schema.ts
    - app/e2e/persistence.spec.ts
    - app/e2e/perf-guard.spec.ts
    - app/e2e/synthetic.ts
  modified:
    - app/src/data/createRepositories.web.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
    - app/src/data/engines/types.ts
    - app/src/data/contract/cases.ts
    - app/src/spike/engines.ts
    - app/src/spike/SpikeScreen.tsx
    - app/src/spike/bench.ts
    - app/src/spike/report.ts
    - app/src/spike/__tests__/harness.test.ts
    - app/e2e/spike.spec.ts
    - app/metro.config.js
    - app/package.json
    - app/package-lock.json
    - docs/storage-spike.md
  deleted:
    - app/src/data/engines/sqlite/SqliteEngine.ts
key-decisions:
  - "Adopted engine: Dexie (IndexedDB) on the `rummage` database, never a spike database (user pick in 02-07)"
  - "Spares: not stored, so the data model, fromSetFile.ts and repositories.ts are unchanged"
  - "SpikeEngine is now Repositories plus lifecycle, so the spike page runs the whole contract (allCases) in the browser"
  - "COOP/COEP stay as optional hardening: Phase 4 keeps them on the host (require-corp), Phase 5's service worker passes them through; the app no longer depends on crossOriginIsolated"
requirements-completed: [APP-02, APP-04, SETS-01, SETS-03]
status: complete
---

# Phase 2 Plan 08: Adopt Dexie, delete expo-sqlite, close the spike record

**Dexie now backs `createRepositories.web.ts` on the `rummage` database: a set added through Add set survives closing and reopening the browser profile, the engine passes the full 12-case contract and a tested migration path, expo-sqlite is gone from code and dependencies, and `docs/storage-spike.md` records the decision.**

## Adopted engine and branch applied

Engine: Dexie (IndexedDB). Spares: not stored. Only the matching branch of each task was applied.

## Tasks

| Task | Commit | What |
| --- | --- | --- |
| 1 (tracer) | `22764f1` | `createDexieRepositories('rummage')` with `listSets` (deletedAt null, addedAt descending then setNum ascending) and `syncState` (row id 1 of `sync_state`); `createRepositories.web.ts` returns it and the memory return is gone; `e2e/persistence.spec.ts` adds Racing Leopard, closes a `launchPersistentContext` profile, reopens it and finds "Racing Leopard" and "1403-1 · 3 parts" |
| 2 | `8ba9e8c` | `schema.ts` with `DEXIE_VERSIONS` and `applyVersions`; Jest runs the full contract plus a migration test; spike page runs `allCases`; expo-sqlite engine, both SQLite spike variants, the `wasm` asset extension and the npm package deleted |
| 3 | `6f9197f` | `e2e/perf-guard.spec.ts`, shared `e2e/synthetic.ts`, and the closed spike record |

## Verification (exact results)

- `npm --prefix app run lint`: clean (no output beyond the script banner).
- `npm --prefix app run typecheck`: clean.
- `npx prettier --check .` in `app/`: "All matched files use Prettier code style!".
- `npm --prefix app test`: Test Suites 8 passed, 8 total; Tests 147 passed, 147 total.
- `RUMMAGE_DATA=fixture npm --prefix app run export:test`: "Exported: dist".
- `RUMMAGE_DATA=fixture npm --prefix app run e2e` (whole suite): 29 passed, including `persistence.spec.ts`, `perf-guard.spec.ts`, add-set, sets-list and the spike specs. The spike page's `contract-dexie` line reads "n/n passed" with n >= 12 (7 subset plus 5 full cases).
- Loser check: prints `loser removed: expo-sqlite` (`app/src/data/engines/sqlite` absent, `npm ls expo-sqlite` finds nothing).
- Record check (plan python snippet): prints `record ok`; `grep -c '^## Decision$' docs/storage-spike.md` prints 1. The snippet's scorecard check splits on the first `## Scorecard`, which sits inside a pasted round-1 block, so I also checked the real Scorecard section (`\n## Scorecard\n`) separately: it has no "round 2".
- ESLint probe: a temporary `src/app/probe.ts` importing `dexie` and `expo-sqlite` fails with `no-restricted-imports` for both ("Storage engines live in src/data/engines; screens use useRepositories()"); the file was deleted afterwards.
- Migration (T-02-13): a version-1 database holding TEST1-1 (found count 3) opens under a test-only version 2 that adds `test_only`; the set row and its parts are unchanged and the new store is present.
- Perf guard on this desktop: passes (limits 32 ms tap p95, 600 ms load; the device budgets stay 16 and 300 ms).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `npm ci` in the worktree**
- **Found during:** Task 1 (the worktree had no `node_modules`)
- **Fix:** ran `npm ci` from the committed lockfile; no dependency added.

**2. [Rule 1 - Consistency] Journal-mode plumbing removed**
- **Found during:** Task 2
- **Issue:** `journalMode` in `bench.ts`, `report.ts` and the spike page only existed for the SQLite variants and became dead code with the engine.
- **Fix:** removed it (no test referenced it).

**3. [Plan wording] Spike contract runs the full cases for Dexie**
- The plan only asked the page to gain full cases for the expo-sqlite branch. The plan's truth says the full contract must pass "in both cases in Playwright (APP-02)", so for Dexie the page runs `allCases` and `spike.spec.ts` requires at least 12 passed. `SpikeEngine` became `Repositories & lifecycle` to allow that.

**4. [Plan wording] No `loadSpares`, no `set_spares`**
- `Spares: not stored`, so Task 2 step 2 was skipped entirely.

## Decisions Made

- Dexie on `rummage`; `schema.ts` holds an append-only `DEXIE_VERSIONS` list that later phases extend, and `applyVersions` lets a test declare a later version on a plain Dexie instance.
- The pick date in `docs/storage-spike.md` is 2026-11-29, taken from the commit that recorded the pick (`58dfd1f`); 02-07-SUMMARY.md carries no date for the reply and the doc says so.
- `crossOriginIsolated` is still printed by the spike page and report as a diagnostic, nothing reads it. The whole e2e suite runs against a server with no COOP/COEP (the `COI=1` mode of `serve-export.mjs` is untouched).

## Phase 4 COOP/COEP conclusion

Dexie needs no COOP or COEP. The user kept them as optional hardening: Phase 4 keeps `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on the host (never `credentialless`, which Safari lacks); Phase 5's service worker passes them through; dropping COEP is the fallback if cross-origin images get in the way. The spike's COOP/COEP headers (`deploy/spike/`) were not removed.

## Removed

- Code: `app/src/data/engines/sqlite/SqliteEngine.ts`.
- Spike variants: `sqlite-default`, `sqlite-memory` and their UI/report/test references.
- npm package: `expo-sqlite` (package.json and package-lock.json).
- Build config: `wasm` asset extension in `app/metro.config.js`.
- `app/scripts/serve-export.mjs` still maps `.wasm` to `application/wasm` (harmless, left alone, not in this plan's file list).
- Kept on purpose: both package names on the ESLint restricted-imports list.
- Post-commit deletion check: the only deleted tracked file is `app/src/data/engines/sqlite/SqliteEngine.ts`, intended.

## Human check still open

The plan's `<human-check>` (deploy the commit to the spike host and, on the iPhone 14, add 31388-1, swipe the app away, reopen, and run the Dexie benchmark expecting PASS for tap and load on 31388-1 and SYNTH1500-1) was not run: it needs the real device and a deploy. Note the spike host deploy builds with `EXPO_PUBLIC_SPIKE=1`, so the spike page and the Add set flow are both present in that build.

## Known Stubs

None. Spares are intentionally not stored (the user's answer); the `Repositories` interface has no `loadSpares`.

## Threat Flags

None. The only new persistent surface is the `rummage` IndexedDB database behind the repositories (T-02-12 and T-02-13 are mitigated: one transaction per add and per tap, covered by contract cases; versioned migration list with a tested upgrade).

## Self-Check: PASSED

- Files exist: `app/src/data/engines/dexie/schema.ts`, `app/e2e/persistence.spec.ts`, `app/e2e/perf-guard.spec.ts`, `app/e2e/synthetic.ts`, `docs/storage-spike.md`; `app/src/data/engines/sqlite` is absent.
- Commits `22764f1`, `8ba9e8c`, `6f9197f` are ancestors of HEAD.
