//! End-to-end colour family tests: run the real `pipeline` binary.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::process::{Command, Output};

const BIN: &str = env!("CARGO_BIN_EXE_pipeline");

const FAMILY_NAMES: [&str; 14] = [
    "Reds",
    "Oranges",
    "Yellows and tans",
    "Greens",
    "Blues",
    "Purples and pinks",
    "Browns",
    "Whites",
    "Light grays",
    "Dark grays",
    "Blacks",
    "Transparent",
    "Metallic and special",
    "No color",
];

fn copy_fixture(dst: &Path) {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/csv");
    fs::create_dir_all(dst).unwrap();
    for entry in fs::read_dir(src).unwrap() {
        let entry = entry.unwrap();
        fs::copy(entry.path(), dst.join(entry.file_name())).unwrap();
    }
}

fn build(input: &Path, output: &Path) -> Output {
    Command::new(BIN)
        .args([
            "build",
            "--input",
            input.to_str().unwrap(),
            "--output",
            output.to_str().unwrap(),
            "--data-version",
            "2026-11-28",
        ])
        .output()
        .unwrap()
}

fn stderr(out: &Output) -> String {
    String::from_utf8_lossy(&out.stderr).into_owned()
}

fn is_slug(s: &str) -> bool {
    !s.is_empty()
        && s.split('-')
            .all(|w| !w.is_empty() && w.bytes().all(|b| b.is_ascii_lowercase()))
}

fn built_families() -> (tempfile::TempDir, serde_json::Value, String) {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let output = tmp.path().join("out/v1");
    let result = build(&input, &output);
    assert!(result.status.success(), "{}", stderr(&result));
    let raw = fs::read_to_string(output.join("families.json")).unwrap();
    let json = serde_json::from_str(&raw).unwrap();
    (tmp, json, raw)
}

#[test]
fn families_json_has_14_families() {
    let (_tmp, json, raw) = built_families();
    let families = json.as_array().unwrap();
    assert_eq!(families.len(), 14);

    let orders: Vec<u64> = families
        .iter()
        .map(|f| f["sortOrder"].as_u64().unwrap())
        .collect();
    assert_eq!(orders, (1..=14).collect::<Vec<u64>>());

    let mut names: Vec<&str> = families
        .iter()
        .map(|f| f["name"].as_str().unwrap())
        .collect();
    names.sort_unstable();
    let mut expected = FAMILY_NAMES.to_vec();
    expected.sort_unstable();
    assert_eq!(names, expected);

    for f in families {
        assert!(is_slug(f["id"].as_str().unwrap()), "{f}");
        let hex = f["swatchHex"].as_str().unwrap();
        assert!(
            hex.len() == 6 && hex.bytes().all(|b| matches!(b, b'0'..=b'9' | b'A'..=b'F')),
            "{f}"
        );
    }

    // Key order is the file's contract; minified, no trailing newline.
    assert!(
        raw.starts_with(r#"[{"id":"#) && raw.contains(r#","name":"#),
        "{raw}"
    );
    let first = &raw[..raw.find('}').unwrap()];
    let positions: Vec<usize> = ["\"id\"", "\"name\"", "\"swatchHex\"", "\"sortOrder\""]
        .iter()
        .map(|k| first.find(k).unwrap())
        .collect();
    assert!(positions.windows(2).all(|w| w[0] < w[1]), "{first}");
    assert!(!raw.ends_with('\n'));
    let ids: std::collections::BTreeSet<&str> =
        families.iter().map(|f| f["id"].as_str().unwrap()).collect();
    assert_eq!(ids.len(), 14);
}

#[test]
fn unmapped_colour_fails_run_and_keeps_output() {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let output = tmp.path().join("out/v1");
    let first = build(&input, &output);
    assert!(first.status.success(), "{}", stderr(&first));

    fn snapshot(dir: &Path) -> Vec<(String, Vec<u8>)> {
        fn walk(root: &Path, dir: &Path, files: &mut Vec<(String, Vec<u8>)>) {
            for e in fs::read_dir(dir).unwrap() {
                let path = e.unwrap().path();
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
        files.sort();
        files
    }
    let before = snapshot(&output);

    let mut csv = OpenOptions::new()
        .append(true)
        .open(input.join("colors.csv"))
        .unwrap();
    csv.write_all(b"99999,Test Unmapped Colour,ABCDEF,False,0,0,,\r\n")
        .unwrap();
    drop(csv);

    let second = build(&input, &output);
    assert_eq!(second.status.code(), Some(1));
    assert!(
        stderr(&second).contains("99999 \"Test Unmapped Colour\""),
        "{}",
        stderr(&second)
    );
    assert_eq!(snapshot(&output), before);
    let leftovers: Vec<_> = fs::read_dir(tmp.path().join("out"))
        .unwrap()
        .map(|e| e.unwrap().file_name())
        .collect();
    assert_eq!(leftovers.len(), 1, "{leftovers:?}");
}

#[test]
fn families_ids_are_the_confirmed_contract() {
    // One-way contract (confirmed 2026-11-28): these ids become every part's
    // familyId. Do not change without a data-version bump and a migration.
    let (_tmp, json, _raw) = built_families();
    let ids: Vec<&str> = json
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["id"].as_str().unwrap())
        .collect();
    assert_eq!(
        ids,
        [
            "reds",
            "oranges",
            "yellows-tans",
            "greens",
            "blues",
            "purples-pinks",
            "browns",
            "whites",
            "light-grays",
            "dark-grays",
            "blacks",
            "transparent",
            "metallic-special",
            "no-color",
        ]
    );
}
