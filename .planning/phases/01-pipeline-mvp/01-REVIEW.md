---
phase: 01-pipeline-mvp
reviewed: 2026-11-28T00:00:00Z
depth: standard
files_reviewed: 26
files_reviewed_list:
  - .github/workflows/ci.yml
  - .gitignore
  - server/Cargo.toml
  - server/pipeline/Cargo.toml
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
  - server/pipeline/tests/fixtures/slice_fixtures.py
  - server/pipeline/tests/golden.rs
  - server/pipeline/tests/sets_cli.rs
  - server/rust-toolchain.toml
findings:
  critical: 1
  warning: 3
  info: 6
  total: 10
  necessity: 0
status: issues_found
---

# Phase 01: Code Review Report

**Reviewed:** 2026-11-28
**Depth:** standard
**Files Reviewed:** 26
**Status:** issues_found

## Summary

The pipeline is in good shape on its stated promises. `cargo fmt --check`, `cargo clippy --workspace --all-targets -D warnings` and `cargo test --workspace --locked` all pass (121 unit tests plus the integration suites). Fetching is HTTPS-only against one fixed CDN base with redirects off. Parsing is by column name. Output is deterministic because every map is a `BTreeMap`. The inventory expansion handles version ordering, cycles, dangling references and overflow, and each has a test.

The one serious defect is in the atomic swap. `swap::commit` recursively deletes whatever directory sits at the target path, and nothing checks that it is a previous pipeline output. I reproduced `--input X --output X`: the build exits 0 and the input CSVs are gone. The same path covers `fetch --dir <anything>`.

The other findings are an MSRV that does not match the language features used, a fetch step that will swap in a valid but empty or unvalidated download over good dumps, and a CI workflow with no permissions, timeout or concurrency settings.

No structural (fallow) findings were provided. No external reviewer evidence was provided.

## Critical Issues

### CR-01: `swap::commit` deletes any existing target directory, including the build's own input

**File:** `server/pipeline/src/swap.rs:110-126` (also `server/pipeline/src/lib.rs:215`, `server/pipeline/src/fetch.rs:123`)
**Issue:** `commit` renames an existing `target` to `.<name>.old` and then calls `remove_dir_all` on it. It never checks that `target` is a previous pipeline output, that it is not the build's input, or that the input is not inside it. `build` reads every input table into memory before `swap::begin`, so nothing stops it.

Reproduced with the fixture: `pipeline build --input work --output work --data-version 2026-11-28` exits 0 and leaves `work/` holding only `categories.json`, `families.json`, `meta.json` and `sets/`. The input CSVs are deleted.

The same applies to any wrong path:
- `--output <dir with other files>` wipes that directory.
- `pipeline fetch --dir ~/Coding` would rename the folder aside and delete it. `file_name()` only rejects paths with no final component, such as `.` or `/`.

README says the output is `out/v1`. A slip to `--output out`, or a copy-paste of the wrong path, silently deletes everything in it.

**Fix:** Make `commit` refuse unless the target is absent, empty, or carries a marker the pipeline wrote. For example, write a `.rummage-pipeline` marker file into the temp dir in `begin`, and in `commit` require `target.join(MARKER).is_file()` or an empty target. In `build`, canonicalize `input` and `output` and error if they are equal or one contains the other.

```rust
// swap.rs, before renaming the target aside
if had_target && !is_empty_dir(target) && !target.join(MARKER).is_file() {
    return Err(PipelineError::io(target, std::io::Error::new(
        std::io::ErrorKind::AlreadyExists,
        "refusing to replace a directory this tool did not create",
    )));
}
```

## Warnings

### WR-01: Declared MSRV (`rust-version = "1.85"`) is wrong

**File:** `server/pipeline/Cargo.toml:5` (use at `server/pipeline/src/families.rs:223-224`)
**Issue:** `families.rs` uses a let chain, `if let Some(&i) = ... && i != self.transparent`. Let chains in `if` were stabilized in Rust 1.88, not 1.85 (edition 2024 only needs 1.85). Anyone building on 1.85 to 1.87 gets a compile error, so the declared MSRV is false. CI always uses `stable` and `rust-toolchain.toml` pins `channel = "stable"`, so nothing catches it.
**Fix:** Either raise `rust-version` to `"1.88"` or rewrite the check without a let chain. Add a CI job on the declared MSRV, or drop `rust-version` and rely on the stable pin.

```rust
if let Some(&i) = self.by_color.get(&color.id) {
    if i != self.transparent { /* ... */ }
}
```

### WR-02: `fetch` swaps in downloads it never sanity-checks, replacing the last good dumps

**File:** `server/pipeline/src/fetch.rs:94-109`, `server/pipeline/src/fetch.rs:140-157`
**Issue:** The only integrity check is that the stream is a complete gzip file. I confirmed that `gunzip_to_file` returns `Ok(0)` for a valid gzip stream holding zero bytes. A 200 response with an empty gzip body writes a 0-byte `parts.csv`. `commit` then swaps it in over the previous good dumps, and the failure only shows up at the next `build`, after the old dumps are gone. The once-a-day guard in `should_skip` also treats the fresh bad files as "fresh", so the next run skips the download and the bad data stays until `--force`. There is also no cap on decompressed size, so a hostile or broken response can fill the disk. The module doc names "safe fetching" as a core promise.
**Fix:** After each file, require `bytes > 0` and check that the first line contains the expected header columns, for example by reusing `Table::open` on the temp file. Wrap the decoder in `Read::take(MAX_UNPACKED)` and fail if the limit is hit. In `should_skip`, require each file to be non-empty.

### WR-03: CI workflow has no permissions, timeout or concurrency settings

**File:** `.github/workflows/ci.yml:5-14`
**Issue:**
- There is no `permissions:` block, so `GITHUB_TOKEN` gets the repository default, which may be write.
- The job has no `timeout-minutes`.
- There is no `concurrency` group with `cancel-in-progress`.
- `on: [push, pull_request]` runs everything twice for PR branches.
- `actions/checkout@v7` is a mutable tag, not a commit SHA.
- `fmt` and `clippy` run without `--locked`, so a stale lock file passes them and fails only at the test step.
**Fix:**
```yaml
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
jobs:
  server:
    timeout-minutes: 20
    # ...
      - uses: actions/checkout@<full-sha> # v7
      - run: cargo clippy --workspace --all-targets --locked -- -D warnings
```

## Info

### IN-01: Stale and false comments

**File:** `server/pipeline/src/output.rs:36`, `server/pipeline/src/fetch.rs:63-66`
**Issue:** `SetPart::size_key` is documented as "Null until the size parser exists (plan 01-05, D-10)", but `assemble.rs` now fills it from `sizekey::size_key`. `FetchReport::skipped` says "Asserted in tests" and carries `#[allow(dead_code)]`, but no test reads it. Only the field's construction exists.
**Fix:** Update the `size_key` doc comment. Either assert `skipped` in a test of `run`'s skip path, or remove the field and the `allow`.

### IN-02: `rewrite_img` only blocks literal `..` segments

**File:** `server/pipeline/src/imgurl.rs:19-23`
**Issue:** The comment says `..` would climb out of `/img/`. Percent-encoded dots (`%2e%2e`), backslashes, empty segments (`//`), and `?` or `#` suffixes all pass and end up in `/img/...`. The input is Rebrickable's own data, so this is low risk. But the whole point of the check is that no odd URL reaches the same-origin path, and the check is only partial.
**Fix:** Allow-list the remainder, for example segments matching `[A-Za-z0-9._-]+` and not `.` or `..`, and reject everything else.

### IN-03: Data-version validation accepts impossible dates

**File:** `server/pipeline/src/lib.rs:94-105`
**Issue:** `is_valid_date` allows day 1 to 31 for every month, so `2026-02-30` and `2026-04-31` pass. `fetch.rs` already has a `days_in_month` that rejects them, so the two validators disagree.
**Fix:** Move `days_in_month` into `clock.rs` and use it in both places.

### IN-04: A set numbered `index` would collide with `sets/index.json`

**File:** `server/pipeline/src/lib.rs:108-132`, `server/pipeline/src/lib.rs:196-211`
**Issue:** `validate_set_numbers` accepts any 1 to 64 character alphanumeric string, including `index`. That would write `sets/index.json` as a set file, and the index written afterwards would overwrite it without any error. Real Rebrickable numbers always end in `-<n>`, so this is a latent hole rather than a live bug.
**Fix:** Reject a set number whose lower-cased form is `index`, or require a `-<digits>` suffix.

### IN-05: Dead production code

**File:** `server/pipeline/src/inventory.rs:63-71` (`pick_element`), `server/pipeline/src/inventory.rs:93-95` (`Expanded::spares_total`)
**Issue:** `pick_element` and `spares_total` are only called from tests. `tables.rs` uses `ElementPick` directly. The public re-export keeps rustc and clippy quiet.
**Fix:** Delete them and test `ElementPick` directly. Alternatively, keep them behind `#[cfg(test)]`.

### IN-06: `FamilyMap::family_of` panics if `validate` was skipped

**File:** `server/pipeline/src/families.rs:243-254`
**Issue:** `family_of` calls `.expect(...)` on a lookup. Its safety relies on the caller having run `validate` first, which `build` does. The type system does not enforce it, so another caller could panic.
**Fix:** Return a `Result` or `Option`, or make `validate` consume the map and return a `ValidatedFamilyMap` that is the only type with `family_of`.

---

_Reviewed: 2026-11-28_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
