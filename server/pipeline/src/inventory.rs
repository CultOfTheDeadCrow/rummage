//! Inventory rules (PIPE-02 to PIPE-05): which inventory a set uses, the merged
//! part rows, spares kept apart, and the element id chosen for a part and colour.
//!
//! Everything here is pure: tables in, maps out. Output order comes from
//! `BTreeMap` keys, never from the row order of the CSV files.

use std::collections::BTreeMap;

use crate::error::PipelineError;
use crate::tables::Tables;

/// The inventory id of a set's highest version (PIPE-02). Versions are compared
/// as numbers: version 12 beats 9, and the inventory id plays no part.
pub fn latest_inventory(t: &Tables, set_num: &str) -> Option<u32> {
    t.inventories
        .get(set_num)?
        .iter()
        .max_by_key(|(version, _)| *version)
        .map(|(_, id)| *id)
}

/// Picks one element id among those of a part and colour (PIPE-05): the highest
/// number, and for equal numbers the smaller text (`"007"` beats `"7"`). Ids
/// that are not plain digits are skipped and counted (decision A4).
#[derive(Debug, Default)]
pub struct ElementPick {
    best: Option<(u64, String)>,
    pub non_numeric: usize,
    /// The smallest skipped id, for the warning (smallest, so the text does not
    /// depend on row order).
    pub first_non_numeric: Option<String>,
}

impl ElementPick {
    pub fn offer(&mut self, id: &str) {
        let numeric = !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit());
        let value = if numeric {
            id.parse::<u64>().ok()
        } else {
            None
        };
        let Some(value) = value else {
            self.non_numeric += 1;
            if self.first_non_numeric.as_deref().is_none_or(|f| id < f) {
                self.first_non_numeric = Some(id.to_string());
            }
            return;
        };
        let better = match &self.best {
            None => true,
            Some((cur, text)) => value > *cur || (value == *cur && id < text.as_str()),
        };
        if better {
            self.best = Some((value, id.to_string()));
        }
    }

    pub fn into_best(self) -> Option<String> {
        self.best.map(|(_, id)| id)
    }
}

/// The element id for a list of candidates, plus how many were skipped as non-numeric.
pub fn pick_element<'a>(ids: impl Iterator<Item = &'a str>) -> (Option<String>, usize) {
    let mut pick = ElementPick::default();
    for id in ids {
        pick.offer(id);
    }
    let skipped = pick.non_numeric;
    (pick.into_best(), skipped)
}

/// The merged rows of one set: `(part_num, color_id)` to quantity. Spares are
/// a separate map and are never merged into `parts`, even for the same key.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Expanded {
    pub parts: BTreeMap<(String, i32), u32>,
    pub spares: BTreeMap<(String, i32), u32>,
}

impl Expanded {
    pub fn parts_total(&self) -> u64 {
        self.parts.values().map(|q| u64::from(*q)).sum()
    }

    pub fn spares_total(&self) -> u64 {
        self.spares.values().map(|q| u64::from(*q)).sum()
    }
}

fn overflow(set: &str) -> PipelineError {
    PipelineError::QuantityOverflow {
        set: set.to_string(),
    }
}

/// Adds the part rows of one inventory, each times `mult`, to `out`.
fn add_own_rows(
    t: &Tables,
    root: &str,
    inv: u32,
    mult: u32,
    out: &mut Expanded,
) -> Result<(), PipelineError> {
    for row in t.inv_parts.get(&inv).into_iter().flatten() {
        let quantity = row
            .quantity
            .checked_mul(mult)
            .ok_or_else(|| overflow(root))?;
        if quantity == 0 {
            continue;
        }
        let map = if row.is_spare {
            &mut out.spares
        } else {
            &mut out.parts
        };
        let slot = map.entry((row.part_num.clone(), row.color_id)).or_insert(0);
        *slot = slot.checked_add(quantity).ok_or_else(|| overflow(root))?;
    }
    Ok(())
}

/// The merged part rows of a set's highest inventory. A set without any
/// inventory gives an empty result, not an error (D-05).
pub fn expand(t: &Tables, set_num: &str) -> Result<Expanded, PipelineError> {
    let mut out = Expanded::default();
    if let Some(inv) = latest_inventory(t, set_num) {
        add_own_rows(t, set_num, inv, 1, &mut out)?;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tables::InvPart;

    fn part(num: &str, color: i32, quantity: u32, is_spare: bool) -> InvPart {
        InvPart {
            part_num: num.to_string(),
            color_id: color,
            quantity,
            is_spare,
        }
    }

    /// A set with the given versions `(version, inventory id)`.
    fn with_versions(set: &str, versions: &[(u32, u32)]) -> Tables {
        let mut t = Tables::default();
        t.inventories.insert(set.to_string(), versions.to_vec());
        for (_, id) in versions {
            t.inv_set.insert(*id, set.to_string());
        }
        t
    }

    #[test]
    fn version_is_numeric() {
        // The id of version 12 is lower than the id of version 11, and "9" > "12" as text.
        let t = with_versions(
            "9788325348397-1",
            &[
                (1, 100),
                (2, 101),
                (9, 109),
                (10, 110),
                (11, 369_260),
                (12, 369_259),
            ],
        );
        assert_eq!(latest_inventory(&t, "9788325348397-1"), Some(369_259));
    }

    #[test]
    fn version_two_only() {
        let t = with_versions("1-1", &[(2, 77)]);
        assert_eq!(latest_inventory(&t, "1-1"), Some(77));
    }

    #[test]
    fn no_inventory_is_none() {
        let t = Tables::default();
        assert_eq!(latest_inventory(&t, "1-1"), None);
        assert_eq!(expand(&t, "1-1").unwrap(), Expanded::default());
    }

    #[test]
    fn duplicate_version_fails() {
        let dir = tempfile::tempdir().unwrap();
        for (name, text) in [
            ("sets.csv", "set_num,name,year,img_url\r\n1-1,One,2000,\r\n"),
            (
                "inventories.csv",
                "id,version,set_num\r\n10,3,1-1\r\n11,3,1-1\r\n",
            ),
            (
                "inventory_parts.csv",
                "inventory_id,part_num,color_id,quantity,is_spare,img_url\r\n10,3001,1,1,False,\r\n",
            ),
            (
                "inventory_minifigs.csv",
                "inventory_id,fig_num,quantity\r\n10,fig-1,1\r\n",
            ),
            (
                "inventory_sets.csv",
                "inventory_id,set_num,quantity\r\n10,2-1,1\r\n",
            ),
            (
                "parts.csv",
                "part_num,name,part_cat_id\r\n3001,Brick,11\r\n",
            ),
            (
                "elements.csv",
                "element_id,part_num,color_id\r\n1,3001,1\r\n",
            ),
        ] {
            std::fs::write(dir.path().join(name), text).unwrap();
        }
        let err = crate::tables::load_tables(dir.path()).unwrap_err();
        let text = err.to_string();
        assert!(
            text.contains("1-1") && text.contains("version 3") && text.contains("inventories.csv"),
            "{text}"
        );
    }

    #[test]
    fn merge_sums_duplicate_rows() {
        let mut t = with_versions("1-1", &[(1, 10)]);
        t.inv_parts.insert(
            10,
            vec![
                part("3001", 1, 2, false),
                part("3001", 1, 3, false),
                part("3001", 5, 1, false),
            ],
        );
        let e = expand(&t, "1-1").unwrap();
        assert_eq!(e.parts[&("3001".to_string(), 1)], 5);
        assert_eq!(e.parts[&("3001".to_string(), 5)], 1);
        assert_eq!(e.parts.len(), 2);
    }

    #[test]
    fn spare_and_nonspare_same_key_stay_apart() {
        let mut t = with_versions("1-1", &[(1, 10)]);
        t.inv_parts.insert(
            10,
            vec![part("3001", 1, 4, false), part("3001", 1, 1, true)],
        );
        let e = expand(&t, "1-1").unwrap();
        assert_eq!(e.parts[&("3001".to_string(), 1)], 4);
        assert_eq!(e.spares[&("3001".to_string(), 1)], 1);
    }

    #[test]
    fn rows_come_out_sorted_whatever_the_input_order() {
        let mut t = with_versions("1-1", &[(1, 10)]);
        t.inv_parts.insert(
            10,
            vec![
                part("b", 2, 1, false),
                part("a", 9, 1, false),
                part("a", 3, 1, false),
                part("B", 1, 1, false),
            ],
        );
        let keys: Vec<_> = expand(&t, "1-1").unwrap().parts.into_keys().collect();
        let expected = vec![
            ("B".to_string(), 1),
            ("a".to_string(), 3),
            ("a".to_string(), 9),
            ("b".to_string(), 2),
        ];
        assert_eq!(keys, expected, "byte order: upper case before lower case");
    }

    #[test]
    fn element_highest_numeric_wins() {
        assert_eq!(
            pick_element(["9", "12"].into_iter()),
            (Some("12".to_string()), 0)
        );
        assert_eq!(
            pick_element(["007", "7"].into_iter()),
            (Some("007".to_string()), 0)
        );
    }

    #[test]
    fn element_none_when_absent() {
        assert_eq!(pick_element(std::iter::empty()), (None, 0));
    }

    #[test]
    fn element_order_independent() {
        let ids = ["6166107", "300101", "6166108", "x1", "6166108", "007"];
        let forward = pick_element(ids.into_iter());
        let mut reversed = ids;
        reversed.reverse();
        assert_eq!(forward, pick_element(reversed.into_iter()));
        assert_eq!(forward, (Some("6166108".to_string()), 1));
    }

    #[test]
    fn non_numeric_ids_are_counted_not_chosen() {
        assert_eq!(pick_element(["abc", "-5", ""].into_iter()), (None, 3));
    }
}
