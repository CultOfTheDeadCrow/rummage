//! The wire document: `{ "schemaVersion": 1, "sets": { "<setNum>": { ... } } }`.
//!
//! Timestamps are text in one fixed form, `YYYY-MM-DDTHH:MM:SS.mmmZ` (24 characters,
//! what `Date.prototype.toISOString()` writes), because comparing the strings is the
//! merge. `BTreeMap` keeps the set numbers in byte order when serialised.

use std::collections::BTreeMap;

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
