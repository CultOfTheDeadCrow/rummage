---
phase: 01-pipeline-mvp
plan: 01
subsystem: infra
tags: [rust, cargo-workspace, csv, serde_json, atomic-swap, github-actions, rustup]

requires: []
provides:
  - "Cargo workspace in /server with crate rummage-pipeline (lib + bin `pipeline`)"
  - "`pipeline build --input --output [--data-dir] [--data-version]` writing minified categories.json and meta.json"
  - "csvio::Table name-based CSV reader with errors that name file, line, column and value"
  - "swap::begin/commit: sibling temp dir, rename-aside swap, rollback, interrupted-swap recovery"
  - "Curated category order (data/category_order.toml) and sortOrder assignment"
  - "Server CI job (fmt, clippy -D warnings, test --locked) and README with Rebrickable attribution"
affects: [01-02, 01-03, 01-04, 01-05, phase-02-app, phase-04-deploy]

plan_head_before: 4a57147f77dffc81e2e21e26e708eec410718019
plan_head_after: 7407ebec002e1501797d5b886fd90569eba7aa07

actuals:
  tokens: 13200
  tasks: 3
  commits: 4

tech-stack:
  added: [csv 1.4, serde 1.0, serde_json 1.0, toml 1.2, thiserror 2, tempfile 3 (dev), rustup stable 1.100.1]
  patterns:
    - "build() order: validate all inputs, resolve version and clock, swap::begin, write, swap::commit"
    - "csvio::Table -> pure transform -> output::write_json -> swap"
    - "Clock and data version injected through BuildOptions so output is reproducible"

key-files:
  created:
    - server/Cargo.toml
    - server/Cargo.lock
    - server/rust-toolchain.toml
    - server/pipeline/Cargo.toml
    - server/pipeline/README.md
    - server/pipeline/src/main.rs
    - server/pipeline/src/lib.rs
    - server/pipeline/src/cli.rs
    - server/pipeline/src/error.rs
    - server/pipeline/src/csvio.rs
    - server/pipeline/src/categories.rs
    - server/pipeline/src/output.rs
    - server/pipeline/src/swap.rs
    - server/pipeline/src/clock.rs
    - server/pipeline/data/category_order.toml
    - server/pipeline/tests/build_cli.rs
    - server/pipeline/tests/fixtures/csv/part_categories.csv
    - .github/workflows/ci.yml
  modified:
    - .gitignore

key-decisions:
  - "CSV error line numbers are computed from the record index (header = line 1), not csv's Position::line(), which is one low on CRLF files"
  - "actions/checkout@v7 in CI (v7.0.1 is the current release, confirmed with the GitHub API)"
  - "Installer fetched to a file and run with sh, not piped from curl"
  - "A zero-byte CSV fails as NoDataRows (names the file) rather than a missing-column error with an empty header list"

patterns-established:
  - "Every error message names file, line/column/colour and the problem; main prints `error: {e}` and exits 1, usage errors exit 2"
  - "Validation completes before swap::begin; any later error drops TempOutput, which removes the temp dir"
  - "Integration tests run the real binary with CARGO_BIN_EXE_pipeline and copy the whole fixture folder so later plans can add files"

requirements-completed: [PIPE-01, PIPE-07, PIPE-08]

coverage:
  - id: D1
    description: "pipeline build writes minified categories.json (curated order first, Bricks sortOrder 1) and meta.json through a sibling temp dir and atomic swap; a second run leaves only v1"
    requirement: PIPE-07
    verification:
      - kind: integration
        ref: "server/pipeline/tests/build_cli.rs#build_writes_categories_and_meta"
        status: pass
      - kind: other
        ref: "cargo run ... build --output out/skeleton/v1 (twice) + python3 -I check printing `skeleton ok 76`"
        status: pass
    human_judgment: false
  - id: D2
    description: "A failed build exits 1 with a message naming the file and column, and the previous output stays byte-identical with no dot-entries left"
    requirement: PIPE-08
    verification:
      - kind: integration
        ref: "server/pipeline/tests/build_cli.rs#failed_build_keeps_previous_output"
        status: pass
      - kind: other
        ref: "plan Task 2 failure-path shell command (diff -r before/after, no dot-entries)"
        status: pass
    human_judgment: false
  - id: D3
    description: "CSV reader resolves columns by exact name: extra columns ignored, near-match header rejected, absent/empty/header-only files rejected with the file named, bad values named with file, line, column and value"
    requirement: PIPE-01
    verification:
      - kind: unit
        ref: "server/pipeline/src/csvio.rs tests (8 tests, e.g. near_match_header_is_rejected, bad_integer_is_named)"
        status: pass
      - kind: integration
        ref: "server/pipeline/tests/build_cli.rs#missing_input_file_is_named"
        status: pass
    human_judgment: false
  - id: D4
    description: "Interrupted swap recovery: a lone .old is renamed back before building, a stale .old is removed, rename-in failure rolls back byte-identically"
    requirement: PIPE-08
    verification:
      - kind: unit
        ref: "server/pipeline/src/swap.rs#begin_recovers_old_when_target_missing, begin_removes_old_when_target_present, rollback_restores_target_when_rename_in_fails"
        status: pass
    human_judgment: false
  - id: D5
    description: "Data version from --data-version, else DATA_VERSION file; neither or a non-YYYY-MM-DD value fails before anything is written"
    requirement: PIPE-07
    verification:
      - kind: unit
        ref: "server/pipeline/src/lib.rs tests (file_is_used_when_no_flag, flag_wins_over_file, malformed_dates_are_rejected, ...)"
        status: pass
      - kind: integration
        ref: "server/pipeline/tests/build_cli.rs#data_version_from_file, missing_data_version_fails_before_writing"
        status: pass
    human_judgment: false
  - id: D6
    description: "Server CI workflow runs fmt --check, clippy -D warnings and test --locked on every push; /dumps/ is gitignored; README carries the Rebrickable acknowledgement"
    verification:
      - kind: other
        ref: "python3 -I yaml check printing `ci ok`; grep -qx '/dumps/' .gitignore"
        status: pass
    human_judgment: true
    rationale: "The workflow has not run on GitHub yet (no push). It is checked by YAML parse and by running the same three commands locally, not by a real runner."

duration: 10min
completed: 2026-11-28
status: complete
---

# Phase 1 Plan 01: Pipeline Walking Skeleton Summary

**Rust workspace with a `pipeline build` CLI that reads part_categories.csv by column name and atomically writes minified categories.json and meta.json, with named CSV errors, crash-safe swap recovery and a server CI gate**

## Performance

- **Duration:** about 10 min
- **Started:** 2026-11-28T09:07:00Z (approximate; the start time was not captured at launch)
- **Completed:** 2026-11-28T09:17:00Z
- **Tasks:** 3
- **Files modified:** 19 (18 created, 1 modified)

## Accomplishments

- `pipeline build` turns the real, unedited `part_categories.csv` (76 categories, CRLF) into minified `categories.json` (Bricks id 11 is sortOrder 1, curated list first, then alphabetical) and `meta.json`, swapped in through `.v1.tmp-<pid>`. Two runs in a row leave only `v1`.
- Failure paths: a renamed header gives `part_categories.csv: missing column `name` (found: id,title)`, exit 1, and the old output is byte-identical with no dot-entries. Absent, empty and header-only files each fail naming the file. A killed swap is recovered by the next run (`.v1.old` renamed back).
- Data version from `--data-version` or an input-folder `DATA_VERSION` file, validated as YYYY-MM-DD before any write.
- Toolchain installed (see below), `cargo fmt --check`, `cargo clippy -D warnings` and `cargo test --workspace --locked` pass (33 unit + 6 integration tests), and `.github/workflows/ci.yml` runs the same three commands for `/server`.

## Toolchain

- Installed with the official rustup installer (`--profile minimal --default-toolchain stable --component clippy,rustfmt`). rustup 1.29.3, `cargo 1.100.1 (2026-11-05)`, `clippy 0.1.100`, `rustfmt 1.11.0-stable`.
- **rustup modified shell profiles:** `~/.profile`, `~/.bashrc` and `~/.zshenv` now source `~/.cargo/env`. `cargo` was confirmed working in fresh `bash -lc` and `zsh -c` shells. The Bash tool used by agents does not load these, so commands in scripts need `. "$HOME/.cargo/env"` first.
- The installer script was downloaded to a file and run with `sh`, not piped from curl.

## Module Map

| Module | Role |
|---|---|
| `main.rs` | Thin: parse args, call `build`, print `error: ...`, exit 0/1/2 |
| `lib.rs` | `build`, `BuildOptions`, `BuildReport`, `resolve_data_version` |
| `cli.rs` | Hand-rolled `build` / `--help` parsing, `USAGE` |
| `error.rs` | `PipelineError` (thiserror), 10 variants, `PipelineError::io` |
| `csvio.rs` | `Table::open`, `for_each_row`, `Row::{get,u32,i32,u64,bool}` |
| `categories.rs` | `load_categories`, `CategoryOrder`, `Category`, `assign_sort_order`, `DEFAULT_CATEGORY_ORDER` |
| `output.rs` | `write_json` (BufWriter, counts bytes), `CategoryOut`, `MetaOut` |
| `swap.rs` | `TempOutput`, `begin`, `commit` |
| `clock.rs` | `civil_from_days`, `rfc3339_utc`, `utc_date`, `now_unix` |

## Task Commits

1. **Task 1: Walking skeleton** - `366e3c2` (feat). Tracer: both verify commands passed, so expansion went ahead (`Tracer verified end-to-end`).
2. **Task 2: Failure paths (TDD)**
   - RED - `da91b7d` (test)
   - GREEN - `f37f0bb` (feat)
   - REFACTOR: none needed
3. **Task 3: CI, README, /dumps/ ignore** - `7407ebe` (chore)

**Plan metadata:** the `docs(01-01)` commit that adds this file, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## TDD Gate Compliance

Task 2 followed RED then GREEN. `workflow.tdd_mode` is not enabled and `gsd_run check tdd-red-evidence` has no adapter for `cargo test` output (it reads TAP, JUnit, swift-testing, unittest and `go test`), so no classifier record was produced. The semantic assessment below is the durable record.

- **RED:** 9 tests failed in `cargo test --workspace --no-fail-fast`, each on an assertion about the planned behaviour (no compile, setup or fixture failure; every target test ran):
  - `swap::tests::begin_recovers_old_when_target_missing`, `begin_removes_old_when_target_present` (no recovery code yet)
  - `tests::file_is_used_when_no_flag`, `malformed_dates_are_rejected`, `malformed_date_in_file_is_rejected` and integration `data_version_from_file` (no DATA_VERSION file fallback or validation yet)
  - `csvio::tests::empty_file_is_named` (empty file produced `missing column `id` (found: )`)
  - `csvio::tests::bad_integer_is_named`, `bool_accepts_true_false_only` (line numbers one too low, see deviation 1)
- Tests that passed at RED were characterization tests for behaviour Task 1 already built: `rollback_restores_target_when_rename_in_fails`, `commit_*`, `begin_removes_stale_tmp_dirs`, `temp_dir_removed_on_drop`, five other csvio tests, `failed_build_keeps_previous_output`, `missing_input_file_is_named`, `missing_data_version_fails_before_writing`, `usage_error_exits_2`. Task 1's own design (validate before `swap::begin`, rollback in `commit`) already covered them.
- **GREEN:** all 39 tests pass (`f37f0bb`). **REFACTOR:** none.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] CSV error line numbers were one too low on CRLF files**
- **Found during:** Task 2 RED (`bad_integer_is_named`, `bool_accepts_true_false_only` failed unexpectedly)
- **Issue:** Task 1's `csvio` used `csv::Position::line()`. On CRLF input, which is what every Rebrickable dump uses, the crate reports the first data row on the header's line, so `BadValue` and `Csv` errors named the wrong line. Confirmed with a throwaway program: LF files are right, CRLF files are low by one.
- **Fix:** `csvio::line_of` returns `position.record() + 1` (header = line 1). Exact unless a quoted field contains a line break, which is noted in the doc comment.
- **Files modified:** `server/pipeline/src/csvio.rs`
- **Verification:** `bad_integer_is_named` and `bool_accepts_true_false_only` assert the exact message (`line 3`, `line 6`) on CRLF input and pass.
- **Committed in:** `f37f0bb`

**2. [Rule 3 - Blocking] `cargo` is not on PATH in the agent's Bash tool**
- **Found during:** Task 1 (first `cargo build`)
- **Issue:** rustup updated the profile files, but each tool call starts a shell that does not read them.
- **Fix:** prefix cargo commands with `. "$HOME/.cargo/env"`. No project file changed.

**3. [Rule 2 - Missing critical] Empty CSV gives a clear error**
- **Found during:** Task 2 (plan allows either mapping, `empty_file_is_named` pinned `NoDataRows`)
- **Issue:** a zero-byte file passed header parsing with no columns and failed as `missing column `id` (found: )`, which hides that the file is empty.
- **Fix:** `Table::open` returns `NoDataRows` when the header record is empty.
- **Files modified:** `server/pipeline/src/csvio.rs`
- **Committed in:** `f37f0bb`

### Plan wording interpreted

- Task 1 step 12 shows `--data-version` as optional in the grammar, while Task 2 says "make `--data-version` optional". The CLI accepted it as optional from Task 1; Task 2 only changed the USAGE text.
- `actions/checkout@v7` instead of `@v5`, as the plan allows ("use that if a newer major is current").

---

**Total deviations:** 3 auto-fixed (1 bug, 1 blocking, 1 missing-critical)
**Impact on plan:** No scope creep. The line-number bug would have made every later CSV error misleading on the real dumps.

## Issues Encountered

None beyond the deviations. The rustup installer printed a long block of `cargo:rerun-if-env-changed` lines (build-script output of a bundled tool) but completed and the toolchain verified.

## Known Stubs

None.

## Threat Flags

None. No network endpoints, auth paths or trust-boundary changes beyond the plan's threat model. T-01-01 and T-01-02 are mitigated and covered by tests (validation before `swap::begin`, rollback, `.old` recovery, empty and header-only files rejected). T-01-SC: only the six listed crates were added, `Cargo.lock` is committed and CI uses `--locked`.

## Flagged assumptions carried forward

- No lock guards two builds writing the same output directory at once (PIPE-08 edge, unresolved by design; documented in `swap.rs` and the README).
- The ROADMAP goal for Phase 1 is not a user story; run `/gsd-mvp-phase 1` if that framing is wanted.
- The server CI lane now exists in Phase 1; Phase 4 (DEPL-05) still owns the app lint and web-export jobs.
- The new workflow has not run on a GitHub runner yet.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Ready for 01-02 (colours and families): `csvio::Table`, `PipelineError` and the `build()` order (validate, version, clock, `swap::begin`, write, `swap::commit`) are in place. New data files should follow `include_str!` plus `--data-dir` as `category_order.toml` does.
- The fixture folder is copied whole by the integration tests, so added fixture files do not break them. When 01-03 adds a `DATA_VERSION` fixture, `missing_data_version_fails_before_writing` already deletes it and `data_version_from_file` overwrites it.
- Rust is installed per-user; any other shell script that calls cargo must source `~/.cargo/env`.

## Self-Check: PASSED

- All 18 created files and `.gitignore` exist on disk.
- Commits `366e3c2`, `da91b7d`, `f37f0bb`, `7407ebe` are ancestors of HEAD; `git rev-list --count` from the recorded base gives 4.
- Re-ran after Task 3: `cargo fmt --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace --locked` (33 + 6 passed), the Task 1 skeleton command (`skeleton ok`) and the Task 2 failure-path command (`FAILPATH_OK`).

---
*Phase: 01-pipeline-mvp*
*Completed: 2026-11-28*
