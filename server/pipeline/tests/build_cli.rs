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
