---
phase: 01-pipeline-mvp
plan: 05
subsystem: infra
tags: [rust, sizekey, golden-files, determinism, real-data-run, rebrickable]

requires:
  - phase: 01-04
    provides: "set files and index with sizeKey null, BTreeMap output order, BuildOptions with injectable generated_at"
provides:
  - "sizekey.rs: size_key(name) -> Option<f64>, a whitespace tokenizer (no regex crate), filled into every part and spare"
  - "tests/golden.rs: byte-exact tree comparison, two-build identity and reversed-CSV-rows determinism, UPDATE_GOLDEN regeneration"
  - "tests/fixtures/expected/: the committed golden tree (meta, families, categories, index and 11 set files) that Phase 2 loads"
  - "README output contract (every file, field order, nullable fields, sizeKey rules) and golden test guide"
  - "D-15 real-data report: 21,387 listed sets, 449 MB, index 2.37 MB raw / 420 KB gzipped, 6.4 s, about 220-265 MB peak memory"
affects: [phase-02-app, phase-03-sorting, phase-04-deploy]

plan_head_before: dd947afe42123e75432fc8fb82f7dbe1aaea17be
plan_head_after: 4bdf758c39466d9b8fb9fa079e63e28b4bfe79ac

actuals:
  tokens: 20000
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Golden harness hand-rolled in tests/golden.rs (no insta crate): sorted recursive walk, panic names path and first differing offset"
    - "Determinism proven by building a copy of the fixture with every CSV's data rows reversed and comparing with the committed tree"

key-files:
  created:
    - server/pipeline/src/sizekey.rs
    - server/pipeline/tests/golden.rs
    - server/pipeline/tests/fixtures/expected/ (meta.json, families.json, categories.json, sets/index.json, 11 set files)
  modified:
    - server/pipeline/src/lib.rs
    - server/pipeline/src/assemble.rs
    - server/pipeline/tests/sets_cli.rs
    - server/pipeline/README.md

key-decisions:
  - "A comma directly after a dimension is punctuation: `Plate Special 1 x 2, Top Clip` parses to 2. Found on real data, where 306 distinct part names gave null without it"
  - "sizeKey is emitted as a JSON float (`8.0`, `5.33`); only the ordering matters (RESEARCH A6)"
  - "Names with brackets around the dimensions (`[3 x 2 Base]`, `(2 x 6)`) or units (`24 x 14mm`) stay null on purpose; the app sorts them by name after the sized parts"

patterns-established:
  - "UPDATE_GOLDEN=1 is the only way to rewrite tests/fixtures/expected/; CI sets no environment variables"

requirements-completed: [PIPE-09, PIPE-07, PIPE-01]

coverage:
  - id: D1
    description: "Every part and spare carries sizeKey parsed from its name: the product of up to three dimensions rounded to 2 decimals (Plate 2 x 4 = 8, Brick Curved 1 x 4 x 1 1/3 = 5.33, Sail 17.5 x 14.5 = 253.75, 18 x 16 x 1 x 1 1/3 = 288), null for names without parseable dimensions"
    requirement: PIPE-07
    verification:
      - kind: unit
        ref: "server/pipeline/src/sizekey.rs#tests (18 tests)"
        status: pass
      - kind: other
        ref: "Task 1 verify: python3 -I check on the fixture build printing `sizeKey ok 112`"
        status: pass
    human_judgment: false
  - id: D2
    description: "cargo test --test golden builds the fixture and compares every output file byte for byte with tests/fixtures/expected/; a differing byte, an extra file or a missing file fails naming the path and offset; a missing or empty expected tree fails"
    requirement: PIPE-09
    verification:
      - kind: integration
        ref: "server/pipeline/tests/golden.rs#builds_fixture_exactly"
        status: pass
      - kind: other
        ref: "by hand: removing one byte from a copy of sets/8608-1.json made the test panic with `sets/8608-1.json differs at byte 101 (built 4127 bytes, expected 4126 bytes)`; restored; with no expected tree it panicked on the missing index.json before the tree was generated"
        status: pass
    human_judgment: false
  - id: D3
    description: "Two consecutive builds are byte-identical, and reversing the data rows of every fixture CSV gives output byte-identical to the committed tree"
    requirement: PIPE-01
    verification:
      - kind: integration
        ref: "server/pipeline/tests/golden.rs#two_builds_are_identical, shuffled_rows_build_identically"
        status: pass
    human_judgment: false
  - id: D4
    description: "Tests write only into their own tempdir; only the UPDATE_GOLDEN path writes into the repository; CI sets no environment variables; cargo test with default parallel threads passes on repeated runs"
    requirement: PIPE-09
    verification:
      - kind: other
        ref: "three consecutive full `cargo test --workspace` runs passed; yaml check of .github/workflows/ci.yml prints [] and grep finds no UPDATE_GOLDEN under .github"
        status: pass
    human_judgment: false
  - id: D5
    description: "One full pipeline build on the real dumps completes with no warning, no unmapped colour and no missing column; sizes, runtime and memory are reported"
    requirement: PIPE-07
    verification:
      - kind: other
        ref: "Task 3 verify: release build on dumps/ (DATA_VERSION 2026-11-28), exit 0, `listed 21387`, `D-07 within estimate`"
        status: pass
    human_judgment: false
  - id: D6
    description: "The golden tree matches the plan's rules for the right reasons (version choices, sub-set parts, no fig files, shapes of nullable fields); reading it as a data contract for Phase 2 and Phase 3 is a judgement"
    requirement: PIPE-09
    verification: []
    human_judgment: true
    rationale: "Tests freeze whatever the build produced. The hand-review checklist below was done by the executor, not by a test, so a person can re-read it once before Phase 2 relies on the tree."

duration: 4min
completed: 2026-11-28
status: complete
---

# Phase 1 Plan 05: sizeKey, Golden Tests and the Real-Data Run Summary

**Every part carries a parsed `sizeKey`, the whole fixture output is compared byte for byte with a committed golden tree (and survives reversed CSV rows), and a full run on the 28,702-set real dumps builds 21,387 listed sets in 6.4 s with no warnings**

## Performance

- **Duration:** about 4 min (start 2026-11-28T11:11:54Z, end 2026-11-28T11:15:04Z)
- **Tasks:** 3 (1 tracer with TDD, 1 auto, 1 auto with no file changes)
- **Files modified:** 7 source and doc files, plus the 15 golden files

## Accomplishments

- **Tracer (Task 1).** `size_key` is a whitespace tokenizer with a number rule (digits, optional `.digits`, no letters glued on), a fraction rule (non-zero denominator), mixed numbers and standalone fractions, `x`/`X` separators, and a three-dimension cap. A number not followed by `x` is skipped, so `Slope 45 2 x 2 Double` is 4. `assemble.rs` fills `size_key` for every part and spare. The end-to-end verify printed `sizeKey ok 112` (112 simple Brick/Plate/Tile names in the fixture agree with their product, and at least one part has a null `sizeKey`), so expansion went ahead.
- **Golden harness (Task 2).** `builds_fixture_exactly`, `two_builds_are_identical` and `shuffled_rows_build_identically` pass. The harness fails on a missing expected tree, on an extra or missing file (naming the path) and on one differing byte (naming the path and offset, with about 80 bytes of context from each side).
- **Real data (Task 3).** See the report below.

## Golden hand-review checklist (Task 2, step 2)

The expected tree was generated with `UPDATE_GOLDEN=1` and checked against `fixture_facts.json` and the CSVs before the commit:

| Check | Result |
|---|---|
| 9788325348397-1 uses version 12 | PASS: numParts 8 and 1 spare, equal to the oracle for version 12 (inventory 369259; version 11 has the higher id 369260) |
| 4535-1 is version 2, not version 1 | PASS: numParts 770, 167 distinct parts, 6 distinct spares, equal to the oracle (latestVersion 2) |
| 65415-1's parts come from 8608-1 and 8611-1 | PASS: its own inventory is empty and its 18 part rows equal the sum of the two sub-sets' rows exactly (numParts 54) |
| no fig-* file, no 022-2 file | PASS: the 11 set files are 1403-1, 4186868-1, 4186870-1, 4186872-1, 4186874-1, 4186875-1, 4535-1, 65415-1, 8608-1, 8611-1, 9788325348397-1 |
| a key in both `parts` and `spares` | PASS: 23 such rows, for example `6141` in 4186868-1 |
| a null elementId and a multi-id elementId | PASS: 19 rows with null elementId; 188 rows whose part and colour has several element ids in `elements.csv` all show the highest numeric one (for example 2456 in colour 0 with `245626` and `4181144` gives `4181144`) |
| a transparent row with familyId `transparent` | PASS: seven Trans-* colours (Trans-Red, Trans-Clear, Trans-Light Blue, Trans-Neon Orange and more) all have familyId `transparent` |
| a Metallic and special row | PASS: Chrome Silver and Pearl Light Gray have familyId `metallic-special` |
| 1403-1 has an imgUrl null | PASS: one part row has `imgUrl` null, and it is the only null imgUrl in the tree |
| every imgUrl starts `/img/` or is null | PASS: no other value; no `cdn.rebrickable.com` anywhere |
| meta.json | PASS: `{"dataVersion":"2026-11-28","generatedAt":"2026-11-28T00:00:00Z"}` |

## D-15 real-data report

Run: `cargo run -q --release -p rummage-pipeline -- build --input dumps --output out/v1` under `/usr/bin/time -v`, after the sizeKey comma fix. `out/` is gitignored; `git status --porcelain out` prints nothing.

| Item | Measured | Research figure |
|---|---|---|
| Data version | 2026-11-28 | |
| Listed sets | 21,387 | 21,387 |
| Files written | 21,391 (21,387 set files, `sets/index.json`, `meta.json`, `families.json`, `categories.json`) | |
| Total output bytes | 449,062,346 in files (`du -sb out/v1` says 449,668,554 because it counts the folders) | 451 MB |
| `sets/index.json` raw | 2,367,295 bytes | 2.37 MB |
| `sets/index.json` gzip level 6 | 420,097 bytes | 420 KB |
| Largest set file | `BIGBOX-1`, 488,140 bytes | 492 KB |
| Build runtime (`in Xs` on the `build:` line) | 6.4 s (wall 8.0 s including `cargo run`) | |
| Peak memory (`Maximum resident set size`) | 265,192 kB in the final run; 219,292 kB in the first release run | about 150-250 MB |
| Warnings | none (stderr holds only the `time -v` report) | |
| Unmapped colour or missing column | none | |
| Part rows | 1,536,989 in `parts`; 24.4 % have a null `sizeKey` | |

Peak memory went slightly above the research range in one of two release runs (265 MB), which is within noise of the 250 MB upper end and well inside any developer machine. No exceedance needs action.

**D-07: within estimate.** The index is 2.37 MB raw and 420 KB gzipped, below the 3 MB and 600 KB flag thresholds, and stays one file. No `FLAG D-07:` line applies.

**Phase 4 note.** Phase 4 must package 21,391 files and about 449 MB raw (about 59 MB if each file is gzipped, from the research measurement): a data image or volume, not a git-tracked folder. Hosting and per-file size limits are open questions there.

## Task Commits

1. **Task 1: End-to-end sizeKey (tracer, TDD)**
   - RED - `332376b` (test)
   - GREEN - `3c3d054` (feat)
2. **Task 2: Golden tests, expected tree, README** - `7971f5d` (test)
3. **Task 3: Real-data run and final gate** - no file changed, so no commit (no unmapped colour appeared, so `color_families.toml` and the review file stayed as they were)
4. **Fix found by Task 3** - `4bdf758` (fix): comma after a dimension

**Plan metadata:** the `docs(01-05)` commit that adds this file, STATE.md, ROADMAP.md and REQUIREMENTS.md.

`commits: 4` is the measured `git rev-list --count dd947af..HEAD`.

## TDD Gate Compliance

Task 1 followed RED then GREEN, both commits present and in order (`332376b` then `3c3d054`), with a later `fix` commit (`4bdf758`) that added two tests and the comma rule together. `workflow.tdd_mode` is not enabled and `gsd_run check tdd-red-evidence` has no adapter for `cargo test` output, so the semantic assessment is the durable record, as in plans 01-03 and 01-04.

- **RED (`332376b`):** a stub `size_key` returning `None` with 16 tests: `10 failed; 6 passed`. Each failure was an `assertion left == right` on the planned value (`left: None, right: Some(6.0)` and so on). The code compiled and every test ran. The six passing tests are the planned null cases and the extra edge cases (`Minifig Head`, empty name, a lone `x`, zero denominator, units, parentheses), which a stub returning `None` satisfies by accident, so they are characterization tests.
- **GREEN (`3c3d054`):** all 16 pass, and the whole workspace passes after `sets_cli.rs` stopped expecting `sizeKey` to be null.
- **Fix (`4bdf758`):** the real-data run showed null for `Plate Special 1 x 2, Top Clip [Open O]`. Two tests were added, the rule was added and both pass; no separate RED commit was made for this small follow-up (see Deviations: the tests and the rule were written together).

## Decisions Made

- **Comma rule.** A single trailing comma on a number or fraction token is dropped before parsing. Brackets and parentheses around dimensions and units glued to numbers stay unparsed, as the plan says.
- **Float output.** `sizeKey` serialises as `8.0`, not `8`. Both are JSON numbers; Phase 3 should read it as a number.
- **No new dependency.** `Cargo.toml` is unchanged.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] sets_cli expected sizeKey to be null**
- **Found during:** Task 1 (full test run after the GREEN change)
- **Issue:** `sets_cli.rs::writes_index_and_set_files` asserted `p["sizeKey"].is_null()`, which was the plan 01-04 placeholder.
- **Fix:** it now asserts null or a number.
- **Files modified:** `server/pipeline/tests/sets_cli.rs`
- **Committed in:** `3c3d054`

**2. [Rule 1 - Bug] A comma after a dimension made the name unparseable**
- **Found during:** Task 3 (inspecting the real output after the run)
- **Issue:** the plan's rule treats `2,` as a token with something glued on, so 306 of 62,046 distinct real part names (`Plate Special 1 x 2, Top Clip`, `Wedge Plate 8 x 3, 22 degrees Right`) got a null `sizeKey` and would have sorted after every sized part.
- **Fix:** `clean()` strips one trailing comma before the number and fraction rules. Null names fell from 318 to 12 of those that contain `N x M`; the 12 left are bracketed (`[3 x 2 Base]`), unit-suffixed (`24 x 14mm`) or irregular (`2 x 2x 1 2/3`) and stay null by the plan's rules.
- **Files modified:** `server/pipeline/src/sizekey.rs` (2 tests, 1 helper)
- **Verification:** 18 sizekey tests pass; the golden tree did not change because no fixture name has a comma after its dimensions; the real run was repeated.
- **Committed in:** `4bdf758`
- The fix was written together with its two tests rather than RED first, because it was found by inspecting output rather than by a new requirement. That is a process shortfall against the TDD reference.

### Plan wording interpreted

- Task 2's CI acceptance command (`python3 -I -c '...sorted(j.get("env") ...)'`) has a scoping error (`j` is used outside its generator) and raises `NameError`. The same check, written correctly, prints `[]`, and `grep -rn UPDATE_GOLDEN .github` finds nothing.
- The byte-removal check printed `differs at byte 101`: the byte removed at offset 100 was equal to its neighbour, so the first difference is one later.
- `du -sb out/v1` counts directories, so total bytes are reported from the `build:` line and, separately, from `du`.

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug) plus wording notes
**Impact on plan:** None on scope. The comma rule raises the share of sized parts on real data by 306 part names.

## Issues Encountered

None blocking. The `/usr/bin/time` peak memory differed by about 45 MB between two release runs on the same input.

## Known Stubs

None. `sizeKey` is filled everywhere; its null cases are the documented ones (24.4 % of part rows).

## Threat Flags

None. T-01-09 is mitigated: regeneration only with `UPDATE_GOLDEN=1`, no CI environment variables, the checklist above, and the independent oracle test from plan 01-04. T-01-12 accepted: one run of 6.4 s and 265 MB.

## Next Phase Readiness

- Phase 1 has all five plans; the pipeline builds the full real catalogue and the fixture output is committed as `server/pipeline/tests/fixtures/expected/`.
- Phase 2 loads that tree. Phase 3 sorts by category, then `sizeKey`, then name (nulls after the sized parts).
- Phase 4 packages 21,391 files and about 449 MB, and still has the open question about whether `/img/` may proxy or cache Rebrickable's CDN (RESEARCH A10).

## Self-Check: PASSED

- FOUND: server/pipeline/src/sizekey.rs, server/pipeline/tests/golden.rs, server/pipeline/tests/fixtures/expected/sets/index.json, server/pipeline/README.md (contains `sizeKey`)
- FOUND commits (ancestors of HEAD): 332376b, 3c3d054, 7971f5d, 4bdf758
- Re-ran at the end: `cargo fmt --check`, `clippy --workspace --all-targets -D warnings`, `cargo test --workspace --locked` (121 library tests, 11 fetch, 6 build, 3 families CLI, 3 golden, 9 sets CLI), the Task 3 release build; the Task 1 verify (`sizeKey ok 112`) was run after the GREEN commit, before the comma fix

---
*Phase: 01-pipeline-mvp*
*Completed: 2026-11-28*
