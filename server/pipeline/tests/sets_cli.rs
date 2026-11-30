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
        assert!(p["sizeKey"].is_null() || p["sizeKey"].is_number(), "{p}");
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
    // Version 12 has a lower inventory id than version 11 and sorts below "9" as text.
    assert_eq!(fact["latestVersion"], 12);
    let inventory_id = fact["latestInventoryId"].as_u64().unwrap();

    let set = read_json(&out.join("sets/9788325348397-1.json"));
    let own = own_rows(inventory_id, false);
    assert!(!own.is_empty());
    let built_rows = as_rows(&set, "parts");
    for (key, quantity) in &own {
        // The set's own rows of version 12 are in the file; its minifig adds more.
        assert!(
            built_rows.get(key).is_some_and(|q| q >= quantity),
            "{key:?}"
        );
    }
    assert_eq!(
        sum_quantity(&set["parts"]),
        fact["nonSpareTotal"].as_u64().unwrap(),
        "version 12 with its minifig expanded"
    );
}

#[test]
fn totals_match_fixture_facts() {
    let (_tmp, out) = built();
    let sets = out.join("sets");
    let index: BTreeMap<String, Value> = read_json(&sets.join("index.json"))
        .as_array()
        .unwrap()
        .iter()
        .map(|e| (e["setNum"].as_str().unwrap().to_string(), e.clone()))
        .collect();
    let facts = facts();
    let sets_facts = facts["sets"].as_object().unwrap();
    assert!(sets_facts.len() >= 12);
    for (set_num, fact) in sets_facts {
        let file = sets.join(format!("{set_num}.json"));
        let listed = fact["listed"].as_bool().unwrap();
        assert_eq!(
            index.contains_key(set_num),
            listed,
            "{set_num}: index entry"
        );
        assert_eq!(file.is_file(), listed, "{set_num}: set file");
        if !listed {
            continue;
        }
        let set = read_json(&file);
        let non_spare = fact["nonSpareTotal"].as_u64().unwrap();
        assert_eq!(sum_quantity(&set["parts"]), non_spare, "{set_num}: parts");
        assert_eq!(
            sum_quantity(&set["spares"]),
            fact["spareTotal"].as_u64().unwrap(),
            "{set_num}: spares"
        );
        assert_eq!(
            index[set_num]["numParts"].as_u64().unwrap(),
            non_spare,
            "{set_num}: numParts"
        );
        assert_eq!(
            set["parts"].as_array().unwrap().len() as u64,
            fact["distinctParts"].as_u64().unwrap(),
            "{set_num}: distinct parts"
        );
        assert_eq!(
            set["spares"].as_array().unwrap().len() as u64,
            fact["distinctSpares"].as_u64().unwrap(),
            "{set_num}: distinct spares"
        );
    }
    // The three golden sets from the plan, and the sets the oracle marks listed, are all there.
    for golden in ["4535-1", "9788325348397-1", "65415-1"] {
        assert!(index.contains_key(golden), "{golden} must be listed");
    }
    assert_eq!(index["4535-1"]["numParts"], 770);
    assert_eq!(index["65415-1"]["numParts"], 54);
}

#[test]
fn no_fig_files() {
    let (_tmp, out) = built();
    let names: Vec<String> = fs::read_dir(out.join("sets"))
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert!(names.iter().all(|n| !n.starts_with("fig-")), "{names:?}");
    let index = read_json(&out.join("sets/index.json"));
    assert!(
        index
            .as_array()
            .unwrap()
            .iter()
            .all(|e| !e["setNum"].as_str().unwrap().starts_with("fig-"))
    );
}

#[test]
fn empty_set_not_listed() {
    let (_tmp, out) = built();
    assert!(!out.join("sets/022-2.json").exists());
    let index = read_json(&out.join("sets/index.json"));
    assert!(
        index
            .as_array()
            .unwrap()
            .iter()
            .all(|e| e["setNum"] != "022-2")
    );
}

/// Copies the fixture, lets `edit` change it, and runs the build; returns the
/// output of the run and the folder it wrote to (which may not exist).
fn build_edited(edit: impl FnOnce(&Path)) -> (tempfile::TempDir, Output, PathBuf) {
    let tmp = tempfile::tempdir().unwrap();
    let input = tmp.path().join("in");
    copy_fixture(&input);
    edit(&input);
    let output = tmp.path().join("out/v1");
    let result = run_build(&input, &output);
    (tmp, result, output)
}

fn replace_in(file: &Path, from: &str, to: &str) {
    let text = fs::read_to_string(file).unwrap();
    assert!(text.contains(from), "{from} not in {}", file.display());
    fs::write(file, text.replace(from, to)).unwrap();
}

#[test]
fn unsafe_set_number_fails_before_writing() {
    let (_tmp, result, output) = build_edited(|input| {
        replace_in(&input.join("sets.csv"), "1403-1,", "../1403-1,");
        replace_in(&input.join("inventories.csv"), ",1403-1", ",../1403-1");
    });
    assert_eq!(result.status.code(), Some(1));
    let stderr = String::from_utf8_lossy(&result.stderr);
    assert!(stderr.contains("../1403-1"), "{stderr}");
    assert!(!output.exists(), "nothing may be written");
}

#[test]
fn dangling_minifig_skips_the_set_naming_set_and_key() {
    // Decision A4 made this a hard error; since 2026-11-30 a dump fetched
    // mid-regeneration must not stop the nightly, so the set is skipped with a
    // warning instead and every other set is still written.
    let (_tmp, result, output) = build_edited(|input| {
        // Drop the inventory of one minifig that 4535-1 reaches.
        let path = input.join("inventories.csv");
        let text = fs::read_to_string(&path).unwrap();
        let kept: Vec<&str> = text
            .lines()
            .filter(|l| !l.ends_with(",fig-000253"))
            .collect();
        assert!(kept.len() < text.lines().count());
        fs::write(&path, kept.join("\r\n") + "\r\n").unwrap();
    });
    let stderr = String::from_utf8_lossy(&result.stderr);
    assert_eq!(result.status.code(), Some(0), "{stderr}");
    assert!(
        stderr.contains("warning: skipped: set 4186875-1") && stderr.contains("fig-000253"),
        "{stderr}"
    );
    assert!(!output.join("sets/4186875-1.json").exists());
    assert!(output.join("sets/1403-1.json").exists());
}

#[test]
fn foreign_image_host_fails_the_run() {
    let (_tmp, result, output) = build_edited(|input| {
        replace_in(
            &input.join("sets.csv"),
            "https://cdn.rebrickable.com/media/sets/1403-1.jpg",
            "https://example.com/1403-1.jpg",
        );
    });
    assert_eq!(result.status.code(), Some(1));
    let stderr = String::from_utf8_lossy(&result.stderr);
    assert!(
        stderr.contains("https://example.com/1403-1.jpg"),
        "{stderr}"
    );
    assert!(!output.exists());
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
