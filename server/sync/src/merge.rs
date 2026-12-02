//! The pure merge. No I/O and no clock read: the caller passes `now`.
//!
//! Tracer scope: union of the set keys, the newer `updatedAt` replaces the other
//! entry completely (plain string comparison of the fixed 24-character form).

use std::collections::BTreeMap;

use thiserror::Error;
use time::OffsetDateTime;

use crate::doc::{Document, SCHEMA_VERSION, SetEntry};

#[derive(Debug, Error, PartialEq, Eq)]
pub enum MergeError {
    /// A timestamp in the incoming document is not in the fixed form.
    #[error("timestamp is not in the fixed form")]
    InvalidTimestamp,
}

/// Does `incoming` replace `stored`?
pub fn incoming_wins(incoming: &SetEntry, stored: &SetEntry) -> bool {
    incoming.updated_at > stored.updated_at
}

pub fn merge_documents(
    stored: &Document,
    incoming: &Document,
    _now: OffsetDateTime,
) -> Result<Document, MergeError> {
    let mut sets: BTreeMap<String, SetEntry> = stored.sets.clone();
    for (set_num, entry) in &incoming.sets {
        match sets.get(set_num) {
            Some(current) if !incoming_wins(entry, current) => {}
            _ => {
                sets.insert(set_num.clone(), entry.clone());
            }
        }
    }
    Ok(Document {
        schema_version: SCHEMA_VERSION,
        sets,
    })
}
