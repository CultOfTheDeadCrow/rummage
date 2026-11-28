//! Colours and the 14 colour families (PIPE-06).
//!
//! The family is the "pile" users sort by. The mapping from colour id to family
//! lives in the hand-maintained `color_families.toml`; every colour in
//! `colors.csv` must be covered, so a colour Rebrickable adds fails the run
//! instead of silently landing in no pile.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use serde::Deserialize;

use crate::csvio::Table;
use crate::error::PipelineError;

pub const DEFAULT_COLOR_FAMILIES: &str = include_str!("../data/color_families.toml");

/// File name used in error messages for the mapping.
pub const FAMILIES_FILE: &str = "color_families.toml";

const COLORS_FILE: &str = "colors.csv";

/// The spec's 14 families. Their display names are fixed; ids are the one-way contract.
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

/// Colours with `is_trans = True` map to the family with this name (D-04).
const TRANSPARENT_NAME: &str = "Transparent";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Color {
    pub id: i32,
    pub name: String,
    /// Six upper-case hex digits, no `#`.
    pub hex: String,
    pub is_trans: bool,
}

/// Reads `colors.csv` (columns `id`, `name`, `rgb`, `is_trans`) keyed by colour id.
pub fn load_colors(input: &Path) -> Result<BTreeMap<i32, Color>, PipelineError> {
    let mut table = Table::open(input, COLORS_FILE, &["id", "name", "rgb", "is_trans"])?;
    let mut colors = BTreeMap::new();
    table.for_each_row(|row| {
        let id = row.i32(0)?;
        let color = Color {
            id,
            name: row.get(1).to_string(),
            hex: row.hex6(2)?,
            is_trans: row.bool(3)?,
        };
        if colors.insert(id, color).is_some() {
            return Err(PipelineError::DuplicateKey {
                file: COLORS_FILE.to_string(),
                key: id.to_string(),
            });
        }
        Ok(())
    })?;
    Ok(colors)
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct FamilyFile {
    family: Vec<Family>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Family {
    pub id: String,
    pub name: String,
    pub sort_order: u32,
    pub swatch_hex: String,
    pub colors: Vec<i32>,
}

/// The 14 families in sortOrder, plus a lookup from colour id to family.
#[derive(Debug)]
pub struct FamilyMap {
    families: Vec<Family>,
    by_color: BTreeMap<i32, usize>,
    /// `(colour id, first family id, second family id)`, reported by `validate`
    /// because only there are the colour names known.
    duplicates: Vec<(i32, String, String)>,
    transparent: usize,
}

fn bad(msg: String) -> PipelineError {
    PipelineError::BadDataFile {
        file: FAMILIES_FILE.to_string(),
        msg,
    }
}

/// Lowercase ASCII words joined by single hyphens.
fn is_slug(s: &str) -> bool {
    !s.is_empty()
        && s.split('-')
            .all(|w| !w.is_empty() && w.bytes().all(|b| b.is_ascii_lowercase()))
}

impl FamilyMap {
    pub fn from_toml_str(text: &str) -> Result<FamilyMap, PipelineError> {
        let parsed: FamilyFile = toml::from_str(text).map_err(|e| bad(e.to_string()))?;
        let mut families = parsed.family;
        if families.len() != FAMILY_NAMES.len() {
            return Err(bad(format!(
                "expected exactly {} [[family]] tables, found {}",
                FAMILY_NAMES.len(),
                families.len()
            )));
        }

        let mut ids = BTreeSet::new();
        let mut names = BTreeSet::new();
        let mut orders = BTreeSet::new();
        for f in &mut families {
            if !is_slug(&f.id) {
                return Err(bad(format!(
                    "family id `{}` must be lowercase words joined by single hyphens",
                    f.id
                )));
            }
            if !ids.insert(f.id.clone()) {
                return Err(bad(format!("family id `{}` is used twice", f.id)));
            }
            if !FAMILY_NAMES.contains(&f.name.as_str()) {
                return Err(bad(format!(
                    "family `{}` has name `{}`, which is not one of the 14 family names",
                    f.id, f.name
                )));
            }
            if !names.insert(f.name.clone()) {
                return Err(bad(format!("family name `{}` is used twice", f.name)));
            }
            if !(1..=FAMILY_NAMES.len() as u32).contains(&f.sort_order) {
                return Err(bad(format!(
                    "family `{}` has sort_order {}, expected 1 to {}",
                    f.id,
                    f.sort_order,
                    FAMILY_NAMES.len()
                )));
            }
            if !orders.insert(f.sort_order) {
                return Err(bad(format!(
                    "sort_order {} is used by more than one family (seen again on `{}`)",
                    f.sort_order, f.id
                )));
            }
            if f.swatch_hex.len() != 6 || !f.swatch_hex.bytes().all(|b| b.is_ascii_hexdigit()) {
                return Err(bad(format!(
                    "family `{}` has swatch_hex `{}`, expected six hex digits",
                    f.id, f.swatch_hex
                )));
            }
            f.swatch_hex.make_ascii_uppercase();
        }
        families.sort_by_key(|f| f.sort_order);

        let transparent = families
            .iter()
            .position(|f| f.name == TRANSPARENT_NAME)
            .ok_or_else(|| bad(format!("no family is named `{TRANSPARENT_NAME}`")))?;

        let mut by_color: BTreeMap<i32, usize> = BTreeMap::new();
        let mut duplicates = Vec::new();
        for (i, f) in families.iter().enumerate() {
            for &id in &f.colors {
                match by_color.get(&id) {
                    Some(&first) => {
                        duplicates.push((id, families[first].id.clone(), f.id.clone()));
                    }
                    None => {
                        by_color.insert(id, i);
                    }
                }
            }
        }
        duplicates.sort();

        Ok(FamilyMap {
            families,
            by_color,
            duplicates,
            transparent,
        })
    }

    /// Checks the mapping against the colours in `colors.csv`. Returns warnings;
    /// every real problem is an error, so the run stops before anything is written.
    pub fn validate(&self, colors: &BTreeMap<i32, Color>) -> Result<Vec<String>, PipelineError> {
        let name_of = |id: i32| {
            colors
                .get(&id)
                .map_or_else(|| "(not in colors.csv)".to_string(), |c| c.name.clone())
        };

        if let Some((id, first, second)) = self.duplicates.first() {
            return Err(PipelineError::ColourInTwoFamilies {
                id: *id,
                name: name_of(*id),
                first: first.clone(),
                second: second.clone(),
            });
        }

        for color in colors.values().filter(|c| c.is_trans) {
            // No let chain: they need Rust 1.88, and rust-version says 1.85.
            if let Some(&i) = self.by_color.get(&color.id) {
                if i != self.transparent {
                    return Err(PipelineError::TransInWrongFamily {
                        id: color.id,
                        name: color.name.clone(),
                        family: self.families[i].id.clone(),
                    });
                }
            }
        }

        let unmapped: Vec<String> = colors
            .values()
            .filter(|c| !c.is_trans && !self.by_color.contains_key(&c.id))
            .map(|c| format!("{} \"{}\"", c.id, c.name))
            .collect();
        if !unmapped.is_empty() {
            return Err(PipelineError::UnmappedColours {
                count: unmapped.len(),
                list: unmapped.join(", "),
            });
        }

        Ok(self
            .by_color
            .keys()
            .filter(|id| !colors.contains_key(id))
            .map(|id| format!("{FAMILIES_FILE}: colour {id} is not in {COLORS_FILE}"))
            .collect())
    }

    /// The family a colour belongs to. Only valid after `validate` succeeded for
    /// the colour's table, which guarantees every colour is mapped.
    pub fn family_of(&self, color: &Color) -> &Family {
        if color.is_trans {
            return &self.families[self.transparent];
        }
        let i = self
            .by_color
            .get(&color.id)
            .expect("validate() guarantees every colour is mapped");
        &self.families[*i]
    }

    pub fn family_id(&self, color: &Color) -> &str {
        &self.family_of(color).id
    }

    /// The 14 families sorted by sort_order.
    pub fn families(&self) -> &[Family] {
        &self.families
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// id, name, sort order of the 14 families used in the small in-test files.
    const TEST_FAMILIES: [(&str, &str); 14] = [
        ("reds", "Reds"),
        ("oranges", "Oranges"),
        ("yellows-tans", "Yellows and tans"),
        ("greens", "Greens"),
        ("blues", "Blues"),
        ("purples-pinks", "Purples and pinks"),
        ("browns", "Browns"),
        ("whites", "Whites"),
        ("light-grays", "Light grays"),
        ("dark-grays", "Dark grays"),
        ("blacks", "Blacks"),
        ("transparent", "Transparent"),
        ("metallic-special", "Metallic and special"),
        ("no-color", "No color"),
    ];

    /// 14 families; `listed` puts colour ids into the family at that index.
    fn toml_with(listed: &[(usize, &[i32])]) -> String {
        let mut text = String::new();
        for (i, (id, name)) in TEST_FAMILIES.iter().enumerate() {
            let colors: Vec<String> = listed
                .iter()
                .filter(|(f, _)| *f == i)
                .flat_map(|(_, ids)| ids.iter().map(|c| c.to_string()))
                .collect();
            text.push_str(&format!(
                "[[family]]\nid = \"{id}\"\nname = \"{name}\"\nsort_order = {}\nswatch_hex = \"aabbcc\"\ncolors = [{}]\n\n",
                i + 1,
                colors.join(", ")
            ));
        }
        text
    }

    fn color(id: i32, name: &str, is_trans: bool) -> Color {
        Color {
            id,
            name: name.to_string(),
            hex: "AABBCC".to_string(),
            is_trans,
        }
    }

    fn colors(list: &[Color]) -> BTreeMap<i32, Color> {
        list.iter().map(|c| (c.id, c.clone())).collect()
    }

    /// red 4 (Reds), blue 1 (Blues), trans-clear 47.
    fn small_colors() -> BTreeMap<i32, Color> {
        colors(&[
            color(1, "Blue", false),
            color(4, "Red", false),
            color(47, "Trans-Clear", true),
        ])
    }

    fn small_map() -> FamilyMap {
        FamilyMap::from_toml_str(&toml_with(&[(0, &[4]), (4, &[1])])).unwrap()
    }

    #[test]
    fn unmapped_colours_are_all_listed() {
        let mut all = small_colors();
        all.insert(99998, color(99998, "Brand New Blue", false));
        all.insert(99999, color(99999, "Test Unmapped Colour", false));
        let err = small_map().validate(&all).unwrap_err();
        assert!(matches!(
            err,
            PipelineError::UnmappedColours { count: 2, .. }
        ));
        assert_eq!(
            err.to_string(),
            "color_families.toml: 2 colour(s) from colors.csv not mapped to any family: \
             99998 \"Brand New Blue\", 99999 \"Test Unmapped Colour\""
        );
    }

    #[test]
    fn colour_in_two_families_fails() {
        let map = FamilyMap::from_toml_str(&toml_with(&[(0, &[4]), (4, &[4, 1])])).unwrap();
        let err = map.validate(&small_colors()).unwrap_err();
        assert!(matches!(
            err,
            PipelineError::ColourInTwoFamilies { id: 4, .. }
        ));
        let msg = err.to_string();
        assert!(msg.contains("colour 4 \"Red\""), "{msg}");
        assert!(msg.contains("`reds`") && msg.contains("`blues`"), "{msg}");
    }

    #[test]
    fn trans_colour_in_other_family_fails() {
        let map =
            FamilyMap::from_toml_str(&toml_with(&[(0, &[4]), (4, &[1]), (8, &[47])])).unwrap();
        let err = map.validate(&small_colors()).unwrap_err();
        assert!(matches!(
            err,
            PipelineError::TransInWrongFamily { id: 47, .. }
        ));
        let msg = err.to_string();
        assert!(msg.contains("47 \"Trans-Clear\""), "{msg}");
        assert!(msg.contains("`light-grays`"), "{msg}");
    }

    #[test]
    fn trans_colour_maps_to_transparent_automatically() {
        let map = small_map();
        let all = small_colors();
        assert!(map.validate(&all).unwrap().is_empty());
        assert_eq!(map.family_id(&all[&47]), "transparent");
        assert_eq!(map.family_id(&all[&4]), "reds");
        assert_eq!(map.family_id(&all[&1]), "blues");
    }

    #[test]
    fn trans_colour_listed_under_transparent_is_fine() {
        let map =
            FamilyMap::from_toml_str(&toml_with(&[(0, &[4]), (4, &[1]), (11, &[47])])).unwrap();
        assert!(map.validate(&small_colors()).unwrap().is_empty());
    }

    #[test]
    fn duplicate_sort_order_fails() {
        let text = toml_with(&[]).replacen("sort_order = 2", "sort_order = 1", 1);
        let err = FamilyMap::from_toml_str(&text).unwrap_err();
        assert!(
            err.to_string()
                .contains("sort_order 1 is used by more than one family"),
            "{err}"
        );
    }

    #[test]
    fn sort_order_out_of_range_fails() {
        let text = toml_with(&[]).replacen("sort_order = 14", "sort_order = 15", 1);
        assert!(FamilyMap::from_toml_str(&text).is_err());
    }

    #[test]
    fn wrong_family_count_fails() {
        let text = toml_with(&[]);
        let cut = text.rfind("[[family]]").unwrap();
        let err = FamilyMap::from_toml_str(&text[..cut]).unwrap_err();
        assert!(err.to_string().contains("found 13"), "{err}");
    }

    #[test]
    fn unknown_family_name_fails() {
        let text = toml_with(&[]).replacen("name = \"Reds\"", "name = \"Crimsons\"", 1);
        let err = FamilyMap::from_toml_str(&text).unwrap_err();
        assert!(err.to_string().contains("Crimsons"), "{err}");
    }

    #[test]
    fn bad_swatch_hex_fails() {
        for bad_hex in ["xyzxyz", "abc", "#aabbcc", "aabbccdd"] {
            let text = toml_with(&[]).replacen("aabbcc", bad_hex, 1);
            let err = FamilyMap::from_toml_str(&text).unwrap_err();
            assert!(err.to_string().contains("swatch_hex"), "{bad_hex}: {err}");
        }
    }

    #[test]
    fn bad_family_id_fails() {
        for bad_id in ["Reds", "red_s", "reds-", "-reds", "re--ds", "reds2", ""] {
            let text = toml_with(&[]).replacen("id = \"reds\"", &format!("id = \"{bad_id}\""), 1);
            assert!(
                FamilyMap::from_toml_str(&text).is_err(),
                "{bad_id:?} should be rejected"
            );
        }
    }

    #[test]
    fn unknown_key_in_family_fails() {
        let text = toml_with(&[]).replacen("sort_order = 1\n", "sort_order = 1\nextra = 1\n", 1);
        assert!(FamilyMap::from_toml_str(&text).is_err());
    }

    #[test]
    fn toml_colour_missing_from_csv_warns() {
        let map =
            FamilyMap::from_toml_str(&toml_with(&[(0, &[4]), (4, &[1]), (6, &[777])])).unwrap();
        let warnings = map.validate(&small_colors()).unwrap();
        assert_eq!(
            warnings,
            vec!["color_families.toml: colour 777 is not in colors.csv".to_string()]
        );
    }

    #[test]
    fn swatch_is_uppercased_and_families_are_sorted() {
        let map = small_map();
        let sorted: Vec<u32> = map.families().iter().map(|f| f.sort_order).collect();
        assert_eq!(sorted, (1..=14).collect::<Vec<u32>>());
        assert!(map.families().iter().all(|f| f.swatch_hex == "AABBCC"));
    }

    #[test]
    fn families_are_sorted_even_when_the_file_is_not() {
        // Swap the first and last families' orders.
        let text = toml_with(&[(0, &[4]), (4, &[1])])
            .replacen("sort_order = 1\n", "sort_order = 100\n", 1)
            .replacen("sort_order = 14\n", "sort_order = 1\n", 1)
            .replacen("sort_order = 100\n", "sort_order = 14\n", 1);
        let map = FamilyMap::from_toml_str(&text).unwrap();
        assert_eq!(map.families()[0].id, "no-color");
        assert_eq!(map.families()[13].id, "reds");
    }

    fn write_colors(
        content: &str,
    ) -> (
        tempfile::TempDir,
        Result<BTreeMap<i32, Color>, PipelineError>,
    ) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("colors.csv"), content).unwrap();
        let loaded = load_colors(dir.path());
        (dir, loaded)
    }

    #[test]
    fn rgb_is_uppercased() {
        let (_dir, loaded) = write_colors(
            "id,name,rgb,is_trans,num_parts,num_sets,y1,y2\r\n\
             1014,Modulex Light Bluish Gray,AfB5C7,False,0,0,1,1\r\n\
             1105,HO Azure,1591cb,False,0,0,1,1\r\n",
        );
        let loaded = loaded.unwrap();
        assert_eq!(loaded[&1014].hex, "AFB5C7");
        assert_eq!(loaded[&1105].hex, "1591CB");
    }

    #[test]
    fn bad_rgb_bool_and_duplicate_id_are_named() {
        let (_d1, r1) = write_colors("id,name,rgb,is_trans\r\n1,Blue,#0055BF,False\r\n");
        let msg = r1.unwrap_err().to_string();
        assert!(
            msg.contains("colors.csv line 2") && msg.contains("`rgb`") && msg.contains("#0055BF"),
            "{msg}"
        );

        let (_d2, r2) = write_colors("id,name,rgb,is_trans\r\n1,Blue,0055BF,Maybe\r\n");
        assert!(r2.unwrap_err().to_string().contains("`is_trans`"));

        let (_d3, r3) =
            write_colors("id,name,rgb,is_trans\r\n1,Blue,0055BF,False\r\n1,Blue,0055BF,False\r\n");
        assert!(matches!(
            r3.unwrap_err(),
            PipelineError::DuplicateKey { .. }
        ));
    }

    fn fixture_colors() -> BTreeMap<i32, Color> {
        load_colors(&Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/csv")).unwrap()
    }

    #[test]
    fn real_mapping_covers_every_fixture_colour() {
        let map = FamilyMap::from_toml_str(DEFAULT_COLOR_FAMILIES).unwrap();
        let warnings = map.validate(&fixture_colors()).unwrap();
        assert!(warnings.is_empty(), "{warnings:?}");
    }

    fn family_name_of(map: &FamilyMap, colors: &BTreeMap<i32, Color>, id: i32) -> String {
        map.family_of(&colors[&id]).name.clone()
    }

    #[test]
    fn locked_rule_placements() {
        let map = FamilyMap::from_toml_str(DEFAULT_COLOR_FAMILIES).unwrap();
        let colors = fixture_colors();
        let expect: &[(&[i32], &str)] = &[
            (&[19], "Yellows and tans"),
            (&[28, 84, 92, 1067], "Browns"),
            (&[378], "Greens"),
            (&[379], "Blues"),
            (&[335], "Reds"),
            (&[373], "Purples and pinks"),
            (&[137, 297, 383, 179, 21], "Metallic and special"),
            (&[47, 294, 117], "Transparent"),
            (&[-1, 9999], "No color"),
        ];
        for (ids, family) in expect {
            for id in *ids {
                assert_eq!(&family_name_of(&map, &colors, *id), family, "colour {id}");
            }
        }
    }

    #[test]
    fn confirmed_borderline_placements() {
        // The 101 borderline colours of color_families.review.md, as confirmed
        // by the user on 2026-11-28 ("borderline: approve", no moves).
        let map = FamilyMap::from_toml_str(DEFAULT_COLOR_FAMILIES).unwrap();
        let colors = fixture_colors();
        let expect: &[(&[i32], &str)] = &[
            (&[-1, 9999], "No color"),
            (
                &[
                    19, 78, 1022, 1080, 1089, 1121, 1133, 1029, 1076, 68, 1066, 1122, 1145, 1117,
                    1120,
                ],
                "Yellows and tans",
            ),
            (
                &[28, 84, 92, 1067, 308, 450, 484, 1019, 1020, 1021, 1081],
                "Browns",
            ),
            (&[335, 216, 12, 1024, 1130], "Reds"),
            (&[373, 85, 1037, 1093, 1101, 100, 1050], "Purples and pinks"),
            (
                &[
                    378, 1114, 1132, 27, 115, 120, 158, 326, 1079, 1112, 1129, 1141, 1142,
                ],
                "Greens",
            ),
            (
                &[
                    379, 1131, 3, 11, 118, 322, 323, 1032, 1033, 1090, 1104, 1108, 1115, 1118, 20,
                    23, 110, 112, 1001, 1147, 1106,
                ],
                "Blues",
            ),
            (
                &[21, 135, 137, 150, 179, 183, 297, 383, 1000, 1143],
                "Metallic and special",
            ),
            (&[79, 1013, 1039], "Whites"),
            (&[117, 294], "Transparent"),
            (&[151, 503], "Light grays"),
            (&[1018], "Blacks"),
            (
                &[125, 366, 1012, 1064, 1068, 1091, 1116, 1136, 1140],
                "Oranges",
            ),
        ];
        let mut checked = 0;
        for (ids, family) in expect {
            for id in *ids {
                assert_eq!(&family_name_of(&map, &colors, *id), family, "colour {id}");
                checked += 1;
            }
        }
        assert_eq!(checked, 101);
    }

    #[test]
    fn every_transparent_fixture_colour_is_transparent() {
        let map = FamilyMap::from_toml_str(DEFAULT_COLOR_FAMILIES).unwrap();
        let colors = fixture_colors();
        let trans: Vec<&Color> = colors.values().filter(|c| c.is_trans).collect();
        assert_eq!(trans.len(), 46);
        assert!(trans.iter().all(|c| map.family_id(c) == "transparent"));
    }
}
