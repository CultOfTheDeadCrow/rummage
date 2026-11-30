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

fn set_of(t: &Tables, inv: u32) -> String {
    t.inv_set
        .get(&inv)
        .cloned()
        .unwrap_or_else(|| format!("inventory {inv}"))
}

/// Adds inventory `inv` times `mult` and everything it reaches. `path` holds
/// the inventories being expanded right now, so meeting one again is a cycle;
/// the same sub-set reached twice by different routes is not.
fn expand_inv(
    t: &Tables,
    root: &str,
    inv: u32,
    mult: u32,
    out: &mut Expanded,
    path: &mut Vec<u32>,
) -> Result<(), PipelineError> {
    if path.contains(&inv) {
        let names: Vec<String> = path
            .iter()
            .chain(std::iter::once(&inv))
            .map(|id| set_of(t, *id))
            .collect();
        return Err(PipelineError::InventoryCycle {
            set: root.to_string(),
            path: names.join(" -> "),
        });
    }
    path.push(inv);
    add_own_rows(t, root, inv, mult, out)?;
    // Minifigs, then sub-sets; both multiply by their quantity. Spare rows found
    // inside them fold into the set's spares (decision A3).
    for refs in [t.inv_figs.get(&inv), t.inv_subsets.get(&inv)] {
        for r in refs.into_iter().flatten() {
            let child = latest_inventory(t, &r.target).ok_or_else(|| {
                // Decision A4: a reference without an inventory is a hard error.
                PipelineError::DanglingInventory {
                    set: set_of(t, inv),
                    missing: r.target.clone(),
                }
            })?;
            let child_mult = mult.checked_mul(r.quantity).ok_or_else(|| overflow(root))?;
            expand_inv(t, root, child, child_mult, out, path)?;
        }
    }
    path.pop();
    Ok(())
}

/// The merged part rows of a set's highest inventory, minifigs and sub-sets
/// included (PIPE-02, PIPE-03, PIPE-04). A set without any inventory gives an
/// empty result, not an error (D-05).
pub fn expand(t: &Tables, set_num: &str) -> Result<Expanded, PipelineError> {
    let mut out = Expanded::default();
    if let Some(inv) = latest_inventory(t, set_num) {
        expand_inv(t, set_num, inv, 1, &mut out, &mut Vec::new())?;
    }
    Ok(out)
}

/// Indices into `t.sets` of the sets to list: those with at least one non-spare
/// part after expansion (D-05). A set with no inventory, an empty inventory or
/// only spares is not listed and is not an error. Single minifigs are not in
/// `sets.csv`, so they are never listed (D-06).
///
/// A set whose expansion hits a dangling reference is listed anyway: the build
/// loop meets the same error, skips that set with a warning and keeps going
/// (this supersedes decision A4 for the nightly, 2026-11-30).
pub fn listed(t: &Tables) -> Result<Vec<usize>, PipelineError> {
    let mut indices = Vec::new();
    for (i, set) in t.sets.iter().enumerate() {
        match expand(t, &set.set_num) {
            Ok(exp) if exp.parts_total() > 0 => indices.push(i),
            Ok(_) => {}
            Err(PipelineError::DanglingInventory { .. }) => indices.push(i),
            Err(err) => return Err(err),
        }
    }
    Ok(indices)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tables::{InvPart, InvRef, SetRow};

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

    // ---- recursive expansion (Task 2) ----

    /// Adds an inventory `id` (version `version`) for `set` with the given rows.
    fn inv(t: &mut Tables, set: &str, version: u32, id: u32, rows: Vec<InvPart>) {
        t.inventories
            .entry(set.to_string())
            .or_default()
            .push((version, id));
        t.inv_set.insert(id, set.to_string());
        t.inv_parts.insert(id, rows);
    }

    fn fig(t: &mut Tables, inv: u32, target: &str, quantity: u32) {
        t.inv_figs.entry(inv).or_default().push(InvRef {
            target: target.to_string(),
            quantity,
        });
    }

    fn subset(t: &mut Tables, inv: u32, target: &str, quantity: u32) {
        t.inv_subsets.entry(inv).or_default().push(InvRef {
            target: target.to_string(),
            quantity,
        });
    }

    fn key(num: &str, color: i32) -> (String, i32) {
        (num.to_string(), color)
    }

    #[test]
    fn minifig_rows_merge_with_own_rows() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![part("P", 1, 1, false)]);
        inv(&mut t, "fig-1", 1, 2, vec![part("P", 1, 1, false)]);
        fig(&mut t, 1, "fig-1", 2);
        let e = expand(&t, "S-1").unwrap();
        assert_eq!(e.parts[&key("P", 1)], 3);
        assert_eq!(e.parts.len(), 1);
    }

    #[test]
    fn quantities_multiply_at_every_level() {
        // A sub-set of 3 holding a minifig of 2 holding a part of 2 gives 12.
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![]);
        inv(&mut t, "B-1", 1, 2, vec![]);
        inv(&mut t, "fig-1", 1, 3, vec![part("P", 4, 2, false)]);
        subset(&mut t, 1, "B-1", 3);
        fig(&mut t, 2, "fig-1", 2);
        let e = expand(&t, "S-1").unwrap();
        assert_eq!(e.parts[&key("P", 4)], 12);
    }

    #[test]
    fn a_set_with_an_empty_own_inventory_gets_everything_from_sub_sets() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![]);
        inv(&mut t, "A-1", 1, 2, vec![part("P", 1, 5, false)]);
        inv(&mut t, "B-1", 1, 3, vec![part("Q", 1, 2, false)]);
        subset(&mut t, 1, "A-1", 1);
        subset(&mut t, 1, "B-1", 1);
        let e = expand(&t, "S-1").unwrap();
        assert_eq!(e.parts_total(), 7);
    }

    #[test]
    fn a_sub_set_uses_its_own_highest_version() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![]);
        // Version 12 has the lower inventory id, as in the real 9788325348397-1.
        inv(&mut t, "B-1", 9, 20, vec![part("OLD", 1, 1, false)]);
        inv(&mut t, "B-1", 12, 10, vec![part("NEW", 1, 1, false)]);
        subset(&mut t, 1, "B-1", 1);
        let e = expand(&t, "S-1").unwrap();
        assert_eq!(e.parts.keys().collect::<Vec<_>>(), [&key("NEW", 1)]);
    }

    #[test]
    fn empty_minifig_and_sub_set_inventories_add_nothing() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![part("P", 1, 1, false)]);
        inv(&mut t, "fig-1", 1, 2, vec![]);
        inv(&mut t, "B-1", 1, 3, vec![]);
        fig(&mut t, 1, "fig-1", 4);
        subset(&mut t, 1, "B-1", 4);
        let e = expand(&t, "S-1").unwrap();
        assert_eq!(e.parts_total(), 1);
        assert!(e.spares.is_empty());
    }

    #[test]
    fn the_same_sub_set_twice_is_not_a_cycle() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![]);
        inv(&mut t, "A-1", 1, 2, vec![]);
        inv(&mut t, "C-1", 1, 3, vec![part("P", 1, 1, false)]);
        subset(&mut t, 1, "A-1", 1);
        subset(&mut t, 1, "C-1", 2);
        subset(&mut t, 2, "C-1", 3);
        let e = expand(&t, "S-1").unwrap();
        assert_eq!(e.parts[&key("P", 1)], 5);
    }

    #[test]
    fn a_cycle_fails_and_names_the_set() {
        let mut t = Tables::default();
        inv(&mut t, "A-1", 1, 1, vec![part("P", 1, 1, false)]);
        inv(&mut t, "B-1", 1, 2, vec![]);
        subset(&mut t, 1, "B-1", 1);
        subset(&mut t, 2, "A-1", 1);
        let err = expand(&t, "A-1").unwrap_err();
        assert!(matches!(err, PipelineError::InventoryCycle { .. }), "{err}");
        let text = err.to_string();
        assert!(text.contains("A-1") && text.contains("B-1"), "{text}");
    }

    #[test]
    fn a_set_that_contains_itself_is_a_cycle() {
        let mut t = Tables::default();
        inv(&mut t, "A-1", 1, 1, vec![]);
        subset(&mut t, 1, "A-1", 1);
        assert!(matches!(
            expand(&t, "A-1"),
            Err(PipelineError::InventoryCycle { .. })
        ));
    }

    #[test]
    fn a_minifig_without_inventory_is_a_hard_error_naming_set_and_key() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![part("P", 1, 1, false)]);
        fig(&mut t, 1, "fig-404", 1);
        let err = expand(&t, "S-1").unwrap_err();
        assert!(
            matches!(err, PipelineError::DanglingInventory { .. }),
            "{err}"
        );
        let text = err.to_string();
        assert!(text.contains("S-1") && text.contains("fig-404"), "{text}");
    }

    #[test]
    fn a_sub_set_without_inventory_is_a_hard_error_naming_set_and_key() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![]);
        subset(&mut t, 1, "GONE-1", 1);
        let err = expand(&t, "S-1").unwrap_err();
        let text = err.to_string();
        assert!(
            matches!(err, PipelineError::DanglingInventory { .. }) && text.contains("GONE-1"),
            "{text}"
        );
    }

    #[test]
    fn spares_in_a_sub_set_fold_into_the_set_spares_multiplied() {
        // Decision A3 (fold): a spare row of a sub-set of 2 is 2 spares of the set.
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![part("P", 1, 1, true)]);
        inv(
            &mut t,
            "B-1",
            1,
            2,
            vec![part("P", 1, 1, true), part("P", 1, 6, false)],
        );
        subset(&mut t, 1, "B-1", 2);
        let e = expand(&t, "S-1").unwrap();
        assert_eq!(e.spares[&key("P", 1)], 3);
        assert_eq!(e.parts[&key("P", 1)], 12, "spares never merge into parts");
    }

    #[test]
    fn spares_in_a_minifig_fold_into_the_set_spares() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![]);
        inv(&mut t, "fig-1", 1, 2, vec![part("P", 1, 1, true)]);
        fig(&mut t, 1, "fig-1", 2);
        let e = expand(&t, "S-1").unwrap();
        assert_eq!(e.spares[&key("P", 1)], 2);
        assert!(e.parts.is_empty());
    }

    #[test]
    fn overflow_is_an_error_not_a_wrap() {
        let mut t = Tables::default();
        inv(&mut t, "S-1", 1, 1, vec![]);
        inv(&mut t, "fig-1", 1, 2, vec![part("P", 1, u32::MAX, false)]);
        fig(&mut t, 1, "fig-1", 2);
        assert!(matches!(
            expand(&t, "S-1"),
            Err(PipelineError::QuantityOverflow { .. })
        ));
    }

    #[test]
    fn summing_past_u32_max_is_an_error() {
        let mut t = Tables::default();
        inv(
            &mut t,
            "S-1",
            1,
            1,
            vec![part("P", 1, u32::MAX, false), part("P", 1, 1, false)],
        );
        assert!(matches!(
            expand(&t, "S-1"),
            Err(PipelineError::QuantityOverflow { .. })
        ));
    }

    fn set_row(num: &str) -> SetRow {
        SetRow {
            set_num: num.to_string(),
            name: num.to_string(),
            year: 2000,
            img_url: String::new(),
        }
    }

    #[test]
    fn only_sets_with_non_spare_parts_are_listed() {
        let mut t = Tables::default();
        for n in ["HAS-1", "SPARES-1", "EMPTY-1", "NOINV-1", "VIAFIG-1"] {
            t.sets.push(set_row(n));
        }
        inv(&mut t, "HAS-1", 1, 1, vec![part("P", 1, 1, false)]);
        inv(&mut t, "SPARES-1", 1, 2, vec![part("P", 1, 4, true)]);
        inv(&mut t, "EMPTY-1", 1, 3, vec![]);
        inv(&mut t, "VIAFIG-1", 1, 4, vec![]);
        inv(&mut t, "fig-1", 1, 5, vec![part("P", 1, 1, false)]);
        fig(&mut t, 4, "fig-1", 1);
        let names: Vec<&str> = listed(&t)
            .unwrap()
            .into_iter()
            .map(|i| t.sets[i].set_num.as_str())
            .collect();
        assert_eq!(names, ["HAS-1", "VIAFIG-1"]);
    }

    #[test]
    fn a_set_whose_only_inventory_is_version_two_is_listed() {
        let mut t = Tables::default();
        t.sets.push(set_row("V2-1"));
        inv(&mut t, "V2-1", 2, 1, vec![part("P", 1, 1, false)]);
        assert_eq!(listed(&t).unwrap(), vec![0]);
    }
}
