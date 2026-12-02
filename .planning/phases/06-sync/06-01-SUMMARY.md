---
phase: 06-sync
plan: 01
subsystem: api
tags: [rust, axum, rusqlite, sqlite, sha2, last-write-wins, sync, fixtures]

requires:
  - phase: 04-deploy
    provides: the server workspace, the CI server job and the image-based deploy chain this crate joins
provides:
  - rummage-sync workspace member (lib + bin, rust-version 1.89) with GET /api/v1/health, GET and PUT /api/v1/progress
  - key-hash-only storage in a WAL SQLite file, one row per key
  - pure last-write-wins merge with a total tie-break order, 90-day tombstone drop and the +300 s clock check
  - 29 shared merge fixtures that the TypeScript merge in plan 06-05 must pass
  - CI msrv job scoped to the pipeline crate
affects: [06-04 validation and rate limits, 06-05 TypeScript merge and sync engine, 06-07 jobs and container image]

actuals:
  tokens: 18400
  tasks: 2
  commits: 3

tech-stack:
  added: [axum 0.8, tokio 1, rusqlite 0.43 (bundled), sha2 0.11, time 0.3, tracing, tracing-subscriber; dev: tower, http-body-util, tempfile]
  patterns:
    - "merge is a pure function of (stored, incoming, now); the handler passes the injected clock"
    - "read, merge and write inside one BEGIN IMMEDIATE transaction under the connection mutex; a merge error drops the transaction so nothing is stored"
    - "one JSON fixture per merge rule, shared between cargo test and Jest"
    - "every response gets Cache-Control no-store and nosniff from one map_response layer"

key-files:
  created:
    - server/sync/Cargo.toml
    - server/sync/src/main.rs
    - server/sync/src/lib.rs
    - server/sync/src/config.rs
    - server/sync/src/error.rs
    - server/sync/src/doc.rs
    - server/sync/src/merge.rs
    - server/sync/src/keyauth.rs
    - server/sync/src/store.rs
    - server/sync/src/api.rs
    - server/sync/tests/api.rs
    - server/sync/tests/merge_fixtures.rs
    - server/sync/tests/fixtures/merge/ (29 files, 01 to 29)
  modified:
    - server/Cargo.toml
    - server/Cargo.lock
    - .github/workflows/ci.yml

key-decisions:
  - "key_hash is the lowercase hex SHA-256 of the 26 upper-case ASCII key characters (not the 16 decoded bytes); the Authorization scheme must be exactly `Bearer `"
  - "Timestamps are accepted only in the fixed 24-character UTC form; anything else in an incoming document is 422 invalid_document, because string comparison is the merge"
  - "found lists are sorted by (partNum in byte order, colorId numerically) on both sides before comparing and in the result"
  - "Tombstone pruning applies to the whole merge result, so an old tombstone already stored is dropped on the next PUT"
  - "A poisoned connection mutex is recovered rather than propagated: the panicking request's transaction rolled back, so the connection is sound"

patterns-established:
  - "Integration tests drive the router in-process with tower::ServiceExt::oneshot, a tempfile DB and a fixed clock; the test helper asserts no response echoes the Authorization value"

requirements-completed: [SYNC-05, SYNC-06, SYNC-12]

coverage:
  - id: D1
    description: "GET /api/v1/health, GET and PUT /api/v1/progress with the key only in Authorization: Bearer; create on unknown PUT, merge on known, 404 unknown_key on GET, 401 bad_key for malformed values, no DELETE route"
    requirement: SYNC-05
    verification:
      - kind: integration
        ref: "cargo test -p rummage-sync --test api (14 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Pure LWW merge with the total tie-break, tombstone 90-day drop, +300 s clock check, found ordering, shared by 29 fixtures"
    requirement: SYNC-06
    verification:
      - kind: unit
        ref: "cargo test -p rummage-sync --test merge_fixtures (3 tests, 29 fixture files)"
        status: pass
    human_judgment: false
  - id: D3
    description: "First three SYNC-12 integration tests (create, merge, unknown key) plus clock_ahead and the equal-updatedAt tie-break"
    requirement: SYNC-12
    verification:
      - kind: integration
        ref: "cargo test -p rummage-sync --test api"
        status: pass
    human_judgment: false
  - id: D4
    description: "Only the key hash is stored and no response or error echoes the key"
    requirement: SYNC-05
    verification:
      - kind: integration
        ref: "tests/api.rs#only_the_key_hash_is_stored and the echo assertion inside the send helper"
        status: pass
    human_judgment: false
  - id: D5
    description: "CI msrv job checks only rummage-pipeline on Rust 1.85; the server job covers the sync crate"
    verification:
      - kind: other
        ref: "cargo +1.85 check -p rummage-pipeline --all-targets --locked"
        status: pass
    human_judgment: true
    rationale: "The edited workflow itself only runs on GitHub; the same command passes locally but the job has not run in CI yet"

duration: 25min
completed: 2026-12-02
status: complete
plan_head_before: fc007b8c8b3a65287b6282218907bd0fb229e61f
plan_head_after: 90a48210c2d70721efdea4195e89eabfc73b4d03
commits: 3
---

# Phase 6 Plan 01: Sync service core Summary

**Axum + rusqlite sync crate: GET/PUT /api/v1/progress keyed by the SHA-256 of a Bearer key, with one pure last-write-wins merge (total tie-break, 90-day tombstones, +300 s clock check) pinned by 29 shared JSON fixtures.**

## Performance

- **Duration:** about 25 min
- **Completed:** 2026-12-02
- **Tasks:** 2 (one tracer, one TDD)
- **Files:** 43 created or modified outside Cargo.lock (29 of them fixtures)

## Accomplishments

- `server/` is now a two-member workspace. `rummage-sync` builds a `rummage-sync` binary (edition 2024, rust-version 1.89) from exactly the D-22 dependency list; tower, http-body-util and tempfile are dev-only.
- `GET /api/v1/health` answers `{"status":"ok"}` with no database access. `PUT /api/v1/progress` creates the key's row, or merges with the stored document, stores the merge and returns it. `GET` returns the stored document or 404 `unknown_key`. Missing, non-Bearer, wrong-length, lower-case and non-Crockford values are 401 `bad_key`; a key in the query string is never read.
- `progress` has exactly the five specified columns; `key_hash` is 64 lowercase hex chars (checked against an independent SHA-256 in the test) and no column holds the raw key. Every response, 404 and 405 included, carries `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. There is no DELETE route.
- `merge.rs` is pure (the caller passes `now`; no `now_utc` anywhere in it). Order on equal `updatedAt`: tombstone, then `found` element-wise, then `onShoppingList`, then `currentPile`; a full tie keeps the stored entry; `dataVersion` is never compared. A tombstone with `deletedAt` before now minus 90 days is dropped (exactly 90 days is kept). Any timestamp more than 300 s ahead is rejected as `clock_ahead` (+300 s accepted, +301 s rejected) with a 422 carrying `serverTime`, before anything is written.
- 29 fixtures in `server/sync/tests/fixtures/merge/` cover every behaviour bullet. They are the contract for the TypeScript merge in plan 06-05.
- CI: the `msrv` job now runs `cargo +1.85 check -p rummage-pipeline --all-targets --locked`.

## Task Commits

1. **Task 1 (tracer): crate, router, store, minimal merge, API tests, MSRV job** - `fe8886d` (feat)
2. **Task 2 RED: fixtures and failing tests** - `4c345a7` (test)
3. **Task 2 GREEN: full merge rules and clock_ahead mapping** - `90a4821` (feat)

No REFACTOR commit: nothing worth changing after green.

## TDD notes (Task 2)

- **RED:** the 29 fixtures, `tests/merge_fixtures.rs` and four new API tests were committed before the rule code. `merge_fixtures` failed on `03-equal-time-tombstone-beats-live.json` (tracer merge kept the stored live entry; expected the tombstone) and on the byte-identical ordering test (found lists stayed unsorted); the API tests failed on the 200-instead-of-422 clock check, the missing tie-break and the unsorted reply. Semantic assessment: each target test executed and failed on the planned assertion, none on a build, load or fixture fault. The plan is `type: execute`, not `type: tdd`, and `cargo test` output is not one of the report formats the `tdd-red-evidence` classifier reads, so no classifier run was made; the failures above are the real `cargo test` output.
- **GREEN:** `incoming_wins`, `merge_documents` and the error mapping; all 29 fixtures and 14 API tests pass.
- To keep the RED run compile-clean before `MergeError::ClockAhead` existed, the error fixtures are matched on the variant's `Debug` text (`"ClockAhead"`).

## Verification (actual results)

All run from the worktree, after the last commit:

- `cargo test --workspace --locked`: pass. rummage-sync: `api` 14 passed, `merge_fixtures` 3 passed (29 fixture files named in `--nocapture` output); pipeline suites unchanged and passing.
- `cargo clippy --workspace --all-targets --locked -- -D warnings`: pass, no warnings.
- `cargo fmt --all -- --check`: pass.
- `cargo +1.85 check -p rummage-pipeline --all-targets --locked`: pass.
- Acceptance greps: members line 1, rust-version 1.89 line 1, new msrv command 1, old workspace msrv command 0, `deny_unknown_fields` 2, 29 fixture files, 2 `clock_ahead` fixtures, 0 `now_utc` in merge.rs.
- Tracer gate: `<verify>` is automated-only and `human_verify_mode` is `end-of-phase`, so the verify command was re-run end to end after the tracer commit and passed before Task 2 started.

Not run: the edited CI workflow on GitHub, and the Docker image (plan 06-07).

## Deviations from Plan

None - plan executed exactly as written. Two small additions inside the plan's intent, not rule deviations: `parse_iso` accepts only the fixed 24-character form (so `InvalidTimestamp` maps to 422 `invalid_document`; plan 06-04 adds the full validation), and `Config::from_env` returns an error for an unparsable `SYNC_BIND`.

## Issues Encountered

- `cargo` resolved `time 0.3.45` and `sha2 0.11.0` (older than the latest patch) because of the workspace's MSRV-aware resolver; both satisfy the plan's version requirements and are locked.
- The sandboxed shell refused compound git commands in the worktree, so git calls were split into single commands; the per-plan commit ledger file under the git dir was not written (outside the worktree). `commits: 3` was measured with `git rev-list --count fc007b8..HEAD` against the base the orchestrator passed.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. T-06-01 (hash-only storage, key never echoed), T-06-02 (bound parameters only), T-06-03 (single IMMEDIATE transaction; the concurrency test is plan 06-04) and T-06-04 (clock_ahead before merge) are implemented; T-06-SC held (only the D-22 crates, `--locked` after the first lock update).

## Next Phase Readiness

Plan 06-04 can add validation limits, the body limit, rate limiters and the log canary on top of `router(AppState)`; plan 06-05 can load `server/sync/tests/fixtures/merge/*.json` from Jest; plan 06-07 can add jobs and the image. The `Config` struct and `AppState` are open for the limits and limiters.

## Self-Check: PASSED

- Files exist: server/sync/Cargo.toml, src/{main,lib,config,error,doc,merge,keyauth,store,api}.rs, tests/{api,merge_fixtures}.rs, tests/fixtures/merge (29 json): FOUND
- Commits fe8886d, 4c345a7, 90a4821 are ancestors of HEAD: FOUND
