//! Runs every case in `tests/fixtures/merge/` through `merge_documents`. The same
//! files are read by the Jest suite in the app (plan 06-05), so the two merge
//! implementations stay byte for byte in step.
//!
//! A case is `{ name, now, stored, incoming, expected }`, or `{ name, now, stored,
//! incoming, error }` when the incoming document must be rejected.

use std::fs;
use std::path::{Path, PathBuf};

use rummage_sync::doc::{Document, parse_iso};
use rummage_sync::merge::merge_documents;
use serde_json::Value;

/// An empty glob must not pass.
const MIN_CASES: usize = 18;

fn fixture_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/merge")
}

fn fixture_files() -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(fixture_dir())
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
        .collect();
    files.sort();
    files
}

fn file_name(path: &Path) -> String {
    path.file_name().unwrap().to_string_lossy().into_owned()
}

#[test]
fn every_fixture_gives_the_expected_document_or_error() {
    let files = fixture_files();
    assert!(
        files.len() >= MIN_CASES,
        "expected at least {MIN_CASES} merge fixtures, found {}",
        files.len()
    );

    for path in &files {
        let name = file_name(path);
        println!("fixture {name}");
        let case: Value = serde_json::from_str(&fs::read_to_string(path).unwrap())
            .unwrap_or_else(|e| panic!("{name}: not valid JSON: {e}"));

        let now = parse_iso(
            case["now"]
                .as_str()
                .unwrap_or_else(|| panic!("{name}: no now")),
        )
        .unwrap_or_else(|| panic!("{name}: now is not in the fixed form"));
        let stored: Document = serde_json::from_value(case["stored"].clone())
            .unwrap_or_else(|e| panic!("{name}: stored is not a document: {e}"));
        let incoming: Document = serde_json::from_value(case["incoming"].clone())
            .unwrap_or_else(|e| panic!("{name}: incoming is not a document: {e}"));

        let result = merge_documents(&stored, &incoming, now);
        if let Some(code) = case.get("error") {
            assert_eq!(
                code, "clock_ahead",
                "{name}: unknown error code in the fixture"
            );
            match result {
                Err(err) => assert_eq!(format!("{err:?}"), "ClockAhead", "{name}"),
                Ok(doc) => panic!("{name}: expected clock_ahead, merged to {doc:?}"),
            }
        } else {
            let merged = result.unwrap_or_else(|e| panic!("{name}: merge failed: {e:?}"));
            let actual = serde_json::to_value(&merged).unwrap();
            assert_eq!(actual, case["expected"], "{name}");
        }
    }
}

#[test]
fn some_fixtures_expect_a_clock_ahead_rejection() {
    let rejecting = fixture_files()
        .iter()
        .filter(|path| {
            let case: Value = serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap();
            case.get("error").is_some()
        })
        .count();
    assert!(rejecting >= 2, "found {rejecting} clock_ahead fixtures");
}

#[test]
fn the_same_inputs_serialise_to_byte_identical_json() {
    // Two documents with the same content, sets and found lists written in
    // different orders.
    let one = r#"{"schemaVersion":1,"sets":{
        "75419-1":{"updatedAt":"2026-12-01T10:00:00.000Z","deletedAt":null,"dataVersion":"2026-11-28","onShoppingList":false,"currentPile":null,"found":[["3023",9,2],["3001",4,5]]},
        "10283-1":{"updatedAt":"2026-12-01T10:00:00.000Z","deletedAt":null,"dataVersion":"2026-11-28","onShoppingList":true,"currentPile":"reds","found":[["973",1,2],["3023",71,1]]}}}"#;
    let two = r#"{"schemaVersion":1,"sets":{
        "10283-1":{"updatedAt":"2026-12-01T10:00:00.000Z","deletedAt":null,"dataVersion":"2026-11-28","onShoppingList":true,"currentPile":"reds","found":[["3023",71,1],["973",1,2]]},
        "75419-1":{"updatedAt":"2026-12-01T10:00:00.000Z","deletedAt":null,"dataVersion":"2026-11-28","onShoppingList":false,"currentPile":null,"found":[["3001",4,5],["3023",9,2]]}}}"#;
    let now = parse_iso("2026-12-02T10:00:00.000Z").unwrap();
    let empty = Document::default();
    let run = |text: &str| {
        let incoming: Document = serde_json::from_str(text).unwrap();
        serde_json::to_string(&merge_documents(&empty, &incoming, now).unwrap()).unwrap()
    };
    let (a, b) = (run(one), run(two));
    assert_eq!(a, b);
    assert!(a.find("10283-1").unwrap() < a.find("75419-1").unwrap());
    assert!(a.find(r#"["3001",4,5]"#).unwrap() < a.find(r#"["3023",9,2]"#).unwrap());
}
