---
phase: 01-pipeline-mvp
plan: 03
subsystem: infra
tags: [rust, ureq, flate2, rebrickable, fixtures, python, golden-files]

requires:
  - phase: 01-01
    provides: "swap::begin/commit, clock::utc_date/now_unix, cli::parse, PipelineError, csvio"
provides:
  - "`pipeline fetch --dir <dir> [--force]`: nine dumps streamed, gunzipped, swapped in atomically, DATA_VERSION written"
  - "Once-a-day guard (24 h) with --force; binary-only fetch module, library and `build` stay offline"
  - "Real dumps in the gitignored /dumps/ of the main checkout (DATA_VERSION 2026-11-28)"
  - "Golden fixture slice (7 CSVs + DATA_VERSION, about 70 KB) for 12 sets and 16 minifigs"
  - "slice_fixtures.py with an independent Python expansion oracle, and fixture_facts.json"
affects: [01-02, 01-04, 01-05, phase-02-app, phase-04-deploy]

plan_head_before: 025e974c122def3d7d5d5d29ac12ff4c76810cc4
plan_head_after: 0ca3fc0a12ce9ec96d2e6a35e2db0223727f759b

actuals:
  tokens: 21000
  tasks: 3
  commits: 5

tech-stack:
  added: [ureq 3.5.2, flate2 1.1.11]
  patterns:
    - "Network code lives in a binary-only module; the library is offline and testable"
    - "fetch reuses swap::begin/commit so a failed download leaves the old dumps untouched"
    - "Pure helpers (should_skip over (exists, mtime), newest_version, http_date_to_ymd, gunzip_to_file) carry the logic so tests run offline with fixed times"
    - "Fixture facts come from an expansion written separately from the Rust code (oracle)"

key-files:
  created:
    - server/pipeline/src/fetch.rs
    - server/pipeline/tests/fixtures/slice_fixtures.py
    - server/pipeline/tests/fixtures/README.md
    - server/pipeline/tests/fixtures/fixture_facts.json
    - server/pipeline/tests/fixtures/csv/sets.csv
    - server/pipeline/tests/fixtures/csv/inventories.csv
    - server/pipeline/tests/fixtures/csv/inventory_parts.csv
    - server/pipeline/tests/fixtures/csv/inventory_minifigs.csv
    - server/pipeline/tests/fixtures/csv/inventory_sets.csv
    - server/pipeline/tests/fixtures/csv/parts.csv
    - server/pipeline/tests/fixtures/csv/elements.csv
    - server/pipeline/tests/fixtures/csv/DATA_VERSION
  modified:
    - .gitignore
    - server/Cargo.lock
    - server/pipeline/Cargo.toml
    - server/pipeline/src/cli.rs
    - server/pipeline/src/main.rs
    - server/pipeline/README.md

key-decisions:
  - "ureq agent is HTTPS-only with redirects off (max_redirects 0) and a 600 s global timeout: only the nine fixed CDN URLs can ever be reached, and a CDN redirect fails loudly instead of being followed"
  - "A file modification time in the future counts as fresh for the once-a-day guard, so clock skew can never cause an extra download"
  - "Network read errors surface as the Gzip error (message carries the cause) because the decoder wraps the body reader; write errors stay Io"
  - "FetchReport.skipped carries #[allow(dead_code)]: the field is part of the planned interface and asserted in tests, but main only prints lines"

patterns-established:
  - "Fixture closure = chosen sets plus every fig and sub-set they reach, all inventory versions; header lines verbatim, rows in dump order, so the slice is byte-reproducible"
  - "slice_fixtures.py exits 1 naming any inventory rule the slice no longer covers"

requirements-completed: [PIPE-01, PIPE-09]

coverage:
  - id: D1
    description: "pipeline fetch downloads the nine dumps over a streamed reader (inventory_parts is 134.8 MB unpacked), unpacks them and writes DATA_VERSION through swap::begin/commit; real headers contain every column the pipeline reads"
    requirement: PIPE-01
    verification:
      - kind: other
        ref: "Task 1 verify: fetch --dir dumps then python3 -I header/size/DATA_VERSION/no-leftover check printing `dumps ok 2026-11-28`"
        status: pass
    human_judgment: false
  - id: D2
    description: "Once-a-day guard: all nine files plus DATA_VERSION under 24 h old skips with the --force hint and no HTTP request; --force never consults it; a missing file, a 25 h old file or a missing DATA_VERSION allows the download"
    requirement: PIPE-01
    verification:
      - kind: unit
        ref: "server/pipeline/src/fetch.rs#tests (11 tests: skips_when_all_files_are_fresh, does_not_skip_when_a_file_is_25_hours_old, force_never_consults_the_guard, should_skip_reads_the_real_folder, ...)"
        status: pass
      - kind: other
        ref: "second `fetch --dir dumps` printed `skipping download (use --force to download again)`"
        status: pass
    human_judgment: false
  - id: D3
    description: "Gzip handling: a stream cut in half is a FetchError::Gzip naming the file; http_date_to_ymd and newest_version parse IMF-fixdate and fall back to today's UTC date"
    requirement: PIPE-01
    verification:
      - kind: unit
        ref: "server/pipeline/src/fetch.rs#gunzip_of_a_cut_stream_is_a_gzip_error, http_dates, newest_version_picks_the_latest_date, newest_version_falls_back_to_today"
        status: pass
    human_judgment: false
  - id: D4
    description: "A failed fetch leaves the previous dumps untouched (temp sibling plus swap)"
    requirement: PIPE-01
    verification:
      - kind: unit
        ref: "server/pipeline/src/swap.rs#rollback_restores_target_when_rename_in_fails (plan 01-01) plus Drop of TempOutput on every early return in fetch::run"
        status: pass
    human_judgment: true
    rationale: "No test makes the real network fail part-way through nine files; atomicity rests on the swap tests from plan 01-01 and on the code path (every `?` before swap::commit drops the temp folder)."
  - id: D5
    description: "Golden fixture slice is deterministic, under 2 MB (about 70 KB), covers all 15 inventory rules, and fixture_facts.json holds the per-set oracle totals"
    requirement: PIPE-09
    verification:
      - kind: other
        ref: "Task 3 verify 1: two slicer runs diff-identical to each other and to the committed files (`VERIFY1_OK`)"
        status: pass
      - kind: other
        ref: "Task 3 verify 2: rulesCovered all true, an unlisted set exists, golden sets listed (`facts ok 12`), then cargo test -p rummage-pipeline"
        status: pass
    human_judgment: false
  - id: D6
    description: "The oracle is independent: its numbers match the figures the planner measured separately (4535-1 770/10/167, 65415-1 54, 9788325348397-1 8/1), and own totals match sets.csv num_parts (34 for 4535-1, 0 for 65415-1, 47 for 4186875-1)"
    requirement: PIPE-09
    verification:
      - kind: other
        ref: "comparison of fixture_facts.json with 01-03-PLAN.md measured facts and sets.csv num_parts"
        status: pass
    human_judgment: true
    rationale: "Independence is by construction (separate Python code), not proven; the Rust expansion in plan 01-04 is what will actually be checked against it."

duration: 7min
completed: 2026-11-28
status: complete
---

# Phase 1 Plan 03: Fetch Command and Golden Fixture Summary

**`pipeline fetch` streams the nine Rebrickable dumps through a gunzip reader into a temp folder and swaps them in atomically (once a day, `--force` to override), and a deterministic 70 KB fixture of 12 real sets covering all 15 inventory rules ships with an independent Python oracle**

## Performance

- **Duration:** about 7 min
- **Started:** 2026-11-28T09:18:00Z (approximate; the start time was not captured at launch)
- **Completed:** 2026-11-28T09:25:00Z
- **Tasks:** 3
- **Files modified:** 18 (12 created, 6 modified)

## Accomplishments

- **Fetch, real run.** `pipeline fetch --dir dumps` took about 4 s wall (download, gunzip, swap). `DATA_VERSION` is **2026-11-28**. Unpacked sizes: sets 2,790,166 B; inventories 905,117 B; inventory_parts 134,813,805 B (well over the 10 MB read limit, so streaming matters); inventory_minifigs 522,409 B; inventory_sets 89,616 B; parts 5,802,537 B; part_categories 1,660 B; colors 13,781 B; elements 2,903,403 B. About 148 MB in total. No `.dumps.*` sibling was left behind, and every column the pipeline reads is present in the real headers.
- **Guard.** A second fetch printed `fetch: all 9 files in .../dumps are less than 24 hours old; skipping download (use --force to download again)` and made no request. `fetch` is declared only in `main.rs` (`grep -rl 'ureq::'` lists only `fetch.rs`).
- **Fixture.** `slice_fixtures.py` cuts the closure of the five chosen sets: 28 set or fig numbers (12 sets, 16 minifigs), 40 inventories, 506 `inventory_parts` rows, 204 parts, 396 elements. The slice is about 70 KB, two runs are byte-identical, and all 15 rules in `rulesCovered` are true. `tests/fixtures/README.md` records why each set was chosen and how to regenerate.
- Gates: `cargo fmt --check`, `clippy --workspace --all-targets -D warnings` and `cargo test --workspace` pass (36 library, 11 fetch, 6 integration tests).

## Final fixture set list (no alternate was needed)

`4535-1`, `9788325348397-1`, `65415-1`, `022-2` (empty), `1403-1` (part with no image). Closure also holds the sub-sets `4186868-1`, `4186870-1`, `4186872-1`, `4186874-1`, `4186875-1` (of 4535-1) and `8608-1`, `8611-1` (of 65415-1), plus 16 `fig-*` minifigs.

## fixture_facts.json values for the golden sets

| Set | latest version (inventory id) | own non-spare | expanded non-spare | spare | distinct parts / spares | listed |
|---|---|---|---|---|---|---|
| 4535-1 | 2 (87431) | 34 | 770 | 10 | 167 / 6 | yes |
| 9788325348397-1 | 12 (369259) | 4 | 8 | 1 | 8 / 1 | yes |
| 65415-1 | 1 (178584) | 0 | 54 | 3 | 18 / 3 | yes |
| 022-2 | 1 (205121) | 0 | 0 | 0 | 0 / 0 | no |
| 1403-1 | 1 (26615) | 3 | 3 | 0 | 3 / 0 | yes |

These match the figures the planner measured on the same date. The facts were produced with `--subset-spares fold` (the A3 proposal). Plan 01-04 re-runs the slicer with `drop` if the user chose that.

## Task Commits

1. **Task 1: pipeline fetch (tracer)** - `64098f7` (feat). Tracer gate: the verify command passed end to end (`dumps ok 2026-11-28`), so expansion went ahead.
2. **Task 2: once-a-day guard (TDD)**
   - RED - `6806f4c` (test)
   - GREEN - `98dd436` (feat)
   - REFACTOR: none needed
3. **Task 3: fixture slice, oracle, README** - `c8f88dc` (feat)
4. **README size correction** - `0ca3fc0` (docs)

**Plan metadata:** the `docs(01-03)` commit that adds this file, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## TDD Gate Compliance

Task 2 followed RED then GREEN. `workflow.tdd_mode` is not enabled and `gsd_run check tdd-red-evidence` has no adapter for `cargo test` output, so no classifier record exists. The semantic assessment is the durable record.

- **RED (`6806f4c`):** stubs `should_skip` and `fresh_enough` returning `false` and `should_download` returning `true`, plus 11 tests. Three target tests failed on assertions about the planned behaviour (`skips_when_all_files_are_fresh`, `should_skip_reads_the_real_folder`, `force_never_consults_the_guard`, each a panic at an `assert!` line). The code compiled, every test ran, and no fixture or setup fault was involved. Eight tests passed at RED: they check negative cases the stubs satisfy by accident, or functions finished in Task 1 (`http_date_to_ymd`, `newest_version`, `gunzip_to_file`), so they are characterization tests.
- **GREEN (`98dd436`):** all 11 fetch tests pass, plus the 42 other tests. **REFACTOR:** none.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] Redirects off and HTTPS-only on the ureq agent**
- **Found during:** Task 1
- **Issue:** the plan names a fixed HTTPS host (T-01-04) but ureq follows up to 10 redirects by default, so a CDN redirect could lead the download to another host.
- **Fix:** `https_only(true)` and `max_redirects(0)` on the agent. The CDN answered 200 directly, so nothing broke.
- **Files modified:** `server/pipeline/src/fetch.rs`
- **Committed in:** `64098f7`

**2. [Rule 1 - Bug] Future modification times counted as stale**
- **Found during:** Task 2 (GREEN design)
- **Issue:** a first draft of the guard treated a file whose mtime is later than `now` (clock skew) as not fresh, which would cause an extra download and break the once-a-day rule.
- **Fix:** a future mtime counts as fresh.
- **Files modified:** `server/pipeline/src/fetch.rs`
- **Committed in:** `98dd436`

### Plan wording interpreted

- Task 3 lists `tests/build_cli.rs` in `<files>` and asks that `missing_data_version_fails_before_writing` delete the copied DATA_VERSION. It already did (`let _ = fs::remove_file(input.join("DATA_VERSION"))` from plan 01-01), and all 6 integration tests pass with the new fixture, so the file was not changed.
- The plan's `FetchReport.skipped` is only read by tests, so it carries `#[allow(dead_code)]` to keep `clippy -D warnings` green.
- The README claimed "about 100 KB" from `du` block sizes; the real byte total is 69,747, corrected in `0ca3fc0`.
- The 12-set slice is larger than the "27 set or fig numbers, 39 inventories, about 503 rows" the planner measured (28, 40, 506). The difference is one fig and one inventory (the dump gained a row between the planner's run and this one, or the planner's count excluded 022-2). It does not affect any rule.

---

**Total deviations:** 2 auto-fixed (1 bug, 1 missing-critical)
**Impact on plan:** None on scope. Both changes tighten behaviour the plan already required.

## Issues Encountered

None. `cargo` needed `. "$HOME/.cargo/env"` in each shell, as noted in the 01-01 summary.

## Known Stubs

None.

## Threat Flags

None. The only new network surface is the one in the plan's threat model (T-01-04 to T-01-06): nine fixed HTTPS URLs on `cdn.rebrickable.com`, no redirects, streamed bodies with the gzip CRC checked, temp-folder swap, once-a-day guard. T-01-10: the slicer ran as `python3 -I`, standard library only, writing only to `--out` and `--facts`. T-01-SC: only `ureq` and `flate2` were added (plus their transitive crates, notably `ring` and `rustls`); `Cargo.lock` is committed and CI uses `--locked`.

## Flagged assumptions carried forward

- The nightly job in Phase 4 will download from `cdn.rebrickable.com` once a day from automation. Whether `/img/` may proxy or hotlink the CDN images is still open (RESEARCH A10), a Phase 4 question.
- The terms facts (once-a-day, no scraping) come from a Wayback snapshot of 2026-10-29, not the live page (A7).
- The fixture is a snapshot of the 2026-11-28 dumps. Regenerating it later gives different numbers; `fixture_facts.json` must be regenerated with it.
- `colors.csv` is not in the fixture. Plan 01-02 owns it, and `part_categories.csv` from plan 01-01 stays as it was.
- No test makes a real multi-file download fail part-way; atomicity relies on plan 01-01's swap tests.

## User Setup Required

None.

## Next Phase Readiness

- Ready for 01-04 (inventory expansion): compare the Rust output with `fixture_facts.json`; `sets.{setNum}.{latestVersion, latestInventoryId, versions, ownNonSpareTotal, nonSpareTotal, spareTotal, distinctParts, distinctSpares, listed}` and `rulesCovered` are the contract. Re-run the slicer with `--subset-spares drop` if the user picks that for A3.
- Ready for 01-05: the real dumps are in `dumps/` at the main checkout (resolve with `git rev-parse --path-format=absolute --git-common-dir`). The fixture holds sets that are listed and one that is not (`022-2`).
- 01-02 (colour families) runs after this plan and adds `colors.csv` to the fixture folder; the fixture's other files do not depend on it.

## Self-Check: PASSED

- All 12 created files and the 6 modified files exist on disk; `dumps/` holds 9 CSVs plus DATA_VERSION and `git status --porcelain dumps` prints nothing.
- Commits `64098f7`, `6806f4c`, `98dd436`, `c8f88dc`, `0ca3fc0` are ancestors of HEAD; `git rev-list --count` from the recorded base gives 5.
- Re-ran after Task 3: `cargo fmt --check`, `clippy --workspace --all-targets -D warnings`, `cargo test` (36 + 11 + 6 passed), Task 1 and Task 3 verify commands, and a second `fetch` that skipped.

---
*Phase: 01-pipeline-mvp*
*Completed: 2026-11-28*
