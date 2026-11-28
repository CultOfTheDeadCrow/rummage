---
phase: 01-pipeline-mvp
fixed_at: 2026-11-28T00:00:00Z
review_path: /home/reset/Coding/rummage/.planning/phases/01-pipeline-mvp/01-REVIEW.md
iteration: 1
findings_in_scope: 4
fixed: 4
skipped: 0
status: all_fixed
---

# Phase 1: Code Review Fix Report

**Fixed at:** 2026-11-28
**Source review:** /home/reset/Coding/rummage/.planning/phases/01-pipeline-mvp/01-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 4 (CR-01, WR-01, WR-02, WR-03; IN-01 to IN-06 are out of scope and remain in REVIEW.md)
- Fixed: 4
- Skipped: 0

## Fixed Issues

### CR-01: `swap::commit` deletes any existing target directory, including the build's own input

**Files modified:** `server/pipeline/src/swap.rs`, `server/pipeline/src/error.rs`, `server/pipeline/src/output.rs`, `server/pipeline/src/lib.rs`, `server/pipeline/src/fetch.rs`, `server/pipeline/tests/build_cli.rs`, `server/pipeline/README.md`
**Commit:** fc23da6
**Status:** fixed: requires human verification (safety logic; tests cover the reproduced case)
**Applied fix:**
- `build` now calls `swap::ensure_disjoint(input, output)` first. Both paths are made absolute and symlinks and `..` are resolved (the output need not exist yet). Equal, nested or enclosing paths fail with `OverlappingPaths`.
- `swap::begin` takes a `Recognizer`. A target that is absent or empty is replaced. A non-empty target is replaced only when the recogniser accepts it. Otherwise the run fails with `ForeignTarget`, naming the first foreign entry. The check runs in `begin`, before any work, and again in `commit`.
- Recognisers: `output::recognize_output` accepts only `categories.json`, `families.json`, `meta.json` and a `sets/` folder of `.json` files. `fetch::is_dump_folder` accepts only the nine `<name>.csv` files and `DATA_VERSION`. Both use regular files only, so symlinks are never accepted.
- Deviation from the suggested fix: no marker file. A marker inside the output tree would have entered the published contract and the byte-exact golden tree. A sibling marker would have broken the "no leftovers in `out/`" assertions. Recognising the contents avoids both, leaves the golden expected tree untouched, and also accepts an existing `out/v1` or `dumps/` from before this change.
- Tests: `build_cli.rs` has `output_equal_to_input_is_refused_and_nothing_is_deleted` (the reproduced data-loss case), `output_inside_or_around_the_input_is_refused` (nested, `..` spelling, enclosing), `output_folder_holding_other_files_is_refused_and_kept`, `an_empty_output_folder_is_filled` and `fetch_refuses_a_folder_of_other_files_before_any_download`. Unit tests cover the swap guard, the commit re-check, `ensure_disjoint` (including a symlink) and both recognisers.

### WR-02: `fetch` swaps in downloads it never sanity-checks, replacing the last good dumps

**Files modified:** `server/pipeline/src/fetch.rs`, `server/pipeline/README.md`
**Commit:** 81e552e
**Applied fix:**
- `gunzip_to_file` takes a `limit` and stops with `TooLarge` past it. `MAX_UNPACKED` is 1 GiB (the largest real dump is about 135 MB).
- New `check_dump` runs after each file and before the swap. It rejects a zero-byte file, a file under a per-dump size floor (about a tenth of today's real sizes), a header missing a column `build` reads, and a file with no data row. Any failure returns `Implausible` and the temp folder is dropped, so the existing dumps stay.
- `should_skip` treats a zero-byte file as not fresh, so a bad dump on disk no longer blocks the next fetch.
- Tests cover the empty stream (`Ok(0)` from gunzip, refused by `check_dump`), small, headerless and rowless files, the size cap (over and exactly at the limit), the empty-file freshness rule, and that `DUMP_CHECKS` matches `FILES`.
- The size floors are a judgement call. If Rebrickable ever shrinks a dump below them, `fetch` will refuse it until the constant is lowered.

### WR-01: Declared MSRV (`rust-version = "1.85"`) is wrong

**Files modified:** `server/pipeline/src/families.rs`
**Commit:** 963c251
**Applied fix:** Replaced the let chain with a nested `if let` and `if`, and kept `rust-version = "1.85"`. Installed Rust 1.85.1 and ran `cargo +1.85 check --workspace --all-targets --locked`. It failed with `E0658` before the change and passes after. No other let chain exists in the crate, and the highest `rust-version` among the dependencies is 1.85. CI consistency is handled by the new `msrv` job (see WR-03).

### WR-03: CI workflow has no permissions, timeout or concurrency settings

**Files modified:** `.github/workflows/ci.yml`
**Commit:** 610e428
**Applied fix:**
- `permissions: contents: read`, `timeout-minutes: 20` on each job, and a concurrency group per workflow and ref. Superseded pull request runs are cancelled. Runs on `main` are not, so each commit on `main` keeps a result.
- `on:` is now `push` to `main` plus `pull_request`, so PR branches run once.
- `cargo clippy` gets `--locked`. `cargo fmt` has no such flag, so it was left alone.
- `actions/checkout` is pinned to `3d3c42e5aac5ba805825da76410c181273ba90b1` (`# v7.0.1`). Verified against the GitHub API: the `v7` and `v7.0.1` tags both resolve to that commit, whose message is "prep v7.0.1 release (#2531)". Added `persist-credentials: false`.
- New `msrv` job runs `cargo +1.85 check --workspace --all-targets --locked`, so `rust-version` cannot drift again.
- Not testable locally: the workflow was parsed as YAML only. It has not run on GitHub.

## Verification

Run in the isolated worktree (a `git worktree` at `.claude/worktrees/rf-01-...`), not the main checkout, with the stable toolchain (rustc 1.100.1) from `server/`, on the final commit (610e428):

- `cargo fmt --check`: clean.
- `cargo clippy --workspace --all-targets --locked -- -D warnings`: clean.
- `cargo test --workspace --locked`: all pass (130 unit tests, 18 `fetch` binary tests, and the integration suites 11, 3, 3 and 9 tests). Golden byte-exact tests pass with the expected tree unchanged.
- `cargo +1.85 check --workspace --all-targets --locked`: passes.

The numbers are reproducible from the main checkout once the commits are fast-forwarded onto `main`.

---

_Fixed: 2026-11-28_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
