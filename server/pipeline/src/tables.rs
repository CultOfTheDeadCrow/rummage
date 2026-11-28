//! The set and inventory tables, loaded by column name through `csvio`.
//!
//! Every map is a `BTreeMap`, so iteration order never depends on hashing or on
//! the row order of the CSV files (the output must be byte-identical for the
//! same input).

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use crate::csvio::Table;
use crate::error::PipelineError;
use crate::inventory::ElementPick;

const SETS: &str = "sets.csv";
const INVENTORIES: &str = "inventories.csv";
const INVENTORY_PARTS: &str = "inventory_parts.csv";
const INVENTORY_MINIFIGS: &str = "inventory_minifigs.csv";
const INVENTORY_SETS: &str = "inventory_sets.csv";
const PARTS: &str = "parts.csv";
const ELEMENTS: &str = "elements.csv";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SetRow {
    pub set_num: String,
    pub name: String,
    pub year: i32,
    pub img_url: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InvPart {
    pub part_num: String,
    pub color_id: i32,
    pub quantity: u32,
    pub is_spare: bool,
}

/// A minifig or sub-set inside an inventory.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InvRef {
    pub target: String,
    pub quantity: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PartRow {
    pub name: String,
    pub category_id: u32,
}

#[derive(Debug, Default)]
pub struct Tables {
    /// `sets.csv` in file order (single minifigs are not in it, D-06).
    pub sets: Vec<SetRow>,
    /// Per set number (minifigs `fig-*` included): `(version, inventory id)`.
    pub inventories: BTreeMap<String, Vec<(u32, u32)>>,
    /// The set number of each inventory id.
    pub inv_set: BTreeMap<u32, String>,
    pub inv_parts: BTreeMap<u32, Vec<InvPart>>,
    pub inv_figs: BTreeMap<u32, Vec<InvRef>>,
    pub inv_subsets: BTreeMap<u32, Vec<InvRef>>,
    pub parts: BTreeMap<String, PartRow>,
    /// Only the winning element id per `(part_num, color_id)` (see `ElementPick`).
    pub elements: BTreeMap<(String, i32), String>,
    /// Global image map: the smallest non-empty `img_url` seen for each pair in
    /// any inventory, so a pair shown without a picture in one set still gets one.
    pub images: BTreeMap<(String, i32), String>,
}

/// Reads the seven tables. Returns the tables and the warnings to print.
pub fn load_tables(input: &Path) -> Result<(Tables, Vec<String>), PipelineError> {
    let mut t = Tables::default();
    let mut warnings = Vec::new();

    let mut seen_sets = BTreeSet::new();
    Table::open(input, SETS, &["set_num", "name", "year", "img_url"])?.for_each_row(|row| {
        let set_num = row.get(0).to_string();
        if !seen_sets.insert(set_num.clone()) {
            return Err(PipelineError::DuplicateKey {
                file: SETS.to_string(),
                key: set_num,
            });
        }
        t.sets.push(SetRow {
            set_num,
            name: row.get(1).to_string(),
            year: row.i32(2)?,
            img_url: row.get(3).to_string(),
        });
        Ok(())
    })?;

    Table::open(input, INVENTORIES, &["id", "version", "set_num"])?.for_each_row(|row| {
        let id = row.u32(0)?;
        let version = row.u32(1)?;
        let set_num = row.get(2).to_string();
        let versions = t.inventories.entry(set_num.clone()).or_default();
        if versions.iter().any(|(v, _)| *v == version) {
            return Err(PipelineError::DuplicateKey {
                file: INVENTORIES.to_string(),
                key: format!("set {set_num} version {version}"),
            });
        }
        versions.push((version, id));
        if t.inv_set.insert(id, set_num).is_some() {
            return Err(PipelineError::DuplicateKey {
                file: INVENTORIES.to_string(),
                key: format!("id {id}"),
            });
        }
        Ok(())
    })?;

    let mut conflicts: BTreeSet<(String, i32)> = BTreeSet::new();
    Table::open(
        input,
        INVENTORY_PARTS,
        &[
            "inventory_id",
            "part_num",
            "color_id",
            "quantity",
            "is_spare",
            "img_url",
        ],
    )?
    .for_each_row(|row| {
        let inv = row.u32(0)?;
        let part_num = row.get(1).to_string();
        let color_id = row.i32(2)?;
        let img = row.get(5);
        if !img.is_empty() {
            let key = (part_num.clone(), color_id);
            match t.images.get_mut(&key) {
                None => {
                    t.images.insert(key, img.to_string());
                }
                Some(cur) if cur.as_str() == img => {}
                Some(cur) => {
                    // Keep the smallest, so the pick does not depend on row order.
                    if img < cur.as_str() {
                        *cur = img.to_string();
                    }
                    conflicts.insert(key);
                }
            }
        }
        t.inv_parts.entry(inv).or_default().push(InvPart {
            part_num,
            color_id,
            quantity: row.u32(3)?,
            is_spare: row.bool(4)?,
        });
        Ok(())
    })?;
    if let Some((part, color)) = conflicts.iter().next() {
        warnings.push(format!(
            "{INVENTORY_PARTS}: {} part/colour pair(s) have more than one image URL; kept the smallest (first: {part} in colour {color})",
            conflicts.len()
        ));
    }

    Table::open(
        input,
        INVENTORY_MINIFIGS,
        &["inventory_id", "fig_num", "quantity"],
    )?
    .for_each_row(|row| {
        t.inv_figs.entry(row.u32(0)?).or_default().push(InvRef {
            target: row.get(1).to_string(),
            quantity: row.u32(2)?,
        });
        Ok(())
    })?;

    Table::open(
        input,
        INVENTORY_SETS,
        &["inventory_id", "set_num", "quantity"],
    )?
    .for_each_row(|row| {
        t.inv_subsets.entry(row.u32(0)?).or_default().push(InvRef {
            target: row.get(1).to_string(),
            quantity: row.u32(2)?,
        });
        Ok(())
    })?;

    Table::open(input, PARTS, &["part_num", "name", "part_cat_id"])?.for_each_row(|row| {
        let part_num = row.get(0).to_string();
        let part = PartRow {
            name: row.get(1).to_string(),
            category_id: row.u32(2)?,
        };
        if t.parts.insert(part_num.clone(), part).is_some() {
            return Err(PipelineError::DuplicateKey {
                file: PARTS.to_string(),
                key: part_num,
            });
        }
        Ok(())
    })?;

    let mut picks: BTreeMap<(String, i32), ElementPick> = BTreeMap::new();
    Table::open(input, ELEMENTS, &["element_id", "part_num", "color_id"])?.for_each_row(|row| {
        let key = (row.get(1).to_string(), row.i32(2)?);
        picks.entry(key).or_default().offer(row.get(0));
        Ok(())
    })?;
    let mut skipped = 0usize;
    let mut first_skipped: Option<String> = None;
    for (key, pick) in picks {
        skipped += pick.non_numeric;
        if first_skipped.is_none() {
            first_skipped = pick.first_non_numeric.clone();
        }
        if let Some(best) = pick.into_best() {
            t.elements.insert(key, best);
        }
    }
    if skipped > 0 {
        warnings.push(format!(
            "{ELEMENTS}: {skipped} non-numeric element id(s) skipped (first: {})",
            first_skipped.unwrap_or_default()
        ));
    }

    Ok((t, warnings))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    const SETS_CSV: &str = "set_num,name,year,theme_id,num_parts,img_url\r\n";

    /// A minimal folder of the seven tables, one row each unless replaced.
    fn folder(replace: &[(&str, &str)]) -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let mut files: BTreeMap<&str, String> = BTreeMap::from([
            ("sets.csv", format!("{SETS_CSV}1-1,One,2000,1,1,\r\n")),
            (
                "inventories.csv",
                "id,version,set_num\r\n10,1,1-1\r\n".to_string(),
            ),
            (
                "inventory_parts.csv",
                "inventory_id,part_num,color_id,quantity,is_spare,img_url\r\n10,3001,1,2,False,\r\n"
                    .to_string(),
            ),
            (
                "inventory_minifigs.csv",
                "inventory_id,fig_num,quantity\r\n10,fig-1,1\r\n".to_string(),
            ),
            (
                "inventory_sets.csv",
                "inventory_id,set_num,quantity\r\n10,2-1,1\r\n".to_string(),
            ),
            (
                "parts.csv",
                "part_num,name,part_cat_id,part_material\r\n3001,Brick 2 x 4,11,Plastic\r\n"
                    .to_string(),
            ),
            (
                "elements.csv",
                "element_id,part_num,color_id,design_id\r\n300101,3001,1,3001\r\n".to_string(),
            ),
        ]);
        for (name, text) in replace {
            files.insert(name, (*text).to_string());
        }
        for (name, text) in files {
            fs::write(dir.path().join(name), text).unwrap();
        }
        dir
    }

    #[test]
    fn loads_the_minimal_folder() {
        let dir = folder(&[]);
        let (t, warnings) = load_tables(dir.path()).unwrap();
        assert!(warnings.is_empty(), "{warnings:?}");
        assert_eq!(t.sets.len(), 1);
        assert_eq!(t.inventories["1-1"], vec![(1, 10)]);
        assert_eq!(t.inv_set[&10], "1-1");
        assert_eq!(t.parts["3001"].category_id, 11);
        assert_eq!(t.elements[&("3001".to_string(), 1)], "300101");
    }

    #[test]
    fn duplicate_version_fails() {
        let dir = folder(&[(
            "inventories.csv",
            "id,version,set_num\r\n10,1,1-1\r\n11,1,1-1\r\n",
        )]);
        let err = load_tables(dir.path()).unwrap_err();
        assert!(matches!(err, PipelineError::DuplicateKey { .. }), "{err}");
        let text = err.to_string();
        assert!(
            text.contains("inventories.csv") && text.contains("1-1") && text.contains("version 1"),
            "{text}"
        );
    }

    #[test]
    fn duplicate_set_in_sets_csv_fails() {
        let dir = folder(&[(
            "sets.csv",
            "set_num,name,year,theme_id,num_parts,img_url\r\n1-1,One,2000,1,1,\r\n1-1,Again,2001,1,1,\r\n",
        )]);
        let err = load_tables(dir.path()).unwrap_err();
        assert!(err.to_string().contains("sets.csv"), "{err}");
    }

    #[test]
    fn element_ids_pick_the_highest_number_and_warn_about_text() {
        let dir = folder(&[(
            "elements.csv",
            "element_id,part_num,color_id,design_id\r\n9,3001,1,3001\r\n12,3001,1,3001\r\nabc,3001,1,3001\r\n",
        )]);
        let (t, warnings) = load_tables(dir.path()).unwrap();
        assert_eq!(t.elements[&("3001".to_string(), 1)], "12");
        assert_eq!(warnings.len(), 1);
        assert!(
            warnings[0].contains("1 non-numeric element id(s) skipped (first: abc)"),
            "{warnings:?}"
        );
    }

    #[test]
    fn element_result_does_not_depend_on_row_order() {
        let a = folder(&[(
            "elements.csv",
            "element_id,part_num,color_id,design_id\r\n9,3001,1,3001\r\n12,3001,1,3001\r\n",
        )]);
        let b = folder(&[(
            "elements.csv",
            "element_id,part_num,color_id,design_id\r\n12,3001,1,3001\r\n9,3001,1,3001\r\n",
        )]);
        assert_eq!(
            load_tables(a.path()).unwrap().0.elements,
            load_tables(b.path()).unwrap().0.elements
        );
    }

    #[test]
    fn image_map_keeps_the_smallest_url_and_warns() {
        let dir = folder(&[(
            "inventory_parts.csv",
            "inventory_id,part_num,color_id,quantity,is_spare,img_url\r\n\
             10,3001,1,2,False,https://cdn.rebrickable.com/media/b.jpg\r\n\
             10,3001,1,1,True,\r\n\
             10,3001,1,1,False,https://cdn.rebrickable.com/media/a.jpg\r\n",
        )]);
        let (t, warnings) = load_tables(dir.path()).unwrap();
        assert_eq!(
            t.images[&("3001".to_string(), 1)],
            "https://cdn.rebrickable.com/media/a.jpg"
        );
        assert_eq!(warnings.len(), 1, "{warnings:?}");
        assert!(
            warnings[0].contains("more than one image URL"),
            "{warnings:?}"
        );
    }

    #[test]
    fn missing_column_is_named() {
        let dir = folder(&[("parts.csv", "part_num,name\r\n3001,Brick\r\n")]);
        let err = load_tables(dir.path()).unwrap_err();
        assert!(
            err.to_string()
                .contains("parts.csv: missing column `part_cat_id`"),
            "{err}"
        );
    }
}
