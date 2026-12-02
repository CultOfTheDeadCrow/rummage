---
phase: 06-sync
plan: 04
subsystem: api
tags: [rust, axum, governor, rate-limit, validation, tracing, sync, security]

requires:
  - phase: 06-sync
    provides: plan 06-01 router, AppState, merge, key hash, 14 API tests
provides:
  - 1,048,576-byte body limit with a JSON 413 payload_too_large (D-23)
  - doc::validate with every format and range rule, DocLimits in Config
  - three per-IP governor limiters (general, new-key PUT, failed GET) with 429 and Retry-After
  - rightmost-X-Forwarded-For client IP
  - own access-log middleware (method, fixed route, status, ms, 8 hash chars) and a canary test over every status path
  - concurrency and raw-key-in-storage tests
affects: [06-07 jobs and container image, 06-15 live spoof and canary checks]

requirements-completed: [SYNC-05, SYNC-09, SYNC-10, SYNC-12]

actuals:
  tokens: 18600
  tasks: 3
  commits: 5

tech-stack:
  added: ["governor 0.10 (default features off; std and dashmap only)"]
  patterns:
    - "limiters are keyed governor instances in AppState; the all-routes one is a middleware that also puts ClientIp into request extensions, the other two are spent inside the handlers' own critical sections"
    - "handlers tag a response with KeyTag (8 hash chars) and the outermost middleware reads only that, the matched route and the status"
    - "log content is built from fixed strings (route and method labels), never from the request"

key-files:
  created:
    - server/sync/src/limits.rs
    - server/sync/src/accesslog.rs
    - server/sync/tests/limits.rs
    - server/sync/tests/canary.rs
  modified:
    - server/sync/Cargo.toml
    - server/Cargo.lock
    - server/sync/src/config.rs
    - server/sync/src/doc.rs
    - server/sync/src/error.rs
    - server/sync/src/api.rs
    - server/sync/src/lib.rs
    - server/sync/src/main.rs
    - server/sync/tests/api.rs

key-decisions:
  - "The all-routes limiter is a from_fn_with_state middleware, not a per-handler call, so unknown paths and 405s are counted too; the new-key and failed-GET budgets are still spent inside the handlers"
  - "The new-key token is spent after the merge succeeds and before the insert, so a PUT that fails with clock_ahead never costs budget and a refused PUT rolls back with no row"
  - "Unknown or non-routable requests log route `other`; the matched route is mapped to a fixed literal, never copied from the URI"
  - "governor is added with default features off (std + dashmap): drops the quanta and jitter dependencies"

patterns-established:
  - "Rate-limit tests set Config.rate_limits with tiny bursts and one-hour refill periods; Config::for_tests is effectively unlimited"
  - "Canary tests capture tracing into a buffer with set_default on a current-thread runtime"

duration: about 60 min including an API-limit interruption
completed: 2026-12-02
status: complete
plan_head_before: 09ebb41cfe043dfe1aec5064ee7528c2be727c31
plan_head_after: e6b6780c877481712112bfc42bc54bfbd45d3ec8
commits: 5

coverage:
  - id: D1
    description: "1 MiB body limit answers JSON 413; exact limit accepted; every malformed or out-of-range document is 422 and stores nothing; document limits 500 sets and 2,500 found entries; duplicates, count and colour ranges"
    requirement: SYNC-09
    verification:
      - kind: integration
        ref: "cargo test -p rummage-sync --test api (oversized, exact_limit, unknown_field, badly_shaped_fields, document limits, counts, duplicates, schema version, empty body)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Per-IP limiters: new-key PUT, failed GET and general budgets; successful GET and existing-key PUT never spend them; rightmost X-Forwarded-For; 429 with Retry-After and no row on a refused new key"
    requirement: SYNC-09
    verification:
      - kind: integration
        ref: "cargo test -p rummage-sync --test limits (9 tests) and limits.rs unit tests (5)"
        status: pass
    human_judgment: false
  - id: D3
    description: "One access line per request with at most 8 hash characters; the raw key, a non-key bearer value and the word authorization never appear on the 200, 401, 404, 413, 422 or 429 paths; the key is never in the SQLite files"
    requirement: SYNC-10
    verification:
      - kind: integration
        ref: "cargo test -p rummage-sync --test canary (4 tests) and tests/api.rs#the_sqlite_files_never_contain_the_raw_key"
        status: pass
    human_judgment: false
  - id: D4
    description: "Concurrent PUTs lose nothing"
    requirement: SYNC-05
    verification:
      - kind: integration
        ref: "tests/api.rs#two_concurrent_puts_with_disjoint_sets_both_end_up_stored (16 PUTs, multi-thread runtime) and two_concurrent_puts_to_a_new_key_both_land"
        status: pass
    human_judgment: false
  - id: D5
    description: "Rightmost X-Forwarded-For is what Traefik appends on the live service"
    requirement: SYNC-09
    verification: []
    human_judgment: true
    rationale: "Only the live deployment (plan 06-15) can show the proxy's behaviour; here it is a unit and in-process test of the parsing rule"
---

# Phase 6 Plan 04: Sync service hardening Summary

**The unauthenticated sync endpoint now refuses hostile input before it touches storage: a 1 MiB JSON 413, full document validation, governor limiters that count only new keys and failed lookups per real client IP, and a hand-built access log that a canary test proves cannot carry the key.**

## Performance

- **Duration:** about 60 min, including a pause for an API-limit interruption
- **Completed:** 2026-12-02
- **Tasks:** 3 (one tracer, two TDD)
- **Files:** 13 changed (4 new source or test files)

## Accomplishments

- Body limit `BODY_LIMIT_BYTES = 1_048_576` (D-23, not the 512 KB of the requirements). axum's plain-text length rejection is mapped to `413 {"error":"payload_too_large"}` with the no-store and nosniff headers. A document padded to exactly 1,048,576 bytes is accepted, 1,048,577 is not.
- `doc::validate` with hand-written matchers (no regex crate): set number `^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$`, part number `{0,31}`, timestamps exactly `YYYY-MM-DDTHH:MM:SS.mmmZ` plus a real RFC 3339 instant, dataVersion `^\d{4}-\d{2}-\d{2}$`, currentPile `^[a-z0-9-]{1,32}$`, tombstones with empty found, counts 1 to 100,000, colour ids 0 to 1,000,000, no duplicate (partNum, colorId), at most 500 sets and 2,500 found entries. `schemaVersion` other than 1 is `unsupported_schema`; everything else is `invalid_document`. Unknown fields and tuple lengths are refused by serde.
- `limits.rs`: three keyed governor limiters in `AppState`. `client_ip` takes the rightmost non-empty parsable `X-Forwarded-For` entry across all header lines, else the socket peer, else 0.0.0.0. Defaults: general 5/s burst 30, new key burst 5 and one back per 12 min, failed GET burst 10 and one back per minute. Housekeeping (`retain_recent`, `shrink_to_fit`) runs every 5 minutes from `main` only.
- New-key budget is spent inside the BEGIN IMMEDIATE transaction only when no row exists and the merge succeeded, right before the insert; a 429 drops the transaction. The failed-GET budget is spent only on the 404 path. 429 carries `Retry-After` in whole seconds rounded up (at least 1).
- `accesslog.rs`: one `tracing::info!(target: "access", ...)` line per request with `method`, the fixed `route` (`/api/v1/health`, `/api/v1/progress` or `other`), `status`, `ms` and, only after authentication, `key` with the first 8 hex characters of the hash. It reads no header, no URI and no body, and there is no `TraceLayer`.
- Canary test: valid-format key and `CANARY-NOT-A-KEY` through 200, 401, 404, 413, 422 and 429 with tracing captured; one line per request, the 8-char prefix present for the valid key, the full hash, the key, the canary text, `authorization` and `bearer` absent. Extra tests: unknown paths and queries log `other` with no `?`; malformed values (missing, empty, `Bearer `, lower-case, 25 and 27 chars) are 401 with no key field; a rate-limited request logs cleanly.
- Concurrency: 16 PUTs on one key from separate tasks on a 4-thread runtime with disjoint sets all land; two simultaneous PUTs to a new key both land; no SQLite column, table or file byte (WAL included) holds the raw key.
- The six spec'd integration tests exist and pass: create, merge, unknown key (06-01), oversized body, unknown fields (`tests/api.rs`), rate limit (`tests/limits.rs`).

## Task Commits

1. **Task 1 (tracer): body limit, 413, validation, tests** - `a78229c` (feat)
2. **Task 2 RED: failing rate-limit tests and RateLimits config** - `595133f` (test)
3. **Task 2 GREEN: limiters, client IP, 429** - `a6282ea` (feat)
4. **Task 3 RED: failing canary tests, concurrency and storage tests** - `4726823` (test)
5. **Task 3 GREEN: access-log middleware and KeyTag** - `e6b6780` (feat)

## TDD notes (Tasks 2 and 3)

- **Task 2 RED:** committed before any enforcement code. `cargo test --test limits` gave 1 pass and 8 failures on the planned assertions (429 expected, 200 or 404 returned). The one test that passed, `an_invalid_put_does_not_use_the_new_key_budget`, is a negative property that holds trivially without enforcement. To make RED compile, `RateLimits` and `Config.rate_limits` were committed with the tests (config only, no behaviour). **GREEN:** all 9 passed on the first run.
- **Task 3 RED:** 4 canary tests failed on the line-count assertion (0 lines, expected 4 to 9). The three concurrency/storage tests in `tests/api.rs` passed already in RED: the guarantee comes from the BEGIN IMMEDIATE design of plan 06-01, so they are regression proof, not a RED driver. **GREEN:** two canary tests then failed once because the fmt layer quotes string fields (`method="GET"`, `key="e620e390"`); the expected strings in the tests were corrected (test fix, not a behaviour change), after which all 4 passed.
- The plan is `type: execute`, so the `tdd-red-evidence` classifier was not run; the evidence is the real `cargo test` output above.
- Task 1 is a tracer (code first, tests second); it carries no TDD claim.

## Verification (actual results)

Run in the worktree after the last commit:

- `cargo test --workspace --locked`: pass. rummage-sync: lib unit 5, `api` 29, `canary` 4, `limits` 9, `merge_fixtures` 3; pipeline suites unchanged.
- `cargo clippy --workspace --all-targets --locked -- -D warnings`: pass.
- `cargo fmt --all -- --check`: pass.
- `api`, `canary` and `limits` run 5 times in a row: all green (no flake from the concurrency or timing-sensitive tests).
- Acceptance greps: `1_048_576` in config.rs 1; `payload_too_large` in api.rs and error.rs; old `524288` 0; `governor` in sync/Cargo.toml 1; `tower_governor` 0; `Retry-After` in api.rs 1; `TraceLayer` 0; `MatchedPath` in accesslog.rs 4; `limits` tests 9 (at least 7 required); `canary` tests 4 (at least 3 required).

Not run: the live service behind Traefik (rightmost X-Forwarded-For and a real canary against the deployed log are plan 06-15), the Docker image, CI on GitHub.

## Deviations from Plan

**1. [Design choice, within plan intent] General limiter as middleware.** The plan says every handler checks `general` first. It is a `from_fn_with_state` layer instead, so unknown paths and 405s are counted as well, and it hands the client IP to the handlers via a request extension. The new-key and failed-GET budgets are spent inside the handlers as specified. No behaviour the plan lists is lost.

**2. [Design choice] Access log layer installed in `api::router`** (not `lib.rs`), so the binary and the in-process tests log through the same stack. `lib.rs` only declares the modules.

**3. [Design choice] `governor` with default features off** (`std`, `dashmap`): fewer crates in the lock file. Version resolved 0.10.4.

**Total deviations:** 0 rule-based fixes; 3 small implementation choices above. **Impact:** none on the plan's truths.

## Issues Encountered

- The sandbox refused compound shell commands (heredocs combined with `cd`, chained git); commands were split, the test chunks were written with the Write tool and appended. The per-plan commit ledger file under the git dir was not written (as in 06-01); `commits: 5` was measured with `git rev-list --count 09ebb41..HEAD` against the base the orchestrator passed.
- A new-key PUT whose merge fails (clock_ahead) does not spend budget; this is deliberate, but means a client with a bad clock can retry without being limited by `new_key` (it is still bound by `general`).
- `Cargo.lock` grew by about 225 lines, mostly platform-specific crates (windows, wasm) that cargo lists for every target.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model. T-06-05 to T-06-11 and T-06-SC are implemented as planned. Not mitigated here by design: client IP trust depends on Traefik appending the real peer as the rightmost entry (A4, checked live in plan 06-15), and a service port published directly would let a client choose its own X-Forwarded-For.

## Next Phase Readiness

Plan 06-07 can wrap the binary in the image (it needs `SYNC_BIND`, `SYNC_DB_PATH`, `SYNC_BACKUP_DIR` only; limits are code defaults). Plan 06-15 should send a spoofed `X-Forwarded-For` through Traefik and a canary key through the live service, then read the container log.

## Self-Check: PASSED

- Files exist: server/sync/src/limits.rs, server/sync/src/accesslog.rs, server/sync/tests/limits.rs, server/sync/tests/canary.rs, server/sync/src/doc.rs (validate): FOUND
- Commits a78229c, 595133f, a6282ea, 4726823, e6b6780 are ancestors of HEAD: FOUND
