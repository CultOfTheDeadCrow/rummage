//! End-to-end set file tests: run the real `pipeline` binary on the golden
//! fixture and compare with the independent oracle in `fixture_facts.json`.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::Value;

const BIN: &str = env!("CARGO_BIN_EXE_pipeline");

const PART_KEYS: [&str; 12] = [
    "partNum",
    "name",
    "colorId",
    "colorName",
    "colorHex",
    "isTrans",
    "familyId",
    "categoryId",
    "elementId",
    "sizeKey",
    "quantity",
    "imgUrl",
];

fn fixture_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures")
}

fn copy_fixture(dst: &Path) {
    fs::create_dir_all(dst).unwrap();
    for entry in fs::read_dir(fixture_dir().join("csv")).unwrap() {
        let entry = entry.unwrap();
        fs::copy(entry.path(), dst.join(entry.file_name())).unwrap();
    }
}

fn run_build(input: &Path, output: &Path) -> Output {
    Command::new(BIN)
        .args([
            "build",
            "--input",
            input.to_str().unwrap(),
            "--output",
            output.to_str().unwrap(),
        ])
        .output()
        .unwrap()
}

/// Builds the fixture; returns the temp folder (kept alive) and the output folder.
fn built() -> (tempfile::TempDir, PathBuf) {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    let output = tmp.path().join("out/v1");
    let result = run_build(&input, &output);
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
    (tmp, output)
}

fn read_json(path: &Path) -> Value {
    serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap()
}

fn facts() -> Value {
    read_json(&fixture_dir().join("fixture_facts.json"))
}

fn sum_quantity(rows: &Value) -> u64 {
    rows.as_array()
        .unwrap()
        .iter()
        .map(|p| p["quantity"].as_u64().unwrap())
        .sum()
}

/// The shape of a JSON document with object keys in file order. `serde_json::Value`
/// sorts keys, so key order is checked with this instead.
enum Tree {
    Object(Vec<(String, Tree)>),
    Array(Vec<Tree>),
    Leaf,
}

impl<'de> serde::Deserialize<'de> for Tree {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Tree, D::Error> {
        struct V;
        impl<'de> serde::de::Visitor<'de> for V {
            type Value = Tree;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("any JSON value")
            }
            fn visit_map<A: serde::de::MapAccess<'de>>(self, mut m: A) -> Result<Tree, A::Error> {
                let mut fields = Vec::new();
                while let Some((k, v)) = m.next_entry::<String, Tree>()? {
                    fields.push((k, v));
                }
                Ok(Tree::Object(fields))
            }
            fn visit_seq<A: serde::de::SeqAccess<'de>>(self, mut s: A) -> Result<Tree, A::Error> {
                let mut items = Vec::new();
                while let Some(v) = s.next_element::<Tree>()? {
                    items.push(v);
                }
                Ok(Tree::Array(items))
            }
            fn visit_bool<E>(self, _: bool) -> Result<Tree, E> {
                Ok(Tree::Leaf)
            }
            fn visit_i64<E>(self, _: i64) -> Result<Tree, E> {
                Ok(Tree::Leaf)
            }
            fn visit_u64<E>(self, _: u64) -> Result<Tree, E> {
                Ok(Tree::Leaf)
            }
            fn visit_f64<E>(self, _: f64) -> Result<Tree, E> {
                Ok(Tree::Leaf)
            }
            fn visit_str<E>(self, _: &str) -> Result<Tree, E> {
                Ok(Tree::Leaf)
            }
            fn visit_unit<E>(self) -> Result<Tree, E> {
                Ok(Tree::Leaf)
            }
        }
        d.deserialize_any(V)
    }
}

impl Tree {
    fn load(path: &Path) -> Tree {
        serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap()
    }

    /// The keys of an object, in file order.
    fn keys(&self) -> Vec<&str> {
        match self {
            Tree::Object(fields) => fields.iter().map(|(k, _)| k.as_str()).collect(),
            _ => panic!("not an object"),
        }
    }

    fn field(&self, name: &str) -> &Tree {
        match self {
            Tree::Object(fields) => &fields.iter().find(|(k, _)| k == name).unwrap().1,
            _ => panic!("not an object"),
        }
    }

    fn items(&self) -> &[Tree] {
        match self {
            Tree::Array(items) => items,
            _ => panic!("not an array"),
        }
    }
}

#[test]
fn writes_index_and_set_files() {
    let (_tmp, out) = built();
    let sets = out.join("sets");
    let index = read_json(&sets.join("index.json"));
    let entries = index.as_array().unwrap();
    assert!(!entries.is_empty());

    let order: Vec<(i64, String)> = entries
        .iter()
        .map(|e| {
            (
                -e["year"].as_i64().unwrap(),
                e["setNum"].as_str().unwrap().to_string(),
            )
        })
        .collect();
    let mut sorted = order.clone();
    sorted.sort();
    assert_eq!(
        order, sorted,
        "index sorted by year descending, then setNum"
    );

    for e in Tree::load(&sets.join("index.json")).items() {
        assert_eq!(e.keys(), ["setNum", "name", "year", "numParts", "imgUrl"]);
    }
    for e in entries {
        let file = sets.join(format!("{}.json", e["setNum"].as_str().unwrap()));
        assert!(file.is_file(), "{} has no set file", file.display());
    }
    let json_files = fs::read_dir(&sets)
        .unwrap()
        .filter(|f| {
            f.as_ref()
                .unwrap()
                .path()
                .extension()
                .is_some_and(|x| x == "json")
        })
        .count();
    assert_eq!(
        json_files,
        entries.len() + 1,
        "one file per entry plus the index"
    );

    // No output file may name the third-party host.
    for entry in fs::read_dir(&out)
        .unwrap()
        .chain(fs::read_dir(&sets).unwrap())
    {
        let path = entry.unwrap().path();
        if path.is_file() {
            let text = fs::read_to_string(&path).unwrap();
            assert!(!text.contains("cdn.rebrickable.com"), "{}", path.display());
            assert!(
                !text.ends_with('\n'),
                "{} ends with a newline",
                path.display()
            );
        }
    }

    let set = read_json(&sets.join("4535-1.json"));
    let shape = Tree::load(&sets.join("4535-1.json"));
    assert_eq!(
        shape.keys(),
        [
            "setNum",
            "name",
            "year",
            "imgUrl",
            "dataVersion",
            "parts",
            "spares"
        ]
    );
    for p in shape
        .field("parts")
        .items()
        .iter()
        .chain(shape.field("spares").items())
    {
        assert_eq!(p.keys(), PART_KEYS);
    }
    assert_eq!(set["dataVersion"], "2026-11-28");
    assert!(set["imgUrl"].as_str().unwrap().starts_with("/img/"));
    for p in set["parts"]
        .as_array()
        .unwrap()
        .iter()
        .chain(set["spares"].as_array().unwrap())
    {
        assert!(p["sizeKey"].is_null());
        assert!(
            p["imgUrl"].is_null() || p["imgUrl"].as_str().unwrap().starts_with("/img/"),
            "{p}"
        );
        let hex = p["colorHex"].as_str().unwrap();
        assert!(hex.len() == 6 && hex == hex.to_ascii_uppercase(), "{hex}");
    }
    let order: Vec<(String, i64)> = set["parts"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| {
            (
                p["partNum"].as_str().unwrap().to_string(),
                p["colorId"].as_i64().unwrap(),
            )
        })
        .collect();
    let mut sorted = order.clone();
    sorted.sort();
    assert_eq!(order, sorted, "parts sorted by partNum, then colorId");
}

/// Own rows of one inventory id, read straight from the fixture CSV: the
/// non-spare rows merged by (part, colour).
fn own_rows(inventory_id: u64, spare: bool) -> BTreeMap<(String, i64), u64> {
    let mut reader = csv::Reader::from_path(fixture_dir().join("csv/inventory_parts.csv")).unwrap();
    let mut rows = BTreeMap::new();
    for record in reader.records() {
        let record = record.unwrap();
        // inventory_id,part_num,color_id,quantity,is_spare,img_url
        if record[0].parse::<u64>().unwrap() != inventory_id {
            continue;
        }
        if record[4].eq_ignore_ascii_case("true") != spare {
            continue;
        }
        *rows
            .entry((record[1].to_string(), record[2].parse::<i64>().unwrap()))
            .or_insert(0) += record[3].parse::<u64>().unwrap();
    }
    rows
}

fn as_rows(set: &Value, which: &str) -> BTreeMap<(String, i64), u64> {
    set[which]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| {
            (
                (
                    p["partNum"].as_str().unwrap().to_string(),
                    p["colorId"].as_i64().unwrap(),
                ),
                p["quantity"].as_u64().unwrap(),
            )
        })
        .collect()
}

#[test]
fn uses_highest_version() {
    let (_tmp, out) = built();
    let facts = facts();
    let fact = &facts["sets"]["9788325348397-1"];
    assert_eq!(fact["latestVersion"], 12);
    let inventory_id = fact["latestInventoryId"].as_u64().unwrap();

    let set = read_json(&out.join("sets/9788325348397-1.json"));
    // Version 12 has a lower inventory id than version 11 and sorts below "9" as text.
    let own = own_rows(inventory_id, false);
    assert!(!own.is_empty());
    for (key, quantity) in &own {
        assert_eq!(as_rows(&set, "parts").get(key), Some(quantity), "{key:?}");
    }
}

#[test]
fn null_image_for_part_without_url() {
    let (_tmp, out) = built();
    let raw = fs::read_to_string(out.join("sets/1403-1.json")).unwrap();
    assert!(raw.contains(r#""imgUrl":null"#), "{raw}");
    let set: Value = serde_json::from_str(&raw).unwrap();
    for p in set["parts"].as_array().unwrap() {
        if let Some(url) = p["imgUrl"].as_str() {
            assert!(
                url.starts_with("/img/") && url.len() > "/img/".len(),
                "{url}"
            );
        }
    }
    assert!(
        set["parts"]
            .as_array()
            .unwrap()
            .iter()
            .any(|p| p["imgUrl"].is_null())
    );
    assert_eq!(sum_quantity(&set["parts"]), 3);
}
