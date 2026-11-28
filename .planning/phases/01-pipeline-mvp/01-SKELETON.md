# Walking Skeleton — Rummage (data pipeline)

**Phase:** 1
**Generated:** 2026-11-28

> The template is written for a web app. Phase 1 is a Rust command-line tool, so its terms are adapted honestly below. Here "route" means a CLI subcommand, "database read/write" means reading a CSV and atomically writing a JSON tree, "UI" means the command-line interface, and "deployment" means CI plus a documented local run. The app, its storage and the server deployment start in Phases 2 and 4.

## Capability Proven End-to-End

Running `pipeline build --input server/pipeline/tests/fixtures/csv --output out/v1 --data-version 2026-11-28` reads a real Rebrickable CSV by column name and atomically writes real, minified JSON (`categories.json`, `meta.json`) that later phases can load. `cargo test`, `cargo clippy -D warnings` and `cargo fmt --check` pass locally and in CI. (Plan 01-01, Task 1; hardened by Tasks 2-3.)

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Language / toolchain | Rust stable via rustup (minimal profile + clippy + rustfmt), edition 2024, `rust-version = "1.85"` | Spec puts the pipeline in Rust; 1.85 is the MSRV of `toml` 1.x and `ureq` 3.x; no toolchain existed on the machine |
| Workspace | `/server` Cargo workspace (`resolver = "3"`), member `pipeline`; Phase 6 adds `sync` | Spec repository layout |
| Crate shape | package `rummage-pipeline`: library (`rummage_pipeline`, all logic, offline) + binary `pipeline` (thin `main.rs`) | Pure library functions get unit tests with in-memory data; no trademark in any name |
| CLI | hand-rolled `cli.rs`: `build` and `fetch` subcommands; exit codes 0 / 1 (pipeline error) / 2 (usage) | Two subcommands do not justify `clap` (RESEARCH Alternatives) |
| CSV input | `csv` crate behind `csvio::Table`, which resolves required columns by exact header name; extra columns ignored | Real headers differ from the spec's guesses; errors name the file and column (PIPE-01) |
| JSON output | `serde` + `serde_json::to_writer`, minified, camelCase, struct field order is the key order | Gzip-friendly and deterministic |
| Determinism | `BTreeMap`/`BTreeSet` everywhere on output paths; the clock is injected (`generated_at`) | Byte-exact golden tests; shuffled input gives identical output |
| Hand-maintained data | `server/pipeline/data/category_order.toml`, `color_families.toml`, embedded with `include_str!`, `--data-dir` override | Self-contained binary for the nightly job; overridable for tests |
| Errors | one `thiserror` `PipelineError` (library) + `FetchError` (binary); every message names the file, column or colour, and the problem | CONTEXT discretion item; testable variants |
| Atomic output | sibling temp dir `.v1.tmp-<pid>` → rename target aside to `.v1.old` → rename temp in → remove `.old`; rollback on failure; recovery of `.old` on the next run | `rename(2)` onto a non-empty directory fails (verified); a failed run leaves the old output untouched (PIPE-08) |
| Network | only `pipeline fetch` (binary-only module `fetch.rs`, `ureq` 3 + `flate2`); streamed bodies; the dumps folder is swapped in as a whole; at most one download per 24 h | Rebrickable terms; the library and every test stay offline |
| Data locations | raw dumps in the main checkout's `/dumps/` (gitignored, shared by worktrees through `git rev-parse --git-common-dir`); output in `/out/v1/` (gitignored); fixtures committed under `server/pipeline/tests/fixtures/` | D-13: only the small fixture slice is committed |
| Tests | `cargo test`: unit tests per module, integration tests in `server/pipeline/tests/*.rs` that run the binary, golden byte-compare in `tests/golden.rs` (`UPDATE_GOLDEN=1` regenerates); an independent Python oracle (`fixture_facts.json`) | PIPE-09; "provably correct" |
| CI | `.github/workflows/ci.yml`, job `server`: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace --locked` | CLAUDE.md: CI runs lint and tests; Phase 4 (DEPL-05) adds the app and web-export jobs |
| Dependencies | runtime `csv`, `serde`, `serde_json`, `toml`, `thiserror`, `ureq`, `flate2`; dev `tempfile`; no others without asking | CLAUDE.md "keep them few"; all cleared by the RESEARCH package legitimacy audit |

## Stack Touched in Phase 1

- [x] Project scaffold: toolchain, Cargo workspace, crate, `cargo build`, fmt, clippy, test runner (plan 01-01)
- [x] "Routing": a real CLI subcommand, `pipeline build` (01-01); `pipeline fetch` (01-03)
- [x] "Database": a real read (`part_categories.csv` through `csvio::Table`) and a real atomic write (`categories.json`, `meta.json` through `swap`) (01-01)
- [x] "UI": the command-line interface with named errors and exit codes (01-01)
- [x] "Deployment": CI on every push plus the documented local run in `server/pipeline/README.md` (01-01)

## Artifacts This Phase Produces (all plans)

| Plan | Symbols, commands and files |
|---|---|
| 01-01 | `pipeline build --input --output [--data-dir] [--data-version]`; `build`, `BuildOptions`, `BuildReport`, `resolve_data_version`; `PipelineError`; `csvio::{Table, Row}`; `categories::{load_categories, CategoryOrder, Category, assign_sort_order, DEFAULT_CATEGORY_ORDER}`; `output::{write_json, CategoryOut, MetaOut}`; `swap::{TempOutput, begin, commit}`; `clock::{civil_from_days, rfc3339_utc, utc_date, now_unix}`; `meta.json`, `categories.json`; `data/category_order.toml`; `DATA_VERSION` input file; `tests/build_cli.rs`; `.github/workflows/ci.yml`; `/dumps/` ignore |
| 01-02 | `families::{Color, load_colors, Family, FamilyMap, DEFAULT_COLOR_FAMILIES}`; `UnmappedColours`, `ColourInTwoFamilies`, `TransInWrongFamily`; `output::FamilyOut`; `families.json`; `data/color_families.toml`; `data/color_families.review.md`; fixture `colors.csv`; `tests/families_cli.rs`; the confirmed 14 `familyId` values |
| 01-03 | `pipeline fetch --dir [--force]`; `cli::FetchOptions`; `fetch::{CDN_BASE, FILES, FetchError, FetchReport, run, should_skip, http_date_to_ymd, newest_version, gunzip_to_file}`; `<dumps>/DATA_VERSION`; `slice_fixtures.py`; sliced fixture CSVs; `fixture_facts.json`; `tests/fixtures/README.md` |
| 01-04 | `tables::{Tables, SetRow, InvPart, InvRef, PartRow, load_tables}`; `inventory::{latest_inventory, expand, Expanded, pick_element}`; `imgurl::{rewrite_img, CDN_PREFIX}`; `assemble::{Lookup, assemble_set}`; `output::{SetFile, SetPart, IndexEntry}`; the set and inventory error variants; `BuildReport.{listed_sets, index_bytes, largest_set}`; `sets/index.json`, `sets/{setNum}.json`; `tests/sets_cli.rs` |
| 01-05 | `sizekey::size_key`; JSON `sizeKey`; `tests/golden.rs` (`compare_trees`, `UPDATE_GOLDEN`); `tests/fixtures/expected/`; README output contract; D-15 report |

## Out of Scope (Deferred to Later Slices)

- Serving `/out/v1` as `/data/v1/`, the `/img/` proxy or image download, Traefik and nginx (Phase 4)
- The nightly fetch-and-build workflow and where its output lives in the image-based deploy (Phase 4)
- Rebrickable image proxy or hotlink terms (Phase 4 open question; Phase 1 only rewrites URLs to `/img/...`)
- Rebrickable attribution in the app's About / Settings screen (Phase 6, SETT-01); Phase 1 only notes it in the README
- App lint and web-export CI jobs (Phase 4, DEPL-05)
- Splitting `index.json` into shards (deferred idea, only if the D-15 size is far too large)
- Fuzzy search (deferred; Phase 2 does substring search, D-08)
- Single minifigs as addable sets (deferred, D-06)
- Parallel processing or interning in the pipeline (not needed at the measured size)

## Subsequent Slice Plan

Each later phase adds one vertical slice on top of this skeleton without changing its architectural decisions:

- Phase 2: the app adds a set from the committed fixture output (`tests/fixtures/expected/`) into local storage
- Phase 3: the sorting screen orders tiles by `categories.json` sortOrder, then `sizeKey`, then `name`, and groups piles by `familyId`
- Phase 4: the nightly job runs `pipeline fetch` then `pipeline build` and publishes `/out/v1` through the image-based deploy; CI gains the app jobs
- Phase 5: offline caching of set files and `/img/` images
- Phase 6: the sync service joins the `/server` workspace and reuses the set-number pattern `^[A-Za-z0-9][A-Za-z0-9.-]*$`
- Phase 7: the shopping list groups by `familyId` and uses `elementId` (nullable)
- Phase 8: data refresh compares `meta.json` `dataVersion`
