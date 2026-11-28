# Phase 1: Pipeline MVP - Pattern Map

**Mapped:** 2026-11-28
**Files analyzed:** 21 new files (no modified source files)
**Analogs found:** 0 / 21 (greenfield)

## Greenfield Statement

`git ls-files` shows only planning docs, `PROJECT.md`, `.claude/CLAUDE.md`, `.gitignore` and `docs/design/*`. There is no Rust, TypeScript or config code to copy from. No analogs are invented. The planner should follow the conventions in `01-RESEARCH.md` (section and line references below) and the output contract in `PROJECT.md` lines 117-150.

The only existing file to modify is `/home/reset/Coding/rummage/.gitignore`. It already ignores `target/` and `/out/`. Add `/dumps/` (RESEARCH "Recommended Project Structure", D-13).

## File Classification

| New File (under `/server`) | Role | Data Flow | Analog | Convention Source |
|---|---|---|---|---|
| `Cargo.toml` (workspace, resolver 3) | config | n/a | none | RESEARCH "Recommended Project Structure" |
| `rust-toolchain.toml` | config | n/a | none | same; clippy + rustfmt components |
| `pipeline/Cargo.toml` (package `rummage-pipeline`, bin `pipeline`, edition 2024, rust-version 1.85) | config | n/a | none | RESEARCH "Installation" block |
| `pipeline/src/main.rs` | entrypoint | request-response (args to exit code) | none | RESEARCH structure: thin, prints error, exit code |
| `pipeline/src/lib.rs` (`build(&BuildOptions)`) | service | batch | none | Pattern 6 (injected `data_version`, `generated_at`) |
| `pipeline/src/cli.rs` | utility | request-response | none | hand-rolled args (Alternatives table) |
| `pipeline/src/error.rs` | utility | n/a | none | thiserror `PipelineError`; Pattern 1 Display format |
| `pipeline/src/csvio.rs` | utility | file-I/O | none | Pattern 1 `Table` (lines 273-301) |
| `pipeline/src/tables.rs` | model | file-I/O | none | typed load of the 9 CSVs |
| `pipeline/src/inventory.rs` | service | transform | none | Patterns 2 and 3 |
| `pipeline/src/families.rs` | service | transform | none | "Family mapping file shape" validation (a)-(f) |
| `pipeline/src/categories.rs` | service | transform | none | D-11; missing category is not an error |
| `pipeline/src/sizekey.rs` | utility | transform | none | Pattern 5 tokenizer, unit-test list |
| `pipeline/src/imgurl.rs` | utility | transform | none | "Image URL rewrite" example |
| `pipeline/src/output.rs` | service | file-I/O | none | "Output shapes" serde structs |
| `pipeline/src/swap.rs` | utility | file-I/O | none | Pattern 4 `swap_in` |
| `pipeline/src/fetch.rs` | service | streaming | none | Pitfalls 11, 12 |
| `pipeline/data/color_families.toml` | config | n/a | none | D-01 to D-04, `[[family]]` shape |
| `pipeline/data/category_order.toml` | config | n/a | none | D-11 |
| `pipeline/tests/golden.rs` | test | batch | none | Pattern 6 harness |
| `pipeline/tests/fixtures/{csv,expected,README.md}` | test fixture | file-I/O | none | D-14; real `colors.csv` committed in full |

## Pattern Assignments

All files have no codebase analog. Use the RESEARCH excerpts as the pattern source:

- **Name-based CSV reading** (`csvio.rs`, `tables.rs`): RESEARCH Pattern 1, lines 273-301. Resolve required columns by header name. Error with file and column. Never split lines by hand. Required column list per file is at line 301.
- **Inventory expansion** (`inventory.rs`): Pattern 2, lines 303-327. Recursive with a multiplier and a path-based cycle guard. Use two `BTreeMap<(String, i32), u32>` maps, `parts` and `spares`. Version pick is Pattern 3, lines 329-330, parsed as `u32`.
- **Atomic swap** (`swap.rs`): Pattern 4, lines 332-350. Temp dir is a sibling of the target. Rename aside, rename in, roll back on failure.
- **Size key** (`sizekey.rs`): Pattern 5, lines 352-353. Tokenizer with no regex dependency. Unit-test the 10 named cases.
- **Golden test** (`tests/golden.rs`): Pattern 6, lines 355-370. Byte comparison. `UPDATE_GOLDEN=1` regenerates. Inject the clock values.
- **Family validation** (`families.rs`): lines 464-474. Validate before any output. Report all unmapped colours in one error. `is_trans` maps to Transparent automatically.
- **Image rewrite** (`imgurl.rs`): lines 449-462. Empty URL becomes `None`. Foreign host is an error.
- **Output structs** (`output.rs`): lines 476-489. camelCase JSON via serde. Minified `to_writer`. `index.json` sorted by year desc, then `setNum` asc.

## Shared Patterns (conventions to apply across all plans, from RESEARCH and CLAUDE.md)

- **Errors:** one `PipelineError` (thiserror). Every message names the file, column or colour, and the problem. Example format: `inventory_parts.csv: missing column \`is_spare\` (found: ...)`.
- **Determinism:** sorted maps, no `HashMap` iteration in output paths. No clock reads inside `build`.
- **Fail early:** all validation (columns, family coverage, set-number charset `^[A-Za-z0-9][A-Za-z0-9.-]*$`) completes before any file is written.
- **Lint gate:** `cargo clippy --workspace --all-targets -- -D warnings` and `cargo fmt --all -- --check` must be clean (CLAUDE.md Code quality).
- **Naming:** no "LEGO" in crate, binary or package names (Trademark constraint).
- **Dependencies:** only the 7 runtime crates plus dev-dependency `tempfile` listed in RESEARCH. Ask before adding more.
- **Testing:** pure functions with in-memory unit tests for each rule. Golden tests only for the end-to-end contract. The fixture `colors.csv` is the full real file so the real `color_families.toml` is exercised.

## No Analog Found

Every file above. Reason: greenfield repo with no source code. The planner should rely on `01-RESEARCH.md` excerpts and `PROJECT.md` lines 117-150 for the JSON contract.

## Metadata

**Analog search scope:** whole repo via `git ls-files` (tracked-source check)
**Files scanned:** 16 tracked files, none are source code
**Pattern extraction date:** 2026-11-28
