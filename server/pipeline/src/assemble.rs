//! Turns an expanded set into the set file: every row gets its name, colour,
//! family, category, element id and image from the lookups.

use std::collections::{BTreeMap, BTreeSet};

use crate::error::PipelineError;
use crate::families::{Color, FamilyMap};
use crate::imgurl::rewrite_img;
use crate::inventory::Expanded;
use crate::output::{SetFile, SetPart};
use crate::sizekey;
use crate::tables::{SetRow, Tables};

pub struct Lookup<'a> {
    pub colors: &'a BTreeMap<i32, Color>,
    pub families: &'a FamilyMap,
    pub tables: &'a Tables,
    pub categories: &'a BTreeSet<u32>,
    pub data_version: &'a str,
}

fn rows(
    set: &SetRow,
    map: &BTreeMap<(String, i32), u32>,
    lk: &Lookup,
) -> Result<Vec<SetPart>, PipelineError> {
    let mut out = Vec::with_capacity(map.len());
    // A BTreeMap iterates in key order: part number (byte order), then colour id.
    for ((part_num, color_id), quantity) in map {
        let part = lk
            .tables
            .parts
            .get(part_num)
            .ok_or_else(|| PipelineError::UnknownPart {
                set: set.set_num.clone(),
                part_num: part_num.clone(),
            })?;
        if !lk.categories.contains(&part.category_id) {
            return Err(PipelineError::UnknownCategory {
                part_num: part_num.clone(),
                category_id: part.category_id,
            });
        }
        let color = lk
            .colors
            .get(color_id)
            .ok_or_else(|| PipelineError::UnknownColour {
                set: set.set_num.clone(),
                color_id: *color_id,
            })?;
        let key = (part_num.clone(), *color_id);
        let img_url = match lk.tables.images.get(&key) {
            Some(url) => rewrite_img(url)?,
            None => None,
        };
        out.push(SetPart {
            part_num: part_num.clone(),
            name: part.name.clone(),
            color_id: *color_id,
            color_name: color.name.clone(),
            color_hex: color.hex.clone(),
            is_trans: color.is_trans,
            family_id: lk.families.family_id(color).to_string(),
            category_id: part.category_id,
            element_id: lk.tables.elements.get(&key).cloned(),
            size_key: sizekey::size_key(&part.name),
            quantity: *quantity,
            img_url,
        });
    }
    Ok(out)
}

pub fn assemble_set(set: &SetRow, exp: &Expanded, lk: &Lookup) -> Result<SetFile, PipelineError> {
    Ok(SetFile {
        set_num: set.set_num.clone(),
        name: set.name.clone(),
        year: set.year,
        img_url: rewrite_img(&set.img_url)?,
        data_version: lk.data_version.to_string(),
        parts: rows(set, &exp.parts, lk)?,
        spares: rows(set, &exp.spares, lk)?,
    })
}
