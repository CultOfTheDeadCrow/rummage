//! Part categories and their curated sort order (D-11).

use std::collections::HashSet;
use std::path::Path;

use serde::Deserialize;

use crate::csvio::Table;
use crate::error::PipelineError;

pub const DEFAULT_CATEGORY_ORDER: &str = include_str!("../data/category_order.toml");

/// File name used in error messages for the order list.
pub const ORDER_FILE: &str = "category_order.toml";

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CategoryOrder {
    pub order: Vec<u32>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Category {
    pub id: u32,
    pub name: String,
    pub sort_order: u32,
}

impl CategoryOrder {
    pub fn parse(text: &str) -> Result<CategoryOrder, PipelineError> {
        let parsed: CategoryOrder =
            toml::from_str(text).map_err(|e| PipelineError::BadDataFile {
                file: ORDER_FILE.to_string(),
                msg: e.to_string(),
            })?;
        let mut seen = HashSet::new();
        for id in &parsed.order {
            if !seen.insert(*id) {
                return Err(PipelineError::BadDataFile {
                    file: ORDER_FILE.to_string(),
                    msg: format!("category id {id} is listed twice"),
                });
            }
        }
        Ok(parsed)
    }
}

/// Reads `part_categories.csv` (columns `id`, `name`) as `(id, name)` pairs in file order.
pub fn load_categories(input: &Path) -> Result<Vec<(u32, String)>, PipelineError> {
    const FILE: &str = "part_categories.csv";
    let mut table = Table::open(input, FILE, &["id", "name"])?;
    let mut seen = HashSet::new();
    let mut cats = Vec::new();
    table.for_each_row(|row| {
        let id = row.u32(0)?;
        if !seen.insert(id) {
            return Err(PipelineError::DuplicateKey {
                file: FILE.to_string(),
                key: id.to_string(),
            });
        }
        cats.push((id, row.get(1).to_string()));
        Ok(())
    })?;
    Ok(cats)
}

/// Curated ids that exist get sort orders 1..k in curated order; every other
/// category follows alphabetically (lower-cased name, then id). A curated id
/// missing from the CSV is a warning, never an error. Result is sorted by sort order.
pub fn assign_sort_order(
    cats: &[(u32, String)],
    order: &CategoryOrder,
) -> (Vec<Category>, Vec<String>) {
    let mut warnings = Vec::new();
    let mut result = Vec::with_capacity(cats.len());
    let mut listed = HashSet::new();
    let mut next = 1u32;
    for id in &order.order {
        match cats.iter().find(|(cid, _)| cid == id) {
            Some((_, name)) => {
                result.push(Category {
                    id: *id,
                    name: name.clone(),
                    sort_order: next,
                });
                listed.insert(*id);
                next += 1;
            }
            None => warnings.push(format!(
                "{ORDER_FILE}: category id {id} is not in part_categories.csv"
            )),
        }
    }
    let mut rest: Vec<&(u32, String)> =
        cats.iter().filter(|(id, _)| !listed.contains(id)).collect();
    rest.sort_by(|a, b| {
        a.1.to_lowercase()
            .cmp(&b.1.to_lowercase())
            .then(a.0.cmp(&b.0))
    });
    for (id, name) in rest {
        result.push(Category {
            id: *id,
            name: name.clone(),
            sort_order: next,
        });
        next += 1;
    }
    (result, warnings)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cats() -> Vec<(u32, String)> {
        vec![
            (1, "Baseplates".into()),
            (11, "Bricks".into()),
            (14, "Plates".into()),
            (7, "containers".into()),
            (2, "Animals".into()),
        ]
    }

    #[test]
    fn curated_first_then_alphabetical() {
        let order = CategoryOrder::parse("order = [14, 11]").unwrap();
        let (out, warnings) = assign_sort_order(&cats(), &order);
        let ids: Vec<u32> = out.iter().map(|c| c.id).collect();
        assert_eq!(ids, vec![14, 11, 2, 1, 7]);
        let orders: Vec<u32> = out.iter().map(|c| c.sort_order).collect();
        assert_eq!(orders, vec![1, 2, 3, 4, 5]);
        assert!(warnings.is_empty());
    }

    #[test]
    fn curated_id_missing_from_csv_only_warns() {
        let order = CategoryOrder::parse("order = [99, 11]").unwrap();
        let (out, warnings) = assign_sort_order(&cats(), &order);
        assert_eq!(out[0].id, 11);
        assert_eq!(out[0].sort_order, 1);
        assert_eq!(warnings.len(), 1);
        assert!(warnings[0].contains("99"));
    }

    #[test]
    fn repeated_id_in_order_file_is_rejected() {
        let err = CategoryOrder::parse("order = [11, 11]").unwrap_err();
        assert!(err.to_string().starts_with("category_order.toml: "));
    }

    #[test]
    fn unknown_key_in_order_file_is_rejected() {
        assert!(CategoryOrder::parse("order = [1]\nextra = 2").is_err());
    }

    #[test]
    fn built_in_order_file_parses() {
        let order = CategoryOrder::parse(DEFAULT_CATEGORY_ORDER).unwrap();
        assert_eq!(order.order[0], 11);
    }
}
