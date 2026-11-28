---
phase: 01-pipeline-mvp
plan: 04
subsystem: infra
tags: [rust, inventory-expansion, rebrickable, json-contract, oracle-tests]

requires:
  - phase: 01-01
    provides: "csvio::Table/Row, output::write_json, swap::begin/commit, PipelineError, build() skeleton"
  - phase: 01-02
    provides: "load_colors, FamilyMap::family_id, the confirmed family ids, decisions A3 (fold) and A4 (hard error)"
  - phase: 01-03
    provides: "golden fixture slice and fixture_facts.json (independent Python oracle, built with --subset-spares fold)"
provides:
  - "sets/index.json and sets/{setNum}.json written by `pipeline build` with the full data contract (field names, key order, nullable fields)"
  - "tables.rs: typed name-based load of seven tables, all BTreeMap, element-id and image maps"
  - "inventory.rs: latest_inventory (numeric version), recursive multiplying expand, merged rows, spares apart, pick_element, listed"
  - "imgurl.rs: CDN to /img/ rewrite, any other host fails the run"
  - "assemble.rs: SetFile assembly from expansion and lookups"
  - "validate_set_numbers: charset, 64 chars, case collisions, checked before anything is written"
affects: [01-05, phase-02-app, phase-03-sorting, phase-04-deploy, phase-06-sync]

plan_head_before: 4d70a3570b8c08e27ac662c51bd4ae7e3142a090
plan_head_after: 57a6a2324d0bbf4b7d6c4a9fdcfd7a6648f9fe08

actuals:
  tokens: 18000
  tasks: 2
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Pure expansion over in-memory Tables; tests build Tables by hand, the CLI tests compare with the Python oracle"
    - "Every map on an output path is a BTreeMap, so row order of the CSVs never changes the output"
    - "Two passes in build(): a listing pass (expand, sum, validate set numbers) before swap::begin, then a streaming write pass that re-expands each set"
    - "Key order of the JSON contract is checked with a small order-preserving Tree deserializer, because serde_json::Value sorts keys"

key-files:
  created:
    - server/pipeline/src/tables.rs
    - server/pipeline/src/inventory.rs
    - server/pipeline/src/imgurl.rs
    - server/pipeline/src/assemble.rs
    - server/pipeline/tests/sets_cli.rs
  modified:
    - server/pipeline/src/lib.rs
    - server/pipeline/src/output.rs
    - server/pipeline/src/error.rs
    - server/pipeline/tests/build_cli.rs
    - server/pipeline/tests/families_cli.rs

key-decisions:
  - "A3 implemented as fold: spare rows inside minifigs and sub-sets go into the set's spares, multiplied by every quantity on the way"
  - "A4 implemented as a hard error: a minifig or sub-set without an inventory is DanglingInventory naming the referencing set and the missing key; an unknown part, colour or category fails naming the set and the id; a non-numeric element id is skipped and counted in one warning"
  - "Zero-quantity rows are dropped during expansion, so no row with quantity 0 reaches a set file"
  - "When a part and colour has several different image URLs, the lexicographically smallest wins (order independent) and one warning counts the conflicting pairs"
  - "A set with only spares is not listed (D-05); listing uses the same expansion as the files, so the two cannot disagree"
  - "Set-number pattern is the permissive ^[A-Za-z0-9][A-Za-z0-9.-]*$, 1-64 characters, case-insensitively unique"

patterns-established:
  - "Dangling and cycle checks happen in the listing pass, before swap::begin; per-row lookups (part, colour, category, image host) run in the write pass, where a failure drops the temp folder and leaves the old output untouched"
  - "A new output folder layer (sets/) means test snapshot helpers must walk sub-folders"

requirements-completed: [PIPE-02, PIPE-03, PIPE-04, PIPE-05, PIPE-07, PIPE-09]

coverage:
  - id: D1
    description: "Each set uses its highest inventory version compared as a number (9788325348397-1 picks version 12 although version 11 has the higher inventory id and '9' > '12' as text); two inventories with the same set and version fail naming both"
    requirement: PIPE-02
    verification:
      - kind: unit
        ref: "server/pipeline/src/inventory.rs#tests::version_is_numeric, version_two_only, duplicate_version_fails"
        status: pass
      - kind: integration
        ref: "server/pipeline/tests/sets_cli.rs#uses_highest_version"
        status: pass
    human_judgment: false
  - id: D2
    description: "Minifigs and sub-sets expand recursively with quantities multiplied at every level (3 x 2 x 2 = 12); 65415-1 with an empty own inventory gets all 54 parts from two sub-sets; the same sub-set reached twice is not a cycle; a real cycle and a dangling reference fail naming the set and key"
    requirement: PIPE-03
    verification:
      - kind: unit
        ref: "server/pipeline/src/inventory.rs#tests::quantities_multiply_at_every_level, a_set_with_an_empty_own_inventory_gets_everything_from_sub_sets, the_same_sub_set_twice_is_not_a_cycle, a_cycle_fails_and_names_the_set, a_minifig_without_inventory_is_a_hard_error_naming_set_and_key, a_sub_set_without_inventory_is_a_hard_error_naming_set_and_key, overflow_is_an_error_not_a_wrap"
        status: pass
      - kind: integration
        ref: "server/pipeline/tests/sets_cli.rs#totals_match_fixture_facts (65415-1 numParts 54), dangling_minifig_fails_naming_set_and_key"
        status: pass
    human_judgment: false
  - id: D3
    description: "Equal (part, colour) rows merge across own rows, minifigs and sub-sets; spares are kept apart even for the same key and spares inside minifigs and sub-sets fold into the set's spares multiplied (A3); parts and spares are sorted by part number (byte order) then colour id"
    requirement: PIPE-04
    verification:
      - kind: unit
        ref: "server/pipeline/src/inventory.rs#tests::merge_sums_duplicate_rows, spare_and_nonspare_same_key_stay_apart, spares_in_a_sub_set_fold_into_the_set_spares_multiplied, spares_in_a_minifig_fold_into_the_set_spares, rows_come_out_sorted_whatever_the_input_order"
        status: pass
      - kind: integration
        ref: "server/pipeline/tests/sets_cli.rs#writes_index_and_set_files (sort order), totals_match_fixture_facts (parts, spares, distinct counts)"
        status: pass
    human_judgment: false
  - id: D4
    description: "elementId is the highest numeric id as a string ('12' over '9', '007' over '7'), null when absent, order independent; a non-numeric id is skipped and counted in one warning (A4)"
    requirement: PIPE-05
    verification:
      - kind: unit
        ref: "server/pipeline/src/inventory.rs#tests::element_highest_numeric_wins, element_none_when_absent, element_order_independent, non_numeric_ids_are_counted_not_chosen; tables.rs#tests::element_ids_pick_the_highest_number_and_warn_about_text, element_result_does_not_depend_on_row_order"
        status: pass
    human_judgment: false
  - id: D5
    description: "Every image URL becomes /img/..., an empty URL becomes null (never /img/), any other host fails naming it, and no output file contains cdn.rebrickable.com"
    requirement: PIPE-07
    verification:
      - kind: unit
        ref: "server/pipeline/src/imgurl.rs#tests (8 tests)"
        status: pass
      - kind: integration
        ref: "server/pipeline/tests/sets_cli.rs#writes_index_and_set_files (no cdn host, no trailing newline), null_image_for_part_without_url, foreign_image_host_fails_the_run"
        status: pass
    human_judgment: false
  - id: D6
    description: "sets/index.json has one entry per listed set with exactly setNum, name, year, numParts, imgUrl, sorted by year descending then setNum; numParts is the expanded non-spare total; sets with no inventory, an empty inventory or only spares are not listed; no fig-* file exists; the set file and part key order match the contract"
    requirement: PIPE-07
    verification:
      - kind: integration
        ref: "server/pipeline/tests/sets_cli.rs#writes_index_and_set_files, totals_match_fixture_facts, no_fig_files, empty_set_not_listed"
        status: pass
      - kind: unit
        ref: "server/pipeline/src/inventory.rs#tests::only_sets_with_non_spare_parts_are_listed, a_set_whose_only_inventory_is_version_two_is_listed"
        status: pass
    human_judgment: false
  - id: D7
    description: "Set numbers that are not safe file names (../x, a/b, .hidden, empty, over 64, non-ASCII) and numbers differing only in case fail the run before anything is written, naming the set"
    requirement: PIPE-07
    verification:
      - kind: unit
        ref: "server/pipeline/src/lib.rs#tests::real_and_odd_set_numbers_are_valid, unsafe_set_numbers_are_rejected, numbers_that_differ_only_in_case_collide_and_both_are_named"
        status: pass
      - kind: integration
        ref: "server/pipeline/tests/sets_cli.rs#unsafe_set_number_fails_before_writing"
        status: pass
    human_judgment: false
  - id: D8
    description: "For every one of the 12 fixture sets the built output agrees with the independent Python oracle: listed or not, parts sum, spares sum, distinct row counts and index numParts"
    requirement: PIPE-09
    verification:
      - kind: integration
        ref: "server/pipeline/tests/sets_cli.rs#totals_match_fixture_facts"
        status: pass
      - kind: other
        ref: "Task 2 verify 2: python3 -I oracle check printing `expansion ok 11`"
        status: pass
    human_judgment: false
  - id: D9
    description: "The set-file shape (names, key order, null handling, inline part name) is the contract Phase 2 stores and Phase 3 sorts; whether it is the right shape for those phases is a design judgement"
    requirement: PIPE-07
    verification: []
    human_judgment: true
    rationale: "Tests freeze the shape the plan specified; whether that shape suits the app's local database and sorting screens only shows once Phase 2 consumes it. Reversibility rating in the plan is costly."

duration: 5min
completed: 2026-11-28
status: complete
---

# Phase 1 Plan 04: Set Files and Index Summary

**`pipeline build` now writes `sets/index.json` and one `sets/{setNum}.json` per listed set, built from each set's numerically highest inventory with minifigs and sub-sets expanded recursively (quantities multiplied, duplicates merged, spares kept apart and folded as decided in A3), `/img/` image paths, and totals that match the independent Python oracle for all 12 fixture sets**

## Performance

- **Duration:** about 5 min (start 2026-11-28T11:04:51Z, end 2026-11-28T11:09:37Z)
- **Tasks:** 2 (1 tracer, 1 TDD)
- **Files modified:** 10 (5 created, 5 modified)

## Accomplishments

- **Tracer.** The fixture build produced the full contract on the first end-to-end run: index sorted `(-year, setNum)`, entry keys `setNum,name,year,numParts,imgUrl`, part keys in the contract order, no `cdn.rebrickable.com` and no newline in any output file. The tracer verify passed, so expansion went ahead (`Tracer verified end-to-end`).
- **Recursion and A3/A4.** `expand_inv` multiplies by the quantity at each level, tracks the inventories being expanded to detect cycles (the same sub-set reached by two routes is fine), and fails a dangling minifig or sub-set naming the referencing set and the missing key. Spare rows reached through a minifig or sub-set fold into the set's spares, multiplied.
- **Oracle agreement.** The Rust output equals `fixture_facts.json` for every set: 4535-1 gives 770 non-spare, 10 spare, 167 distinct parts, 6 distinct spares; 9788325348397-1 gives 8 and 1 (version 12); 65415-1 gives 54 and 3 although its own inventory is empty; 022-2 is not listed. The fixture build lists 11 sets: 4535-1, 9788325348397-1, 65415-1, 1403-1, and the seven sub-sets 4186868-1, 4186870-1, 4186872-1, 4186874-1, 4186875-1, 8608-1, 8611-1.
- **Listing and safety.** Only sets with at least one non-spare part are listed, no `fig-*` file is written, and set numbers are validated (charset, 64 characters, case collisions) before `swap::begin`.
- **Fixture build warnings:** none (stderr empty). The fixture has no non-numeric element ids and no part with two different image URLs.
- Gates at the end: `cargo fmt --check`, `clippy --workspace --all-targets -D warnings`, and `cargo test --workspace` pass (103 library tests, of which 27 in `inventory::tests`, 11 fetch, 6 build, 3 families CLI, 9 sets CLI).

## Informational: one run on the real dumps (not part of this plan's checks)

Plan 01-05 owns the real-data run, but one debug-build run on `dumps/` (DATA_VERSION 2026-11-28) shows the code holds on real data: no error, no warning, 21,387 sets listed, 21,391 files, 450,002,827 bytes in total, `sets/index.json` 2,367,295 bytes, largest set file BIGBOX-1 at 489,039 bytes (1,760 parts), 27 s wall time and 222 MB peak memory in a debug build, no `cdn.rebrickable.com` anywhere. The total output size (about 450 MB) is worth a look in 01-05 and in Phase 4 (hosting and per-file size).

## Task Commits

1. **Task 1: End-to-end set files and index (tracer)** - `42e6747` (feat)
2. **Task 2: Recursive expansion, A3/A4, listing, set-number safety (TDD)**
   - RED - `e1daf5f` (test)
   - GREEN - `57a6a23` (feat)
   - REFACTOR: none needed

**Plan metadata:** the `docs(01-04)` commits that add this file, STATE.md, ROADMAP.md and REQUIREMENTS.md.

`commits: 4` in the frontmatter is the measured `git rev-list --count` from the recorded base. It includes `5db03e4` (`docs(state): set milestone to null`), a STATE.md edit made by the user between the base and the first task commit; the plan's own code commits are the three above.

## TDD Gate Compliance

Task 2 followed RED then GREEN (both commits present, in order). `workflow.tdd_mode` is not enabled and `gsd_run check tdd-red-evidence` has no adapter for `cargo test` output, so no classifier record exists; the semantic assessment is the durable record, as in plan 01-03.

- **RED (`e1daf5f`):** 15 new tests (13 in `inventory::tests`, 2 in `lib::tests`) against stubs (`expand` one level deep, `listed` returning every set, `validate_set_numbers` accepting everything). The run was `88 passed; 15 failed`. Every failure was on an assertion about the planned behaviour: unwrap of an `Ok` where an error was expected (cycle, dangling reference, case collision, unsafe number), a missing map key or a wrong sum (`left: 1` instead of 3, `no entry found for key` for the nested 12), and the unfiltered listing. The code compiled, every test ran and no fixture or setup fault was involved. The 88 passing tests include the Task 1 tests and new ones that the one-level stub satisfies by accident (`empty_minifig_and_sub_set_inventories_add_nothing`, `summing_past_u32_max_is_an_error`, `a_set_whose_only_inventory_is_version_two_is_listed`, `distinct_numbers_do_not_collide`, the valid-number test), which are characterization tests.
- **GREEN (`57a6a23`):** all 103 library tests pass, plus the 9 `sets_cli` tests, which compare against the oracle. **REFACTOR:** none.

## Decisions Made

- **A3 as fold, A4 as hard error.** As the user answered at the 01-02 checkpoint. The `--subset-spares fold` facts from plan 01-03 stayed untouched, so no slicer re-run was needed.
- **Where each A4 error is raised.** A dangling minifig or sub-set and a cycle are raised in the listing pass, before `swap::begin`. An unknown part, colour or category, and a foreign image host, are raised while writing a set, after `swap::begin` but before `swap::commit`: the temp folder is dropped and the live output stays as it was (`foreign_image_host_fails_the_run` asserts nothing is created). This is a narrower reading of "validate everything before writing" than the plan's wording for set files, with the same safety effect.
- **`DanglingInventory.set` names the parent inventory's set**, not the root set being expanded, because the parent is the set whose data is wrong (a sub-set holding a minifig without inventory is reported against that sub-set).
- **Zero-quantity rows** are dropped during expansion so a set file never carries a row with quantity 0.
- **Conflicting image URLs:** the plan says both "first non-empty" and "keep the lexicographically smallest"; the smallest is kept because it does not depend on row order.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Test snapshot helpers assumed a flat output folder**
- **Found during:** Task 1 (first full test run)
- **Issue:** `build_cli.rs::snapshot` asserted every entry in the output folder is a file, and `families_cli.rs::unmapped_colour_fails_run_and_keeps_output` read each entry as a file. The new `sets/` sub-folder made both fail with `Is a directory`.
- **Fix:** both helpers walk sub-folders and compare `(relative path, bytes)`.
- **Files modified:** `server/pipeline/tests/build_cli.rs`, `server/pipeline/tests/families_cli.rs`
- **Verification:** `cargo test --workspace` passes; both tests still prove the old output is byte-identical after a failed run.
- **Committed in:** `42e6747`

**2. [Rule 2 - Missing critical] Stricter image rewrite**
- **Found during:** Task 1
- **Issue:** the plan's rule would turn `https://cdn.rebrickable.com/media/` (nothing after the slash) into `/img/`, which the plan itself forbids, and would pass a `..` segment through into a same-origin path.
- **Fix:** an empty remainder or a `..` segment is `UnexpectedImageHost`. Plain `http://` and `.../media` without a slash are rejected too.
- **Files modified:** `server/pipeline/src/imgurl.rs` (4 extra tests)
- **Committed in:** `42e6747`

**3. [Rule 2 - Missing critical] Duplicate set in sets.csv**
- **Found during:** Task 1
- **Issue:** two `sets.csv` rows with the same set number would both be expanded and the second would silently overwrite the first file.
- **Fix:** `load_tables` fails with `DuplicateKey` naming `sets.csv` and the set. Duplicate inventory ids and duplicate part numbers fail the same way.
- **Files modified:** `server/pipeline/src/tables.rs`
- **Committed in:** `42e6747`

### Plan wording interpreted

- `duplicate_version_fails` is in `inventory::tests` as the plan lists it (it runs `load_tables` on a temp folder), and `tables::tests` has a second, narrower version.
- The plan's key-order checks need order-preserving parsing; `serde_json::Value` sorts keys and enabling `preserve_order` would add a dependency, so `sets_cli.rs` carries a small order-preserving `Tree` deserializer instead.
- The 16-test acceptance threshold for `inventory::tests` is met with 27.

---

**Total deviations:** 3 auto-fixed (1 blocking, 2 missing-critical)
**Impact on plan:** None on scope. Each change tightens behaviour the plan already required.

## Issues Encountered

None. `cargo` needs `. "$HOME/.cargo/env"` in each shell, as noted in the 01-01 summary.

## Known Stubs

`sizeKey` is always `null` in every part and spare row. This is intentional: plan 01-05 adds the size parser (D-10), and the plan's contract requires the key to be present and null until then.

## Threat Flags

None. T-01-07 (set number as file name), T-01-08 (only the CDN host is rewritten, no output file names it) and T-01-11 (cycle guard, checked arithmetic, streaming writes) are mitigated and tested as the plan's threat model required.

## Note for Phase 6

The sync service's set-number validator must accept this same permissive pattern, `^[A-Za-z0-9][A-Za-z0-9.-]*$` with 1-64 characters, not `\d+-\d+`. Real set numbers include `113-2-DBASE-1`, `1224.1-1` and `BIONICLEMcD-1.2`, and the pipeline treats two numbers differing only in case as a failure, so the service can treat them as case-insensitively unique.

## Next Phase Readiness

- Ready for 01-05: the build is complete except `sizeKey` (null) and the golden-file and shuffled-rows tests. Every map on an output path is a `BTreeMap`, which is what a shuffled-rows test relies on. The real-data run above is the starting point for the performance and output-size review.
- Phase 2 can read `sets/index.json` and `sets/{setNum}.json` from the fixture build in `out/`.

## Self-Check: PASSED

- FOUND: server/pipeline/src/tables.rs, inventory.rs, imgurl.rs, assemble.rs, server/pipeline/tests/sets_cli.rs
- FOUND commits: 42e6747, e1daf5f, 57a6a23 (ancestors of HEAD); `git rev-list --count` from the recorded base gives 4 (one is the user's `5db03e4`)
- Re-ran at the end: `cargo fmt --check`, `clippy --workspace --all-targets -D warnings`, `cargo test --workspace`, both Task 1 verify commands and both Task 2 verify commands (`sets ok 10` after Task 1, `expansion ok 11` after Task 2), and the `CDN_PREFIX` acceptance grep (prints 1)

---
*Phase: 01-pipeline-mvp*
*Completed: 2026-11-28*
