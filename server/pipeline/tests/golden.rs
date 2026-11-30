//! Golden-file tests: the whole fixture output is compared byte for byte with the
//! committed tree in `tests/fixtures/expected/`. Only `UPDATE_GOLDEN=1` rewrites
//! that tree; CI never sets it.

use std::fs;
use std::path::{Path, PathBuf};

use rummage_pipeline::{BuildOptions, build};

const GENERATED_AT: &str = "2026-11-28T00:00:00Z";

fn fixtures(sub: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("fixtures")
        .join(sub)
}

/// Builds `input` into `out` with the clock injected, so `meta.json` is reproducible.
fn build_into(input: &Path, out: &Path) {
    build(&BuildOptions {
        input: input.to_path_buf(),
        output: out.to_path_buf(),
        data_dir: None,
        data_version: None,
        generated_at: Some(GENERATED_AT.into()),
        max_skipped: None,
    })
    .expect("fixture build must succeed");
}

/// Every file under `root`, as relative paths with `/` separators, in sorted order.
fn list_files(root: &Path) -> Vec<String> {
    fn walk(dir: &Path, prefix: &str, out: &mut Vec<String>) {
        let mut entries: Vec<_> = fs::read_dir(dir)
            .unwrap_or_else(|e| panic!("cannot read {}: {e}", dir.display()))
            .map(|e| e.unwrap())
            .collect();
        entries.sort_by_key(|e| e.file_name());
        for entry in entries {
            let name = entry.file_name().to_string_lossy().into_owned();
            let rel = if prefix.is_empty() {
                name
            } else {
                format!("{prefix}/{name}")
            };
            if entry.file_type().unwrap().is_dir() {
                walk(&entry.path(), &rel, out);
            } else {
                out.push(rel);
            }
        }
    }
    let mut out = Vec::new();
    walk(root, "", &mut out);
    out.sort();
    out
}

/// About 80 bytes of `bytes` around `at`, for the failure message.
fn context(bytes: &[u8], at: usize) -> String {
    let from = at.saturating_sub(40);
    let to = (at + 40).min(bytes.len());
    String::from_utf8_lossy(&bytes[from..to]).into_owned()
}

/// Walks both trees in sorted path order. Panics naming the relative path when a
/// file exists on one side only, or the first differing byte offset when bytes differ.
fn compare_trees(actual: &Path, expected: &Path) {
    let a = list_files(actual);
    let e = list_files(expected);
    for path in &a {
        assert!(
            e.contains(path),
            "extra output file not in the expected tree: {path}"
        );
    }
    for path in &e {
        assert!(
            a.contains(path),
            "missing output file, expected but not built: {path}"
        );
    }
    for path in &a {
        let got = fs::read(actual.join(path)).unwrap();
        let want = fs::read(expected.join(path)).unwrap();
        if got == want {
            continue;
        }
        let offset = got
            .iter()
            .zip(want.iter())
            .position(|(x, y)| x != y)
            .unwrap_or(got.len().min(want.len()));
        panic!(
            "{path} differs at byte {offset} (built {} bytes, expected {} bytes)\n  built:    {:?}\n  expected: {:?}",
            got.len(),
            want.len(),
            context(&got, offset),
            context(&want, offset),
        );
    }
}

fn copy_tree(from: &Path, to: &Path) {
    for rel in list_files(from) {
        let dest = to.join(&rel);
        fs::create_dir_all(dest.parent().unwrap()).unwrap();
        fs::copy(from.join(&rel), dest).unwrap();
    }
}

#[test]
fn builds_fixture_exactly() {
    let tmp = tempfile::tempdir().unwrap();
    let out = tmp.path().join("v1");
    build_into(&fixtures("csv"), &out);
    let expected = fixtures("expected");
    if std::env::var_os("UPDATE_GOLDEN").is_some() {
        if expected.exists() {
            fs::remove_dir_all(&expected).unwrap();
        }
        copy_tree(&out, &expected);
        return;
    }
    // Never pass vacuously: the expected tree must exist and hold set files.
    assert!(
        expected.join("sets/index.json").is_file(),
        "tests/fixtures/expected/sets/index.json is missing; regenerate with UPDATE_GOLDEN=1 and review it"
    );
    let set_files = list_files(&expected.join("sets"))
        .into_iter()
        .filter(|p| p != "index.json")
        .count();
    assert!(
        set_files >= 1,
        "tests/fixtures/expected/sets holds no set file besides index.json"
    );
    compare_trees(&out, &expected);
}

#[test]
fn two_builds_are_identical() {
    let a = tempfile::tempdir().unwrap();
    let b = tempfile::tempdir().unwrap();
    build_into(&fixtures("csv"), &a.path().join("v1"));
    build_into(&fixtures("csv"), &b.path().join("v1"));
    compare_trees(&a.path().join("v1"), &b.path().join("v1"));
}

/// Copies every fixture file to `to`, reversing the data rows of each CSV (the header stays first).
fn copy_reversed(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_name().unwrap().to_owned();
        if path.extension().is_some_and(|e| e == "csv") {
            let mut reader = csv::ReaderBuilder::new()
                .has_headers(false)
                .flexible(true)
                .from_path(&path)
                .unwrap();
            let mut records: Vec<csv::StringRecord> =
                reader.records().map(|r| r.unwrap()).collect();
            assert!(!records.is_empty(), "{} has no header", path.display());
            let header = records.remove(0);
            records.reverse();
            let mut writer = csv::WriterBuilder::new()
                .terminator(csv::Terminator::CRLF)
                .flexible(true)
                .from_path(to.join(&name))
                .unwrap();
            writer.write_record(&header).unwrap();
            for r in &records {
                writer.write_record(r).unwrap();
            }
            writer.flush().unwrap();
        } else {
            fs::copy(&path, to.join(&name)).unwrap();
        }
    }
}

#[test]
fn shuffled_rows_build_identically() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("csv");
    copy_reversed(&fixtures("csv"), &input);
    let out = tmp.path().join("out").join("v1");
    build_into(&input, &out);
    compare_trees(&out, &fixtures("expected"));
}
