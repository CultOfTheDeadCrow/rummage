//! End-to-end tests: run the real `pipeline` binary against a temp folder.

use std::fs;
use std::path::Path;
use std::process::{Command, Output};

const BIN: &str = env!("CARGO_BIN_EXE_pipeline");

fn copy_fixture(dst: &Path) {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/csv");
    fs::create_dir_all(dst).unwrap();
    for entry in fs::read_dir(src).unwrap() {
        let entry = entry.unwrap();
        fs::copy(entry.path(), dst.join(entry.file_name())).unwrap();
    }
}

fn run(args: &[&str]) -> Output {
    Command::new(BIN).args(args).output().unwrap()
}

fn path_str(p: &Path) -> &str {
    p.to_str().unwrap()
}

fn build(input: &Path, output: &Path, extra: &[&str]) -> Output {
    let mut args = vec![
        "build",
        "--input",
        path_str(input),
        "--output",
        path_str(output),
    ];
    args.extend_from_slice(extra);
    run(&args)
}

fn names_in(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

#[test]
fn build_writes_categories_and_meta() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let output = tmp.path().join("out/v1");

    for _ in 0..2 {
        let result = build(&input, &output, &["--data-version", "2026-11-28"]);
        assert!(
            result.status.success(),
            "{}",
            String::from_utf8_lossy(&result.stderr)
        );
    }

    let raw = fs::read_to_string(output.join("categories.json")).unwrap();
    assert!(!raw.ends_with('\n'), "no trailing newline");
    assert!(raw.starts_with(r#"[{"id":11,"name":"Bricks","sortOrder":1},"#));
    let cats: serde_json::Value = serde_json::from_str(&raw).unwrap();
    let cats = cats.as_array().unwrap();
    assert!(cats.len() >= 70);
    for (i, c) in cats.iter().enumerate() {
        assert_eq!(c["sortOrder"], (i + 1) as u64, "sortOrder has no gaps");
    }

    let meta: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(output.join("meta.json")).unwrap()).unwrap();
    assert_eq!(meta["dataVersion"], "2026-11-28");
    let at = meta["generatedAt"].as_str().unwrap();
    assert_eq!(at.len(), 20);
    assert!(at.ends_with('Z') && at.as_bytes()[10] == b'T', "{at}");

    assert_eq!(names_in(&tmp.path().join("out")), vec!["v1"]);
}

/// Every file under `dir` (sets/ included) as `(relative path, bytes)`, sorted.
fn snapshot(dir: &Path) -> Vec<(String, Vec<u8>)> {
    fn walk(root: &Path, dir: &Path, files: &mut Vec<(String, Vec<u8>)>) {
        for name in names_in(dir) {
            let path = dir.join(&name);
            if path.is_dir() {
                walk(root, &path, files);
            } else {
                let rel = path
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .into_owned();
                files.push((rel, fs::read(&path).unwrap()));
            }
        }
    }
    let mut files = Vec::new();
    walk(dir, dir, &mut files);
    files
}

fn stderr(out: &Output) -> String {
    String::from_utf8_lossy(&out.stderr).into_owned()
}

#[test]
fn failed_build_keeps_previous_output() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let output = tmp.path().join("out/v1");

    let first = build(&input, &output, &["--data-version", "2026-11-28"]);
    assert!(first.status.success(), "{}", stderr(&first));
    let before = snapshot(&output);

    let csv = input.join("part_categories.csv");
    let broken = fs::read_to_string(&csv)
        .unwrap()
        .replacen("id,name", "id,title", 1);
    fs::write(&csv, broken).unwrap();

    let second = build(&input, &output, &["--data-version", "2026-11-28"]);
    assert_eq!(second.status.code(), Some(1));
    assert!(
        stderr(&second).contains("part_categories.csv: missing column `name`"),
        "{}",
        stderr(&second)
    );
    assert_eq!(snapshot(&output), before);
    assert_eq!(names_in(&tmp.path().join("out")), vec!["v1"]);
}

#[test]
fn set_with_a_part_missing_from_parts_csv_is_skipped_not_fatal() {
    // Seen live (2026-11-30): set 75945-1's inventory named part 51591, which that
    // night's parts.csv did not list. One such set must not stop the whole build.
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let csv = input.join("inventory_parts.csv");
    let mut rows = fs::read_to_string(&csv).unwrap();
    rows.push_str("1907,51591,0,1,False,\n");
    fs::write(&csv, rows).unwrap();
    let output = tmp.path().join("out/v1");

    let out = build(&input, &output, &["--data-version", "2026-11-30"]);
    assert!(out.status.success(), "{}", stderr(&out));
    assert!(
        stderr(&out).contains("warning: skipped: set 4186874-1: part `51591` is not in parts.csv"),
        "{}",
        stderr(&out)
    );
    // 4535-1 holds 4186874-1 as a sub-set, so it inherits the unknown part and is
    // skipped as well: a parent without its sub-set would be silently incomplete.
    assert!(
        stderr(&out).contains("warning: skipped: set 4535-1: part `51591` is not in parts.csv"),
        "{}",
        stderr(&out)
    );
    let sets = names_in(&output.join("sets"));
    for gone in ["4186874-1.json", "4535-1.json"] {
        assert!(!sets.contains(&gone.to_string()), "{sets:?}");
    }
    assert!(sets.contains(&"1403-1.json".to_string()), "{sets:?}");
    let index = fs::read_to_string(output.join("sets/index.json")).unwrap();
    assert!(!index.contains("\"4186874-1\""), "{index}");
    assert!(!index.contains("\"4535-1\""), "{index}");
    assert!(index.contains("\"1403-1\""), "{index}");
}

/// A copy of the fixture whose set 4186874-1 names a colour that colors.csv lacks.
fn fixture_with_unknown_colour(root: &Path) -> std::path::PathBuf {
    let input = root.join("in");
    copy_fixture(&input);
    let csv = input.join("inventory_parts.csv");
    let mut rows = fs::read_to_string(&csv).unwrap();
    rows.push_str("1907,2357,8888,1,False,\n");
    fs::write(&csv, rows).unwrap();
    input
}

#[test]
fn set_with_a_colour_missing_from_colors_csv_is_skipped_and_counted() {
    let tmp = tempfile::tempdir().unwrap();
    let input = fixture_with_unknown_colour(tmp.path());
    let output = tmp.path().join("out/v1");

    let out = build(&input, &output, &["--data-version", "2026-11-30"]);
    assert!(out.status.success(), "{}", stderr(&out));
    assert!(
        stderr(&out).contains("warning: skipped: set 4186874-1: colour 8888 is not in colors.csv"),
        "{}",
        stderr(&out)
    );
    // The parent 4535-1 holds 4186874-1 as a sub-set and is skipped with it.
    assert!(
        stderr(&out).contains("warning: skipped: set 4535-1: colour 8888 is not in colors.csv"),
        "{}",
        stderr(&out)
    );
    let report = String::from_utf8_lossy(&out.stdout).into_owned();
    assert!(report.contains("skipped sets: 2;"), "{report}");
    let sets = names_in(&output.join("sets"));
    for gone in ["4186874-1.json", "4535-1.json"] {
        assert!(!sets.contains(&gone.to_string()), "{sets:?}");
    }
    assert!(sets.contains(&"1403-1.json".to_string()), "{sets:?}");
}

#[test]
fn a_clean_build_reports_zero_skipped_sets() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let out = build(
        &input,
        &tmp.path().join("out/v1"),
        &["--data-version", "2026-11-30"],
    );
    assert!(out.status.success(), "{}", stderr(&out));
    let report = String::from_utf8_lossy(&out.stdout).into_owned();
    assert!(report.contains("skipped sets: 0;"), "{report}");
}

#[test]
fn more_skipped_sets_than_the_budget_fail_the_build_and_keep_the_previous_output() {
    let tmp = tempfile::tempdir().unwrap();
    let clean = tmp.path().join("clean");
    copy_fixture(&clean);
    let output = tmp.path().join("out/v1");
    let first = build(&clean, &output, &["--data-version", "2026-11-29"]);
    assert!(first.status.success(), "{}", stderr(&first));
    let before = snapshot(&output);

    // Two sets are skipped here: a budget of 1 refuses, a budget of 2 accepts.
    let broken = fixture_with_unknown_colour(&tmp.path().join("broken"));
    let out = build(
        &broken,
        &output,
        &["--data-version", "2026-11-30", "--max-skipped", "1"],
    );
    assert!(!out.status.success(), "{}", stderr(&out));
    assert!(
        stderr(&out).contains("2 sets were skipped")
            && stderr(&out).contains("more than the allowed 1"),
        "{}",
        stderr(&out)
    );
    assert_eq!(snapshot(&output), before);

    let ok = build(
        &broken,
        &output,
        &["--data-version", "2026-11-30", "--max-skipped", "2"],
    );
    assert!(ok.status.success(), "{}", stderr(&ok));
}

#[test]
fn a_non_numeric_skip_budget_is_a_usage_error() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let out = build(
        &input,
        &tmp.path().join("out/v1"),
        &["--max-skipped", "lots"],
    );
    assert_eq!(out.status.code(), Some(2), "{}", stderr(&out));
}

#[test]
fn set_whose_minifig_has_no_inventory_is_skipped_not_fatal() {
    // Seen live (2026-11-30): Build-a-Mini-2022 named fig-018331, whose inventory
    // was not in that fetch's inventories.csv (the dump was mid-regeneration).
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let csv = input.join("inventory_minifigs.csv");
    let mut rows = fs::read_to_string(&csv).unwrap();
    rows.push_str("2159,fig-018331,1\n");
    fs::write(&csv, rows).unwrap();
    let output = tmp.path().join("out/v1");

    let out = build(&input, &output, &["--data-version", "2026-11-30"]);
    assert!(out.status.success(), "{}", stderr(&out));
    assert!(
        stderr(&out).contains(
            "warning: skipped: set 4186870-1: its inventory refers to `fig-018331`, which has no inventory"
        ),
        "{}",
        stderr(&out)
    );
    let sets = names_in(&output.join("sets"));
    assert!(!sets.contains(&"4186870-1.json".to_string()), "{sets:?}");
    assert!(sets.contains(&"1403-1.json".to_string()), "{sets:?}");
}

#[test]
fn missing_input_file_is_named() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    fs::remove_file(input.join("part_categories.csv")).unwrap();

    let result = build(
        &input,
        &tmp.path().join("out/v1"),
        &["--data-version", "2026-11-28"],
    );
    assert_eq!(result.status.code(), Some(1));
    assert!(
        stderr(&result).contains("part_categories.csv"),
        "{}",
        stderr(&result)
    );
    assert!(!tmp.path().join("out").exists());
}

#[test]
fn data_version_from_file() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    fs::write(input.join("DATA_VERSION"), "2026-11-27\n").unwrap();
    let output = tmp.path().join("out/v1");

    let result = build(&input, &output, &[]);
    assert!(result.status.success(), "{}", stderr(&result));
    let meta: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(output.join("meta.json")).unwrap()).unwrap();
    assert_eq!(meta["dataVersion"], "2026-11-27");
}

#[test]
fn missing_data_version_fails_before_writing() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let _ = fs::remove_file(input.join("DATA_VERSION"));
    let output = tmp.path().join("out/v1");

    let result = build(&input, &output, &[]);
    assert_eq!(result.status.code(), Some(1));
    assert!(
        stderr(&result).contains("no data version"),
        "{}",
        stderr(&result)
    );
    assert!(!tmp.path().join("out").exists());
}

#[test]
fn usage_error_exits_2() {
    let result = run(&["build", "--bogus"]);
    assert_eq!(result.status.code(), Some(2));
    assert!(stderr(&result).contains("Usage:"));
}

/// The data-loss case from the code review: `--output` equal to `--input`
/// used to exit 0 and leave the folder without its CSV files.
#[test]
fn output_equal_to_input_is_refused_and_nothing_is_deleted() {
    let tmp = tempfile::tempdir().unwrap();
    let work = tmp.path().join("work");
    copy_fixture(&work);
    let before = names_in(&work);

    let result = build(&work, &work, &["--data-version", "2026-11-28"]);
    assert_eq!(result.status.code(), Some(1));
    assert!(stderr(&result).contains("overlap"), "{}", stderr(&result));
    assert_eq!(names_in(&work), before, "the input must be untouched");
    assert_eq!(names_in(tmp.path()), vec!["work"]);
}

/// CR-01 residual: `swap::begin` deletes `.{name}.old` when the output exists, so an input that
/// is (or sits inside) that sibling would be wiped before it is read.
#[test]
fn input_inside_the_outputs_old_sibling_is_refused_and_nothing_is_deleted() {
    let tmp = tempfile::tempdir().unwrap();
    let old_input = tmp.path().join(".v1.old");
    copy_fixture(&old_input);
    let output = tmp.path().join("v1");
    fs::create_dir_all(&output).unwrap();
    fs::write(output.join("meta.json"), "{}").unwrap();
    let before = names_in(&old_input);

    let result = build(&old_input, &output, &["--data-version", "2026-11-28"]);
    assert_eq!(result.status.code(), Some(1));
    assert!(stderr(&result).contains("overlap"), "{}", stderr(&result));
    assert_eq!(
        names_in(&old_input),
        before,
        "every input file is still there"
    );
    assert_eq!(names_in(&output), vec!["meta.json"]);
}

#[test]
fn output_inside_or_around_the_input_is_refused() {
    let tmp = tempfile::tempdir().unwrap();
    let work = tmp.path().join("work");
    copy_fixture(&work);
    let before = names_in(&work);

    let inside = work.join("out");
    let result = build(&work, &inside, &["--data-version", "2026-11-28"]);
    assert_eq!(result.status.code(), Some(1));
    assert!(stderr(&result).contains("overlap"), "{}", stderr(&result));

    // The same folder spelled with `..`, and the input nested in the output.
    let dotted = work.join("sub").join("..");
    let result = build(&work, &dotted, &["--data-version", "2026-11-28"]);
    assert_eq!(result.status.code(), Some(1));
    let result = build(&work, tmp.path(), &["--data-version", "2026-11-28"]);
    assert_eq!(result.status.code(), Some(1));

    assert_eq!(names_in(&work), before);
}

#[test]
fn output_folder_holding_other_files_is_refused_and_kept() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let precious = tmp.path().join("precious");
    fs::create_dir_all(precious.join("photos")).unwrap();
    fs::write(precious.join("notes.txt"), "do not delete").unwrap();

    let result = build(&input, &precious, &["--data-version", "2026-11-28"]);
    assert_eq!(result.status.code(), Some(1));
    assert!(
        stderr(&result).contains("refusing to replace"),
        "{}",
        stderr(&result)
    );
    assert_eq!(names_in(&precious), vec!["notes.txt", "photos"]);
    assert_eq!(names_in(tmp.path()), vec!["in", "precious"]);
}

#[test]
fn an_empty_output_folder_is_filled() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let output = tmp.path().join("out/v1");
    fs::create_dir_all(&output).unwrap();

    let result = build(&input, &output, &["--data-version", "2026-11-28"]);
    assert!(result.status.success(), "{}", stderr(&result));
    assert!(output.join("meta.json").is_file());
}

#[test]
fn fetch_refuses_a_folder_of_other_files_before_any_download() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().join("projects");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("readme.md"), "mine").unwrap();

    let result = run(&["fetch", "--dir", path_str(&dir), "--force"]);
    assert_eq!(result.status.code(), Some(1));
    assert!(
        stderr(&result).contains("refusing to replace"),
        "{}",
        stderr(&result)
    );
    assert_eq!(names_in(&dir), vec!["readme.md"]);
}
