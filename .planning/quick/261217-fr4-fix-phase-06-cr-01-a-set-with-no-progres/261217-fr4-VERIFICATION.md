---
phase: quick-261217-fr4
verified: 2026-12-17T00:00:00Z
status: passed
score: 8/8 must-haves verified
covered_files:
  - ".planning/quick/261217-fr4-fix-phase-06-cr-01-a-set-with-no-progres/261217-fr4-PLAN.md"
  - ".planning/quick/261217-fr4-fix-phase-06-cr-01-a-set-with-no-progres/261217-fr4-SUMMARY.md"
  - "app/src/data/engines/dexie/DexieEngine.ts"
  - "app/src/data/memory/MemoryRepositories.ts"
  - "app/src/sync/merge.ts"
  - "server/sync/src/merge.rs"
covered_digest: "v4:sha256:6d13fa7e23a7d6ae037476ff6561523307f8b1fe57cd20e8a90057f6f09d52ea"
behavior_unverified: 0
overrides_applied: 0
---

# Quick 261217-fr4: Fix Phase 06 CR-01 Verification Report

**Goal:** A set with no progress must never overwrite a set with progress in the sync merge. Rust and TS use the identical rule. Option-g: a never-counted set stores no current pile.
**Status:** passed
**Re-verification:** No

## Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Blank-vs-progress rule in Rust `incoming_wins` and TS `remoteWins` | VERIFIED | `server/sync/src/merge.rs`: `is_blank` plus `has_progress`; `incoming_wins` returns false for blank over progress and true for progress over blank, before the `updatedAt` match. `app/src/sync/merge.ts`: `isBlank` and the same two guards at the top of `remoteWins`. The definitions match: deletedAt null, found empty, not on the shopping list, currentPile null. |
| 2 | Everything else keeps the old order (updatedAt, tombstone beats live, found/shopping/pile tie-break); a blank re-add newer than a tombstone still wins | VERIFIED | Both merges leave the old tail untouched. `has_progress` and the TS guards require a live entry, so a tombstone never takes the blank path. Fixture 32 covers the re-add; the 29 old fixtures still pass. |
| 3 | Pairwise completeness and antisymmetry, same winner whichever side is stored, idempotence, device ends with the server entry, three-way pattern documented and pinned | VERIFIED | Rust inline tests pass (10 in the merge module, incl. `exactly_one_side_wins_for_every_pair...`, `the_merged_entry_is_the_same_whichever_side_is_stored`, `known_three_way_pattern_is_not_transitive`). The TS `blank and progress (CR-01)` suite passes in Jest. The non-transitive note sits in the module doc of both files. |
| 4 | Adding a set then entering another device's key ends with that device's counts on screen, in storage and on the server | VERIFIED (by code and tests, not re-run) | Contract cases (a) and (b) for `applyRemoteSet` pass on both engines. Two E2E cases in `sync-key.spec.ts` exist and assert B ends with 1 found, the 33-percent card, and the server document under A's key unchanged. I did not re-run Playwright; the SUMMARY reports it green. The e2e fake server uses the app's `mergeDocuments`, so the rule is exercised there. |
| 5 | Rust and TS pass the same 35 fixtures including 30-35 | VERIFIED | 35 files in `server/sync/tests/fixtures/merge`. `merge_fixtures` passes in cargo (3 tests) and the Jest merge tests pass. |
| 6 | Option-g: never-counted set stores no pile; first count stores the counted part's pile; un-counting to zero keeps it | VERIFIED | Dexie `setCurrentPile` is now a `rw` transaction that returns without writing for a live row with `partsFound === 0` and `currentPile === null`. `setFound` and `applyChange` add `currentPile: set.currentPile ?? part.familyId` to the existing `db.sets.update`. Memory engine uses `??=` and the same skip. Only caller of `setCurrentPile` is the pile effect in `set/[setNum].tsx`, unchanged. |
| 7 | Tap write stays in budget (no extra read in setFound/applyChange); perf-guard passes | VERIFIED (structural) | The diff adds one field to the existing update, with no new read. The extra read is in `setCurrentPile` only (pile change, not tap). perf-guard.spec.ts was not modified; SUMMARY reports it passing, and I did not re-run it. |
| 8 | CR-01 marked fixed in 06-REVIEW-DISPOSITION.md with commits, option-g decision, non-transitive note | VERIFIED | `disposition: fixed` for CR-01; body lists 8f7a003, 04bc68c, 6af6a62, the rule and the option-g deviation. PROJECT.md has the new merge-rule bullet containing "never replaces". |

**Score:** 8/8

## Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Rust sync crate incl. merge fixtures and inline merge tests | `CARGO_TARGET_DIR=server/target cargo test -p rummage-sync --locked` | all suites ok (10, 37, 5, 7, 11, 3 passed) | PASS |
| Jest sync and data (merge fixtures, pair proofs, contract cases on Dexie and memory) | `npm --prefix app test -- src/sync src/data` | 13 suites, 341 tests passed | PASS |
| TS types | `npm --prefix app run typecheck` | clean | PASS |

Note: `cargo test --workspace` shows 4 failures in `rummage-pipeline` (`families::tests::*`, `colors.csv` not found). These come from missing local Rebrickable data files in the pipeline crate, not from any file this task touched (the task changed only `rummage-sync`).

## Requirements Coverage

| Requirement | Status | Evidence |
|-------------|--------|----------|
| SYNC-03 | SATISFIED | Merge rule in both languages plus shared fixtures |
| SYNC-06 | SATISFIED | Key entry no longer wipes saved counts (contract and E2E cases) |

## Anti-Patterns Found

None blocking. No TBD/FIXME/XXX markers introduced in the changed source files by this fix.

## Known Limits (accepted by plan, not gaps)

- Sets already opened but never counted before this change keep their stored pile and still count as having progress (no migration, per plan).
- Non-transitive three-device pattern (counts T1 / removal T2 / blank re-add T3) is order-dependent; documented and pinned.
- Never-counted sets reopen on the biggest pile (deliberate Phase 3 D-14 deviation, user decision 2026-12-17).

## Human Verification Required

None.

---

_Verified: 2026-12-17_
_Verifier: Claude (gsd-verifier)_
