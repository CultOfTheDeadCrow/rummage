---
phase: quick-261217-fr4
plan: 01
subsystem: sync
tags: [sync, merge, cr-01, rust, typescript, dexie]
requires: [SYNC-03, SYNC-06]
provides: ["blank-vs-progress merge rule in the Rust and TS merges", "never-counted sets store no pile"]
key-files:
  created:
    - server/sync/tests/fixtures/merge/30-blank-newer-incoming-keeps-stored-progress.json
    - server/sync/tests/fixtures/merge/31-progress-older-incoming-replaces-stored-blank.json
    - server/sync/tests/fixtures/merge/32-blank-readd-newer-than-tombstone-wins.json
    - server/sync/tests/fixtures/merge/33-blank-vs-blank-time-order.json
    - server/sync/tests/fixtures/merge/34-shopping-list-only-is-progress.json
    - server/sync/tests/fixtures/merge/35-pile-without-counts-is-not-blank.json
  modified:
    - server/sync/src/merge.rs
    - app/src/sync/merge.ts
    - app/src/sync/__tests__/merge.test.ts
    - app/src/data/contract/cases.ts
    - app/src/data/repositories.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/memory/MemoryRepositories.ts
    - app/e2e/sync-key.spec.ts
    - PROJECT.md
    - .planning/phases/06-sync/06-REVIEW-DISPOSITION.md
decisions:
  - "Option g (user, 2026-12-17): a set nobody has counted stores no current pile; its first count stores the counted part's pile. Deviation from Phase 3 D-14 for never-counted sets only."
  - "Merge rule, not add timestamp, is the fix: a blank live entry never replaces a live entry with progress (both merges)."
  - "The order is complete and antisymmetric per pair but not transitive for counts T1 / removal T2 / blank re-add T3; documented and pinned by tests."
status: complete
commits: 4
plan_head_before: 3838f32af197ed866ae3a83cea230fb03e203947
plan_head_after: a3af213
actuals:
  tokens: 60000
  tasks: 3
  commits: 4
---

# Phase quick-261217-fr4 Plan 01: Fix CR-01 (blank set overwrites saved counts) Summary

A live set entry with no progress never replaces a live entry with progress, in both the Rust server merge and the TS app merge, and a set nobody has counted now stores no current pile, so adding (and even opening) a set before entering the sync key can no longer wipe saved counts.

## What changed

- **Merge rule** (`server/sync/src/merge.rs` `is_blank` and `incoming_wins`; `app/src/sync/merge.ts` `isBlank` and `remoteWins`): blank (live, no found, not on shopping list, no pile) loses to a live entry with progress and a progress entry always beats a blank one, whatever `updatedAt` says. Everything else keeps the updatedAt-then-tie-break order. Module docs list the rule first and describe the one non-transitive pattern.
- **Option g** (Dexie and memory engines): `setCurrentPile` stores nothing for a live set with `partsFound` 0 and no stored pile; `setFound` and `applyChange` store the counted part's `familyId` as `currentPile` when none is stored, in the existing `db.sets.update` (no extra read on the tap path). Un-counting to zero keeps the pile, so a deliberate reset still syncs.
- **Fixtures 30-35** shared by cargo and Jest (35 files in total), Rust inline tests and TS `blank and progress (CR-01)` suite (one winner per pair, same merge whichever side is stored, idempotence, device ends with the server entry, three-way pattern pinned), contract cases for both engines, two Playwright key-adoption cases, `PROJECT.md` merge rule, `06-REVIEW-DISPOSITION.md` CR-01 marked fixed.

## Task commits

| Task | Commit | Content |
| ---- | ------ | ------- |
| 1 (tracer) | 8f7a003 | merge rule in both languages, fixtures 30-31, contract cases (a)/(b), e2e key adoption |
| 2 | 04bc68c | option g in both engines, contract cases, e2e for an opened-but-not-counted set |
| 3 | 6af6a62 | fixtures 32-35, Rust and TS pair-order proofs, PROJECT.md rule |
| 3 (docs, allowed by the plan) | a3af213 | CR-01 fixed in 06-REVIEW-DISPOSITION.md |

## RED reproductions (failed before the fix)

- Task 1, on the unchanged merge: cargo `merge_fixtures` failed on fixture 30; Jest failed on fixtures 30 and 31 plus the contract cases (a) and (b) on both memory and Dexie (6 failures); the Playwright case `a set added here before the key is entered gets the saved counts, not zeros (CR-01)` failed (B's stored count stayed 0, expected 1).
- Task 2, before the engine change: the two new contract cases failed on memory and Dexie (4 failures); the Playwright case `a set opened but not counted ... (CR-01)` failed (stored count 0, expected 1) while the Task 1 case passed on the new merge.

## Gate results (all green)

- `cargo fmt --check`, `cargo clippy --workspace --all-targets --locked -D warnings`, `cargo test --workspace --locked` (fixture test sees 35 files, new inline merge tests pass).
- App: `lint`, `typecheck`, `format:check`, Jest 48 suites / 1007 tests.
- Playwright (chromium, fresh `RUMMAGE_DATA=fixture export:test`): sync-key, sync-restore, sync-two-devices, sync-triggers, sync-settings, sync-invite, piles, sorting, perf-guard: 44 passed. perf-guard (Dexie `applyChange` tap p95 under 32 ms, 1,500-row load under 600 ms) passed; the spec asserts the limits and does not print the measured p95.

## Deviations from Plan

- Existing contract case `sets.setCurrentPile replaces the stored pile, and null clears it` now counts one part of TEST1-1 first (as the plan instructed). The sibling case `sets.setCurrentPile stores the pile and leaves updatedAt...` already counted first and needed no change.
- The Playwright adoption flow lives in one shared helper `adoptKeyAfterAddingSet(browser, baseURL, openFirst)` used by both new tests (plus `syncedLeopardWithOneCount` for device A) rather than two copies of the same steps. Behaviour matches the plan.
- Build setup: `app/node_modules` is a symlink to the main checkout's (not committed); cargo ran with `CARGO_TARGET_DIR` pointing at the main checkout's `server/target` to avoid a cold build.
- Task 1 and Task 2 commits were split by temporarily removing the Task 2 hunks from `cases.ts` and `sync-key.spec.ts` for the first commit and restoring them afterwards (no stash used).

No auth gates, no Rule 4 items, no stubs added.

## Known limits

- Sets that were already opened but never counted before this change keep their stored pile (no migration, per plan) and still count as having progress.
- With three or more devices holding counts T1, a removal T2 and a blank re-add T3 the end state depends on sync order (documented in both merge files and pinned by tests).

## Self-Check: PASSED

Commits 8f7a003, 04bc68c, 6af6a62, a3af213 exist on `worktree-agent-a605d3f9acccd8437`; fixture directory holds 35 files; `is_blank` and `isBlank` present once each; `CR-01` appears in cases.ts and sync-key.spec.ts; CR-01 disposition is `fixed`.
