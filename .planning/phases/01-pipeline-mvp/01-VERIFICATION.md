---
phase: 01-pipeline-mvp
verified: 2026-11-28T13:00:00Z
status: human_needed
score: 5/5 roadmap success criteria verified (all nine PIPE requirements satisfied)
covered_files:
  - .github/workflows/ci.yml
  - .planning/phases/01-pipeline-mvp/01-01-PLAN.md
  - .planning/phases/01-pipeline-mvp/01-01-SUMMARY.md
  - .planning/phases/01-pipeline-mvp/01-02-PLAN.md
  - .planning/phases/01-pipeline-mvp/01-02-SUMMARY.md
  - .planning/phases/01-pipeline-mvp/01-03-PLAN.md
  - .planning/phases/01-pipeline-mvp/01-03-SUMMARY.md
  - .planning/phases/01-pipeline-mvp/01-04-PLAN.md
  - .planning/phases/01-pipeline-mvp/01-04-SUMMARY.md
  - .planning/phases/01-pipeline-mvp/01-05-PLAN.md
  - .planning/phases/01-pipeline-mvp/01-05-SUMMARY.md
  - .planning/phases/01-pipeline-mvp/01-REVIEW-FIX.md
  - server/pipeline/Cargo.toml
  - server/pipeline/README.md
  - server/pipeline/src/assemble.rs
  - server/pipeline/src/categories.rs
  - server/pipeline/src/cli.rs
  - server/pipeline/src/clock.rs
  - server/pipeline/src/csvio.rs
  - server/pipeline/src/error.rs
  - server/pipeline/src/families.rs
  - server/pipeline/src/fetch.rs
  - server/pipeline/src/imgurl.rs
  - server/pipeline/src/inventory.rs
  - server/pipeline/src/lib.rs
  - server/pipeline/src/main.rs
  - server/pipeline/src/output.rs
  - server/pipeline/src/sizekey.rs
  - server/pipeline/src/swap.rs
  - server/pipeline/src/tables.rs
  - server/pipeline/tests/build_cli.rs
  - server/pipeline/tests/families_cli.rs
  - server/pipeline/tests/golden.rs
  - server/pipeline/tests/sets_cli.rs
covered_digest: "v4:sha256:863712f2709b7ce35912d7c3164fd335a6bb0f8b61feb81e328d3a487b9a8ada"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: passed
  previous_score: 5/5
  gaps_closed: []
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "Re-read tests/fixtures/expected/ once as the data contract that Phases 2 and 3 will consume (version choices, sub-set parts, no fig files, nullable fields)"
    expected: "Every value in the golden tree matches the rules in the plans for the right reasons, not merely what the build happened to produce"
    why_human: "01-05 decision D6 is declared human_judgment: true. The golden tests freeze whatever the build produced, so no test can say the frozen content is right. Independent evidence exists (Python oracle in slice_fixtures.py, my own real-data sampling), but the plan itself asks for a person to read it once."
warnings:
  - id: CR-01-residual
    summary: "The foreign-folder guard does not cover the tool's own sidecar names. `build --input X/.v1.old --output X/v1` (v1 already present) exits 0 and deletes the input folder, because swap::begin removes `.v1.old` unconditionally. The same applies to a `.v1.tmp-*` input, and by the same code path to `fetch --dir`."
    disposition: "Does not falsify a must-have and none of the CR-01 cases listed in the review is still open. Needs a deliberately hidden dot-folder input named exactly like the output's sidecar, so it is a contrived misuse. Worth closing before Phase 4 automation: make begin/commit delete `.old` and stale `.tmp-*` only if the recogniser accepts them, or include the sidecar paths in ensure_disjoint."
  - id: MVP-GUARD
    summary: "ROADMAP marks Phase 1 `Mode: mvp`, but the goal is not a User Story, so the MVP user-story guard would not pass. 01-01-PLAN already notes this and defers to /gsd-mvp-phase 1. Verified goal-backward against the stated goal instead."
    disposition: "Informational"
---

# Phase 1: Pipeline MVP Verification Report

**Phase Goal:** One command turns Rebrickable CSV dumps into the static JSON every later phase reads, and the output is provably correct.
**Verified:** 2026-11-28
**Status:** human_needed (every automated check passes; one plan-declared human-judgement item remains)
**Re-verification:** Yes. The previous report (status `passed`) predated review-fix commits fc23da6 (CR-01), 81e552e (WR-02), 963c251 (WR-01) and 610e428 (WR-03). Every check below was re-run against HEAD 2b7991a.

Status note: the previous report listed D6 as "non-blocking human judgement" and still said `passed`. The decision tree says `passed` is valid only when the human-verification list is empty, so that item moves the status to `human_needed`. No must-have regressed.

## Goal Achievement

### Observable Truths (ROADMAP success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | CLI against a local CSV dir writes `meta.json`, `families.json`, `categories.json`, `sets/index.json` (newest year first) and minified `sets/{setNum}.json`, image URLs `/img/...` | VERIFIED | Release build of HEAD on the real dumps: 21,391 files, 21,387 listed sets, 449 MB, 6.3 s. Index sorted year-descending (checked all 21,387; first entry year 2027). `grep -rl cdn.rebrickable` over the whole real output: 0 files. Fixture build: 15 files. |
| 2 | Set file reflects the rules: highest version, minifig/sub-set expansion, merge with summed qty, separate `spares`, elementId highest numeric or null | VERIFIED | `9788325348397-1` on real data: 8 parts, 1 spare, `spares` key present. Byte-exact golden suite (below) covers 4535-1, 9788325348397-1, 65415-1 (empty own inventory, parts from sub-sets), plus 022-2 and 1403-1. 130 unit tests cover version, expansion, merge, spares and element pick. |
| 3 | Every colour lands in one of 14 families; an unmapped colour or missing column fails with a naming message | VERIFIED | `families.json` has 14 entries; real run maps all colours. Injected colour 77777: `error: color_families.toml: 1 colour(s) from colors.csv not mapped to any family: 77777 "Mystery Hue"`, exit 1. Renamed column: `error: part_categories.csv: missing column \`name\` (found: id,title)`, exit 1. |
| 4 | A failed run leaves previous output untouched (temp dir then swap) | VERIFIED (re-checked after CR-01 and WR-02) | Built `R/v1`, hashed every file, then ran a build with a renamed column and a build with an unmapped colour. Both exited 1 and the tree hash was identical afterwards, with nothing but `v1` in the parent (no `.tmp-*`, no `.old`). Successful re-run over an existing output replaces it and leaves no sidecars. Swap order unchanged in `lib.rs::build`: validation, then `swap::begin`, then writes, `commit` last. |
| 5 | `cargo test` passes incl. rule unit tests and golden tests on 2-3 fixture sets | VERIFIED | HEAD: `cargo fmt --check` clean, `cargo clippy --workspace --all-targets --locked -D warnings` clean, `cargo test --workspace --locked`: 130 unit + 18 binary + 11 (build_cli) + 3 (families_cli) + 3 (golden) + 9 (sets_cli), 0 failures. `cargo +1.85 check --workspace --all-targets --locked` passes (WR-01). |

**Score:** 5/5 roadmap truths verified, 0 behavior-unverified.

### Golden tests (byte-exact) after the fixes

`git diff fc23da6~1 HEAD` touches nothing under `server/pipeline/tests/fixtures/`, so `expected/` is unchanged and still passes. Mutation check: I changed one byte of `expected/meta.json` (2026 to 2025); `builds_fixture_exactly` failed with `meta.json differs at byte 19`. I restored the file; `git status` shows it clean and all 3 golden tests pass again. Two builds of the real dumps differ only in `meta.json` `generatedAt` (expected timestamp); every other file is identical.

### CR-01: own evidence (not the fixer's claim)

Binary: `cargo build --release --locked` from HEAD. Every case run in a scratch folder with a copy of the fixture CSVs.

| Case | Command shape | Result | Data intact |
|------|---------------|--------|-------------|
| Input equals output | `build --input A --output A` | exit 1, `overlap` error | Yes, 10 input files still present |
| Output nested in input | `--input B --output B/out` | exit 1, `overlap` | Yes, no `out` created |
| `..` spelling of same folder | `--output C/sub/../../C` | exit 1, `overlap` | Yes |
| Output encloses input | `--input D/in --output D` | exit 1, `overlap` | Yes, `D/keep.txt` and `D/in` kept |
| Symlink to the input | `--input E --output Elink` (Elink -> E) | exit 1, `overlap` | Yes |
| Foreign output folder | `--output F` holding `notes.txt` | exit 1, `refusing to replace this folder ... notes.txt` | Yes, file and contents kept |
| `sets/` holding a non-JSON file | `--output G` | exit 1, refused naming `sets` | Yes |
| Output is a file | `--output Hfile` | exit 1, `not a directory` | Yes |
| Output is a symlink to a foreign folder | `--output Ilink` | exit 1, refused naming `a.txt` | Yes, link and target kept |
| Fetch into a foreign folder | `fetch --dir J --force` (J holds `notes.txt`, `colors.csv`) | exit 1, refused before any download (`begin` runs ahead of the first HTTP call in `fetch::run`; I confirmed the order in the source, and no network request was made) | Yes |
| Fetch, symlinked `colors.csv` | `fetch --dir K` | exit 1, refused | Yes, symlink untouched |
| Fetch, folder with a subfolder | `fetch --dir L` | exit 1, refused naming `sub` | Yes |
| Own output replaced | two consecutive builds into `N/v1` | exit 0 both times, 15 files, no sidecars | n/a |

Result: every misuse named in the task (equal, nested, foreign output, foreign fetch dir) is refused with nothing deleted. The refusal is exercised by committed tests (`build_cli.rs`: `output_equal_to_input_is_refused_and_nothing_is_deleted`, `output_inside_or_around_the_input_is_refused`, `output_folder_holding_other_files_is_refused_and_kept`, `an_empty_output_folder_is_filled`, `fetch_refuses_a_folder_of_other_files_before_any_download`), all passing.

**Residual hazard found (WARNING, not a blocker).** With `P/v1` already present and the input given as `P/.v1.old`, `build` exits 0 and `P/.v1.old` is gone afterwards (so the input folder was deleted). Cause: `swap::begin` runs `remove_dir_all(old)` when both target and `.old` exist, before `ensure_replaceable`, and `commit` removes `.old` again, neither guarded by the recogniser; `ensure_disjoint` compares only input against output, not against the sidecar paths `.<name>.old` and `.<name>.tmp-*`. Same for a `.v1.tmp-*` input (stale-tmp sweep). With the target absent, the `.old` is renamed to the target and then refused as foreign, so it is moved, not deleted. This needs a hidden dot-folder named exactly like the output's sidecar, so it is deliberate or very unlikely misuse. The fix is small (only delete sidecars the recogniser accepts, or add them to `ensure_disjoint`) and best done before Phase 4 automates the CLI.

### Requirements Coverage

| Requirement | Source Plan | Status | Evidence |
|-------------|-------------|--------|----------|
| PIPE-01 | 01-01, 01-03, 01-05 | SATISFIED | Name-based column lookup; named missing-column error reproduced; `fetch` header check (`DUMP_CHECKS`) added in WR-02 |
| PIPE-02 | 01-04 | SATISFIED | Integer version compare; v12 chosen for 9788325348397-1; golden covered |
| PIPE-03 | 01-04 | SATISFIED | Recursive expansion with multiplication; 65415-1 golden |
| PIPE-04 | 01-04 | SATISFIED | Merge and separate `spares`; unit and golden tests |
| PIPE-05 | 01-04 | SATISFIED | Highest numeric element id or null; order-independent tests; shuffled-row golden |
| PIPE-06 | 01-02 | SATISFIED | 14 families, fail-closed validation reproduced on a real injected colour |
| PIPE-07 | 01-01, 01-04, 01-05 | SATISFIED | All five file kinds on a real run, minified, `/img/` only, 0 CDN URLs |
| PIPE-08 | 01-01, 01-03 | SATISFIED | Temp dir plus rename-aside swap; failed runs leave output hash-identical (re-verified after fixes); CR-01 guards add refusal before any work. See residual sidecar warning. |
| PIPE-09 | 01-04, 01-05 | SATISFIED | 130 unit tests plus byte-exact golden, determinism and shuffled-row tests; mutation check shows the golden compare is not vacuous |

All nine IDs appear in PLAN frontmatter (01-01: PIPE-01/07/08; 01-02: 06/07/09; 01-03: 01/09; 01-04: 02/03/04/05/07/09; 01-05: 09/07/01) and are marked Complete in REQUIREMENTS.md. PIPE-08 is claimed by 01-01 and 01-03. No orphaned requirements.

### Review-fix regression check

| Fix | Verified |
|-----|----------|
| CR-01 (fc23da6) | Yes, see table above; residual sidecar warning |
| WR-02 (81e552e) | `check_dump` and size cap in place; floors (sets 250 KB ... inventory_parts 10 MB) sit well under the real dumps (2.8 MB ... 134.8 MB); real `dumps/` folder passes `is_dump_folder`. 18 fetch tests pass. Network path not run, as instructed. |
| WR-01 (963c251) | `cargo +1.85 check --workspace --all-targets --locked` passes. |
| WR-03 (610e428) | `ci.yml` read: `permissions: contents: read`, per-job timeout, concurrency group, pinned checkout SHA, `--locked` on clippy, `msrv` job. Not run on GitHub; only inspected. |

### Prohibitions (test-tier)

| Prohibition | Status | Evidence |
|-------------|--------|----------|
| No trademark in crate/binary/workflow/dir names | VERIFIED | package `rummage-pipeline`, bin `pipeline`; no hit in Cargo.toml or workflows |
| No absolute third-party URL in output | VERIFIED | 0 `cdn.rebrickable` hits in the full real output; asserted in `sets_cli.rs` |
| Fetch: fixed CDN URLs, no redirects, once per 24 h | VERIFIED by code and unit tests | Network not exercised (offline). No wired probe-core descriptor, so this is ordinary test evidence, flagged rather than green-by-default. |

### Anti-Patterns

`grep` for TBD, FIXME, XXX, TODO, HACK across `server/pipeline/src`, `tests/*.rs`, README and `.github`: no hits. Info only: in `output.rs` the doc comment "Writes `value` as minified JSON..." now sits above `OUTPUT_ENTRIES` instead of `write_json` (cosmetic, introduced by fc23da6).

### Human Verification Required

#### 1. Read the golden tree as a data contract (D6)

**Test:** Open `server/pipeline/tests/fixtures/expected/` once (index, the three golden set files, families, categories) and check it against the plan rules.
**Expected:** Version choices, sub-set parts, absence of fig files, and nullable `elementId`/`imgUrl`/`sizeKey` shapes are what Phases 2 and 3 should read.
**Why human:** The plan marks this `human_judgment: true`; the golden tests freeze whatever the build produced.

### Gaps Summary

No gaps. The goal holds: one command (`pipeline build`) turns the real 28,702-set dumps into the full static JSON tree in 6.3 s, the output is deterministic apart from `generatedAt`, and correctness is backed by a byte-exact golden suite that I confirmed fails on a one-byte change. The four review fixes caused no regression, PIPE-08 included. CR-01 as reviewed is closed on the evidence above, with one contrived sidecar-name variant left as a warning.

---

_Verified: 2026-11-28_
_Verifier: Claude (gsd-verifier)_
