---
phase: 01-pipeline-mvp
plan: 02
subsystem: infra
tags: [rust, toml, colour-families, rebrickable, data-contract]

requires:
  - phase: 01-01
    provides: "csvio::Table/Row, output::write_json, swap::begin/commit, PipelineError, build() skeleton"
provides:
  - "families.rs: load_colors, FamilyMap (14 families, TOML mapping, coverage validation), DEFAULT_COLOR_FAMILIES"
  - "color_families.toml: all 275 real colours mapped, user-confirmed on 2026-11-28"
  - "families.json: 14 entries {id, name, swatchHex, sortOrder} written by `pipeline build`"
  - "The 14 familyId strings, confirmed and locked by tests (one-way contract for Phases 2-3)"
  - "Confirmed data rules A2, A3, A4 recorded for plan 01-04"
affects: [01-04, 01-05, phase-02-app, phase-03-sorting]

plan_head_before: 10d5ca1bea3b5315d0d26144e47c0f598174e891
plan_head_after: a7d06da523b64d8cebda0063cae2076786479f5f

actuals:
  tokens: 21000
  tasks: 3
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Hand-maintained data files are embedded with include_str! and overridable through --data-dir (shared data_file helper in lib.rs)"
    - "All validation (colour coverage, duplicates, precedence) runs before swap::begin, so a bad mapping never touches the live output"
    - "A one-way contract (family ids) is locked by a test that spells out the exact list"

key-files:
  created:
    - server/pipeline/src/families.rs
    - server/pipeline/data/color_families.toml
    - server/pipeline/data/color_families.review.md
    - server/pipeline/tests/fixtures/csv/colors.csv
    - server/pipeline/tests/families_cli.rs
  modified:
    - server/pipeline/src/lib.rs
    - server/pipeline/src/output.rs
    - server/pipeline/src/error.rs
    - server/pipeline/src/csvio.rs
    - server/pipeline/README.md
    - server/pipeline/tests/fixtures/README.md

key-decisions:
  - "Family ids are the proposed short ids: reds, oranges, yellows-tans, greens, blues, purples-pinks, browns, whites, light-grays, dark-grays, blacks, transparent, metallic-special, no-color"
  - "All 101 borderline colour placements approved with no moves (D-01 satisfied)"
  - "A2: is_trans = True colours map to Transparent automatically, so a new transparent colour never fails the nightly run"
  - "A3: spare rows inside minifig and sub-set inventories fold into the set's spares, multiplied by the quantity"
  - "A4: a dangling reference is a hard error naming the set and the missing key; a non-numeric element id is skipped and counted in a warning"

patterns-established:
  - "Transparent family is found by its name, not its id, so an id change cannot break the is_trans rule"
  - "Review file (color_families.review.md) is the audit trail for the D-01 confirmation and is kept in the repo"

requirements-completed: [PIPE-06, PIPE-07, PIPE-09]

coverage:
  - id: D1
    description: "Every colour of the full real colors.csv (275) maps to exactly one of the 14 families; is_trans colours land in Transparent"
    requirement: PIPE-06
    verification:
      - kind: unit
        ref: "server/pipeline/src/families.rs#tests::real_mapping_covers_every_fixture_colour, every_transparent_fixture_colour_is_transparent"
        status: pass
    human_judgment: false
  - id: D2
    description: "Rule placements D-02, D-03, D-04 hold (tans by lightness, sand by hue, transparent then finish then hue)"
    requirement: PIPE-06
    verification:
      - kind: unit
        ref: "server/pipeline/src/families.rs#tests::locked_rule_placements"
        status: pass
    human_judgment: false
  - id: D3
    description: "The user confirmed the borderline list (D-01) and every one of the 101 borderline colours is asserted at its confirmed family"
    requirement: PIPE-06
    verification:
      - kind: unit
        ref: "server/pipeline/src/families.rs#tests::confirmed_borderline_placements"
        status: pass
      - kind: other
        ref: "Task 2 checkpoint reply recorded verbatim below; review file status line 'confirmed by the user on 2026-11-28'"
        status: pass
    human_judgment: true
    rationale: "Whether each colour sits in the family a colour sorter expects is a human judgement; the tests only freeze what the user approved."
  - id: D4
    description: "An unmapped colour fails the run before any output, naming every unmapped colour as `<id> \"<name>\"`; old output stays byte-identical and no temp folder is left"
    requirement: PIPE-06
    verification:
      - kind: unit
        ref: "families::tests::unmapped_colours_are_all_listed"
        status: pass
      - kind: integration
        ref: "server/pipeline/tests/families_cli.rs#unmapped_colour_fails_run_and_keeps_output"
        status: pass
    human_judgment: false
  - id: D5
    description: "Duplicate colour ids across families, a transparent colour in a non-Transparent family, a duplicate sort_order, a wrong family count, unknown family names and bad swatch hex all fail the run with a named error; a TOML colour missing from the CSV only warns"
    requirement: PIPE-06
    verification:
      - kind: unit
        ref: "families::tests (colour_in_two_families_fails, trans_colour_in_other_family_fails, duplicate_sort_order_fails, wrong_family_count_fails, unknown_family_name_fails, bad_swatch_hex_fails, toml_colour_missing_from_csv_warns, ...)"
        status: pass
    human_judgment: false
  - id: D6
    description: "families.json has exactly 14 entries with keys id, name, swatchHex, sortOrder, sortOrder 1-14, slug ids, 6-digit upper-case hex"
    requirement: PIPE-07
    verification:
      - kind: integration
        ref: "server/pipeline/tests/families_cli.rs#families_json_has_14_families"
        status: pass
    human_judgment: false
  - id: D7
    description: "The 14 familyId strings are the confirmed contract and cannot change without a failing test"
    requirement: PIPE-07
    verification:
      - kind: integration
        ref: "server/pipeline/tests/families_cli.rs#families_ids_are_the_confirmed_contract"
        status: pass
    human_judgment: false
  - id: D8
    description: "Full real colors.csv is committed so cargo test exercises the real mapping"
    requirement: PIPE-09
    verification:
      - kind: unit
        ref: "families::tests::real_mapping_covers_every_fixture_colour (reads tests/fixtures/csv/colors.csv, 275 colours)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-11-28
status: complete
---

# Phase 1 Plan 02: Colour Families Summary

**All 275 Rebrickable colours are mapped to 14 colour families by a hand-maintained `color_families.toml` that the user confirmed, `pipeline build` fails before writing anything when a colour is unmapped, and the 14 family ids are locked by a test**

## Performance

- **Duration:** about 25 min across the tracer task, the checkpoint and the continuation (start time not captured in the continuation, so this is an estimate)
- **Completed:** 2026-11-28
- **Tasks:** 3 (1 tracer, 1 decision checkpoint, 1 auto)
- **Files modified:** 11 (5 created, 6 modified)

## Accomplishments

- **Mapping and validation.** `families.rs` loads `colors.csv` (rgb upper-cased, booleans and duplicate ids checked), parses the TOML into 14 families and validates it against the data. Every non-transparent colour must be listed exactly once. Transparent colours map automatically. The unmapped list is complete and sorted by id.
- **families.json.** `build()` loads and validates colours and families before `swap::begin`, then writes `families.json` (14 entries in sortOrder) next to `categories.json` and `meta.json`.
- **D-01 confirmation.** The user answered the Task 2 checkpoint. Task 3 applied it: the review file status line is `Status: confirmed by the user on 2026-11-28`, a `## Decisions` list was added, and two tests freeze the result.
- Counts per family: Reds 11, Oranges 14, Yellows and tans 23, Greens 24, Blues 41, Purples and pinks 22, Browns 18, Whites 4, Light grays 6, Dark grays 6, Blacks 2, Transparent 46 (automatic), Metallic and special 56, No color 2.
- Gates at the end of Task 3: `cargo fmt --check`, `clippy --workspace --all-targets -D warnings` and `cargo test --workspace` pass (57 library tests including 21 in `families::tests`, 11 fetch tests, 6 build tests, 3 families CLI tests).

## Checkpoint decisions

The user's reply to the Task 2 checkpoint (`checkpoint:decision`), verbatim:

> proposed-ids, borderline: approve, A2 approve, A3 approve, A4 approve

How each item was applied:

- Family ids: `proposed-ids`. Nothing changed in the TOML. `families_ids_are_the_confirmed_contract` spells out the 14 ids in sortOrder.
- Borderline: `approve`. No colour moved. `confirmed_borderline_placements` asserts all 101 colours listed in the review file.
- A2: approve. `validate` keeps the automatic Transparent mapping for `is_trans = True`.

Rules for plan 01-04 (it reads these two lines):

A3: approve. Spare rows found inside minifig and sub-set inventories fold into the set's spares, multiplied by the quantity (do not drop them). The golden fixture facts from plan 01-03 were already produced with `--subset-spares fold`, so they stay valid.

A4: approve. A dangling reference (a minifig or sub-set with no inventory, or a part, colour or category id missing from its CSV) is a hard error naming the set and the missing key. A non-numeric element id is skipped and counted in a warning.

## Task Commits

1. **Task 1: End-to-end colour families (tracer)** - `c00554e` (feat). The tracer verify passed end to end, so the checkpoint and Task 3 went ahead.
2. **Task 2: User confirms the data contract** - no commit (checkpoint:decision, answered above).
3. **Task 3: Apply the confirmed contract and lock it with tests** - `a7d06da` (feat)

**Plan metadata:** the `docs(01-02)` commit that adds this file, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Shared `data_file` helper in lib.rs and `Row::hex6` in csvio.rs**
- **Found during:** Task 1
- **Issue:** `build()` read `category_order.toml` from `--data-dir` inline. Adding a second hand-maintained file (`color_families.toml`) would have duplicated that block. The plan also needs a six-hex-digit check that `csvio` did not offer.
- **Fix:** extracted `data_file(opts, name, built_in)` in `lib.rs` and added `Row::hex6` to `csvio.rs`. Behaviour of the categories path is unchanged and its tests pass.
- **Files modified:** `server/pipeline/src/lib.rs`, `server/pipeline/src/csvio.rs`
- **Committed in:** `c00554e`

### Plan wording interpreted

- Task 3 for `proposed-ids` and for approve answers to the borderline list and A2 asks for no code change to the TOML or `validate`. Only the two new tests, the review file and this summary were changed, as planned. Since `confirmed_borderline_placements` has to cover "every borderline colour as finally confirmed", its table was generated from the review file's 101 rows, and the test asserts the count is 101 so a future edit to one side without the other fails.
- The review file also had its wording updated from "awaiting" and "reply with" to the confirmed state, beyond the status line the plan names.

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** None on scope. The refactor only avoids duplicated code.

## Issues Encountered

None. `cargo` needs `. "$HOME/.cargo/env"` in each shell, as noted in the 01-01 summary.

## Known Stubs

None.

## Threat Flags

None. No new network endpoint, auth path or trust boundary beyond the plan's threat model (T-01-03 mitigated: unmapped colours fail before output).

## Next Phase Readiness

- Plan 01-04 can call `FamilyMap::family_id(&Color)` for every part row and must implement A3 (fold) and A4 (hard error, warning for non-numeric element ids) as recorded above.
- The family ids are now fixed. Changing one needs a data-version bump and a migration of stored rows once Phase 2 stores them.

## Self-Check: PASSED

- FOUND: server/pipeline/src/families.rs, server/pipeline/data/color_families.toml, server/pipeline/data/color_families.review.md, server/pipeline/tests/fixtures/csv/colors.csv, server/pipeline/tests/families_cli.rs
- FOUND commits: c00554e, a7d06da
