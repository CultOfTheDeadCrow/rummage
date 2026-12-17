//! The wire document: `{ "schemaVersion": 1, "sets": { "<setNum>": { ... } } }`.
//!
//! Timestamps are text in one fixed form, `YYYY-MM-DDTHH:MM:SS.mmmZ` (24 characters,
//! what `Date.prototype.toISOString()` writes), because comparing the strings is the
//! merge. `BTreeMap` keeps the set numbers in byte order when serialised.

use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;

pub const SCHEMA_VERSION: u32 = 1;

/// Length of the fixed timestamp form `YYYY-MM-DDTHH:MM:SS.mmmZ`.
pub const ISO_LEN: usize = 24;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Document {
    pub schema_version: u32,
    pub sets: BTreeMap<String, SetEntry>,
}

impl Default for Document {
    fn default() -> Self {
        Document {
            schema_version: SCHEMA_VERSION,
            sets: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct SetEntry {
    pub updated_at: String,
    pub deleted_at: Option<String>,
    pub data_version: String,
    pub on_shopping_list: bool,
    pub current_pile: Option<String>,
    /// `[partNum, colorId, count]`, only count > 0.
    pub found: Vec<(String, u32, u32)>,
}

/// Format an instant in the fixed 24-character form, in UTC.
pub fn format_iso(at: OffsetDateTime) -> String {
    let at = at.to_offset(time::UtcOffset::UTC);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        at.year(),
        u8::from(at.month()),
        at.day(),
        at.hour(),
        at.minute(),
        at.second(),
        at.millisecond(),
    )
}

/// Parse a timestamp, accepting only the fixed 24-character UTC form so the string
/// comparison the merge relies on stays valid.
pub fn parse_iso(text: &str) -> Option<OffsetDateTime> {
    if text.len() != ISO_LEN || !text.ends_with('Z') {
        return None;
    }
    OffsetDateTime::parse(text, &Rfc3339).ok()
}

/// Size limits for one document. Claude's discretion (CONTEXT): far above real use
/// (a family has a handful of sets, the largest set has 1,760 part rows) and far below
/// anything that could hurt the service.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DocLimits {
    /// Sets per document, tombstones included.
    pub max_sets: usize,
    /// Found entries per set.
    pub max_found: usize,
    /// Highest allowed count of one found entry; the lowest is 1.
    pub max_count: u32,
    /// Highest allowed colour id; the lowest is 0.
    pub max_color_id: u32,
}

impl Default for DocLimits {
    fn default() -> Self {
        DocLimits {
            max_sets: 500,
            max_found: 2_500,
            max_count: 100_000,
            max_color_id: 1_000_000,
        }
    }
}

/// Why a parsed document was refused. Both map to 422; the code differs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ValidationError {
    /// `schemaVersion` is not 1.
    UnsupportedSchema,
    /// A field has the wrong shape or is out of range.
    Invalid,
}

/// Check every format and limit rule. Pure: no clock, no storage. Unknown fields and
/// wrong tuple lengths are already refused by serde (`deny_unknown_fields`, tuples).
pub fn validate(doc: &Document, limits: &DocLimits) -> Result<(), ValidationError> {
    if doc.schema_version != SCHEMA_VERSION {
        return Err(ValidationError::UnsupportedSchema);
    }
    if doc.sets.len() > limits.max_sets {
        return Err(ValidationError::Invalid);
    }
    for (set_num, entry) in &doc.sets {
        if !is_set_num(set_num) {
            return Err(ValidationError::Invalid);
        }
        validate_entry(entry, limits)?;
    }
    Ok(())
}

/// Do the document's size limits hold? Only the sizes (`max_sets`, `max_found` per set),
/// for a merge result: the union of a stored and an incoming document can exceed what
/// either was allowed on its own.
pub fn within_size_limits(doc: &Document, limits: &DocLimits) -> bool {
    doc.sets.len() <= limits.max_sets
        && doc
            .sets
            .values()
            .all(|entry| entry.found.len() <= limits.max_found)
}

fn validate_entry(entry: &SetEntry, limits: &DocLimits) -> Result<(), ValidationError> {
    let timestamps_ok =
        is_timestamp(&entry.updated_at) && entry.deleted_at.as_deref().is_none_or(is_timestamp);
    let pile_ok = entry.current_pile.as_deref().is_none_or(is_pile);
    if !timestamps_ok || !is_data_version(&entry.data_version) || !pile_ok {
        return Err(ValidationError::Invalid);
    }
    // A tombstone carries no counts.
    if entry.deleted_at.is_some() && !entry.found.is_empty() {
        return Err(ValidationError::Invalid);
    }
    if entry.found.len() > limits.max_found {
        return Err(ValidationError::Invalid);
    }
    let mut seen: HashSet<(&str, u32)> = HashSet::with_capacity(entry.found.len());
    for (part_num, color_id, count) in &entry.found {
        let ok = is_part_num(part_num)
            && *color_id <= limits.max_color_id
            && (1..=limits.max_count).contains(count);
        if !ok || !seen.insert((part_num.as_str(), *color_id)) {
            return Err(ValidationError::Invalid);
        }
    }
    Ok(())
}

/// `^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$`, the app's `SET_NUM_RE`.
fn is_set_num(text: &str) -> bool {
    is_ident(text, 64)
}

/// `^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$`.
fn is_part_num(text: &str) -> bool {
    is_ident(text, 32)
}

fn is_ident(text: &str, max_len: usize) -> bool {
    let bytes = text.as_bytes();
    let Some((first, rest)) = bytes.split_first() else {
        return false;
    };
    bytes.len() <= max_len
        && first.is_ascii_alphanumeric()
        && rest
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || *b == b'.' || *b == b'-')
}

/// `^[a-z0-9-]{1,32}$`.
fn is_pile(text: &str) -> bool {
    (1..=32).contains(&text.len())
        && text
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// `^\d{4}-\d{2}-\d{2}$`.
fn is_data_version(text: &str) -> bool {
    matches_digits_pattern(text, b"dddd-dd-dd")
}

/// Exactly `YYYY-MM-DDTHH:MM:SS.mmmZ` and a real instant.
fn is_timestamp(text: &str) -> bool {
    matches_digits_pattern(text, b"dddd-dd-ddTdd:dd:dd.dddZ") && parse_iso(text).is_some()
}

/// `d` in the pattern is an ASCII digit; any other byte must match itself.
fn matches_digits_pattern(text: &str, pattern: &[u8]) -> bool {
    let bytes = text.as_bytes();
    bytes.len() == pattern.len()
        && bytes.iter().zip(pattern).all(|(b, p)| {
            if *p == b'd' {
                b.is_ascii_digit()
            } else {
                b == p
            }
        })
}
