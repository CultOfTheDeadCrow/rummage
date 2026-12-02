//! The pure merge. No I/O and no clock read: the caller passes `now`, so the shared
//! fixtures are deterministic. The TypeScript merge in the app follows the same rules
//! and passes the same fixtures (`tests/fixtures/merge/`).
//!
//! Rules, per set:
//! 1. The newer `updatedAt` (plain string comparison of the fixed 24-character form)
//!    replaces the other entry completely.
//! 2. On equal `updatedAt` there is one total order, so two devices always converge:
//!    a tombstone beats a live entry; then `found` compared element-wise as
//!    `(partNum, colorId, count)` with a shorter prefix smaller; then
//!    `onShoppingList` (true wins); then `currentPile` (null smallest, then string
//!    order). `dataVersion` is never compared. On a full tie the stored entry stays.
//! 3. A set present on one side only is kept.
//! 4. A tombstone whose `deletedAt` is earlier than now minus 90 days is dropped.
//! 5. An incoming document with any `updatedAt` or `deletedAt` later than now + 300 s
//!    is rejected before anything is merged.

use std::cmp::Ordering;
use std::collections::BTreeMap;

use thiserror::Error;
use time::{Duration, OffsetDateTime};

use crate::doc::{Document, SCHEMA_VERSION, SetEntry, format_iso, parse_iso};

/// Tombstones older than this are dropped from the merge result.
const TOMBSTONE_DAYS: i64 = 90;

/// How far ahead of the server's clock an incoming timestamp may be.
const CLOCK_SKEW_SECONDS: i64 = 300;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum MergeError {
    /// An `updatedAt` or `deletedAt` is more than 300 s ahead of `now`.
    #[error("a timestamp is more than 300 s ahead of the server clock")]
    ClockAhead,
    /// A timestamp is not in the fixed 24-character form, so string comparison would
    /// not be a valid merge.
    #[error("timestamp is not in the fixed form")]
    InvalidTimestamp,
}

/// Does `incoming` replace `stored`? Both entries must already have their `found`
/// lists sorted (`merge_documents` does that).
pub fn incoming_wins(incoming: &SetEntry, stored: &SetEntry) -> bool {
    match incoming.updated_at.cmp(&stored.updated_at) {
        Ordering::Greater => return true,
        Ordering::Less => return false,
        Ordering::Equal => {}
    }
    match (incoming.deleted_at.is_some(), stored.deleted_at.is_some()) {
        (true, false) => return true,
        (false, true) => return false,
        _ => {}
    }
    // Vec compares element-wise with a shorter prefix smaller; false < true; None < Some.
    (
        &incoming.found,
        incoming.on_shopping_list,
        &incoming.current_pile,
    ) > (&stored.found, stored.on_shopping_list, &stored.current_pile)
}

pub fn merge_documents(
    stored: &Document,
    incoming: &Document,
    now: OffsetDateTime,
) -> Result<Document, MergeError> {
    reject_future_timestamps(incoming, now)?;

    let mut sets: BTreeMap<String, SetEntry> = stored
        .sets
        .iter()
        .map(|(set_num, entry)| (set_num.clone(), sorted(entry)))
        .collect();
    for (set_num, entry) in &incoming.sets {
        let entry = sorted(entry);
        match sets.get(set_num) {
            Some(current) if !incoming_wins(&entry, current) => {}
            _ => {
                sets.insert(set_num.clone(), entry);
            }
        }
    }

    let cutoff = format_iso(now - Duration::days(TOMBSTONE_DAYS));
    sets.retain(|_, entry| {
        entry
            .deleted_at
            .as_deref()
            .is_none_or(|deleted| deleted >= cutoff.as_str())
    });

    Ok(Document {
        schema_version: SCHEMA_VERSION,
        sets,
    })
}

/// A copy of the entry with `found` sorted by `(partNum, colorId)`: partNum in byte
/// order, colorId numerically. The sort is stable.
fn sorted(entry: &SetEntry) -> SetEntry {
    let mut entry = entry.clone();
    entry.found.sort_by(|a, b| (&a.0, a.1).cmp(&(&b.0, b.1)));
    entry
}

fn reject_future_timestamps(incoming: &Document, now: OffsetDateTime) -> Result<(), MergeError> {
    let limit = now + Duration::seconds(CLOCK_SKEW_SECONDS);
    for entry in incoming.sets.values() {
        let stamps = [Some(entry.updated_at.as_str()), entry.deleted_at.as_deref()];
        for stamp in stamps.into_iter().flatten() {
            let at = parse_iso(stamp).ok_or(MergeError::InvalidTimestamp)?;
            if at > limit {
                return Err(MergeError::ClockAhead);
            }
        }
    }
    Ok(())
}
