//! The pure merge. No I/O and no clock read: the caller passes `now`, so the shared
//! fixtures are deterministic. The TypeScript merge in the app follows the same rules
//! and passes the same fixtures (`tests/fixtures/merge/`).
//!
//! Rules, per set:
//! 1. A live entry with no progress (see [`is_blank`]) never replaces a live entry that
//!    has progress, and a live entry with progress always replaces a blank one, whatever
//!    `updatedAt` says. Adding a set again before its counts arrive therefore cannot
//!    wipe them (CR-01).
//! 2. Otherwise the newer `updatedAt` (plain string comparison of the fixed 24-character
//!    form) replaces the other entry completely.
//! 3. On equal `updatedAt` there is one total order, so two devices always converge:
//!    a tombstone beats a live entry; then `found` compared element-wise as
//!    `(partNum, colorId, count)` with a shorter prefix smaller; then
//!    `onShoppingList` (true wins); then `currentPile` (null smallest, then string
//!    order). `dataVersion` is never compared. On a full tie the stored entry stays.
//! 4. A set present on one side only is kept.
//! 5. A tombstone whose `deletedAt` is earlier than now minus 90 days is dropped.
//! 6. An incoming document with any `updatedAt` or `deletedAt` later than now + 300 s
//!    is rejected before anything is merged.
//!
//! The order is complete and antisymmetric pair by pair: for any two different entries
//! exactly one wins, whichever side is stored, so the server and every device agree on
//! each pair. It is not transitive in one pattern: counts at T1, a removal (tombstone)
//! at T2, then a blank re-add at T3. The removal beats the counts (newer), the blank
//! re-add beats the removal (newer), and the counts beat the blank re-add (rule 1). All
//! three legs are required, so no rule that keeps them can be transitive. With three or
//! more devices each holding one leg the end state depends on the order they sync in.
//! The `known_three_way_pattern_is_not_transitive` test pins this.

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

/// A live entry with no progress: not deleted, nothing found, not on the shopping list
/// and no current pile. A set that was added and never touched (CR-01).
pub fn is_blank(entry: &SetEntry) -> bool {
    entry.deleted_at.is_none()
        && entry.found.is_empty()
        && !entry.on_shopping_list
        && entry.current_pile.is_none()
}

/// A live entry that is not blank.
fn has_progress(entry: &SetEntry) -> bool {
    entry.deleted_at.is_none() && !is_blank(entry)
}

/// Does `incoming` replace `stored`? A blank live entry never replaces a live entry with
/// progress and always loses to it, whatever the timestamps say (CR-01); everything else
/// is decided by `updatedAt`, then the tie-break in the module rules. Both entries must
/// already have their `found` lists sorted (`merge_documents` does that).
pub fn incoming_wins(incoming: &SetEntry, stored: &SetEntry) -> bool {
    if is_blank(incoming) && has_progress(stored) {
        return false;
    }
    if has_progress(incoming) && is_blank(stored) {
        return true;
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    const T1: &str = "2026-12-01T09:00:00.000Z";
    const T2: &str = "2026-12-01T10:00:00.000Z";
    const T3: &str = "2026-12-01T11:00:00.000Z";
    const NOW: &str = "2026-12-02T10:00:00.000Z";

    fn entry(
        updated_at: &str,
        deleted: bool,
        shopping: bool,
        pile: Option<&str>,
        found: &[(&str, u32, u32)],
    ) -> SetEntry {
        SetEntry {
            updated_at: updated_at.to_string(),
            deleted_at: deleted.then(|| updated_at.to_string()),
            data_version: "2026-11-28".to_string(),
            on_shopping_list: shopping,
            current_pile: pile.map(str::to_string),
            found: found
                .iter()
                .map(|(part, color, count)| (part.to_string(), *color, *count))
                .collect(),
        }
    }

    fn blank(at: &str) -> SetEntry {
        entry(at, false, false, None, &[])
    }

    fn counts1() -> SetEntry {
        entry(T1, false, false, Some("reds"), &[("3023", 71, 8)])
    }

    fn tombstone2() -> SetEntry {
        entry(T2, true, false, None, &[])
    }

    /// Nine pairwise-distinct entries.
    fn samples() -> Vec<(&'static str, SetEntry)> {
        vec![
            ("blank1", blank(T1)),
            ("blank2", blank(T2)),
            ("blank3", blank(T3)),
            ("counts1", counts1()),
            ("counts2", entry(T2, false, false, None, &[("3001", 4, 1)])),
            (
                "counts3",
                entry(T3, false, false, Some("reds"), &[("3023", 71, 2)]),
            ),
            ("tombstone2", tombstone2()),
            ("shopping2", entry(T2, false, true, None, &[])),
            ("pile2", entry(T2, false, false, Some("blues"), &[])),
        ]
    }

    fn doc_of(entry: &SetEntry) -> Document {
        Document {
            schema_version: SCHEMA_VERSION,
            sets: BTreeMap::from([("10283-1".to_string(), entry.clone())]),
        }
    }

    fn now() -> OffsetDateTime {
        parse_iso(NOW).unwrap()
    }

    #[test]
    fn exactly_one_side_wins_for_every_pair_and_an_entry_never_replaces_itself() {
        let samples = samples();
        for (name_x, x) in &samples {
            assert!(!incoming_wins(x, x), "{name_x} replaced itself");
            for (name_y, y) in &samples {
                if name_x == name_y {
                    continue;
                }
                assert_ne!(
                    incoming_wins(x, y),
                    incoming_wins(y, x),
                    "{name_x} against {name_y}"
                );
            }
        }
    }

    #[test]
    fn the_merged_entry_is_the_same_whichever_side_is_stored() {
        let samples = samples();
        for (name_x, x) in &samples {
            let same = doc_of(x);
            assert_eq!(merge_documents(&same, &same, now()).unwrap(), same);
            for (name_y, y) in &samples {
                if name_x == name_y {
                    continue;
                }
                let one = merge_documents(&doc_of(x), &doc_of(y), now()).unwrap();
                let other = merge_documents(&doc_of(y), &doc_of(x), now()).unwrap();
                assert_eq!(one, other, "{name_x} against {name_y}");
            }
        }
    }

    #[test]
    fn a_blank_entry_never_replaces_counts_at_any_time_pairing() {
        assert!(!incoming_wins(&blank(T3), &counts1()));
        assert!(incoming_wins(&counts1(), &blank(T3)));
    }

    #[test]
    fn is_blank_is_true_only_for_a_live_entry_with_nothing() {
        assert!(is_blank(&blank(T1)));
        assert!(!is_blank(&tombstone2()));
        assert!(!is_blank(&counts1()));
        assert!(!is_blank(&entry(T2, false, true, None, &[])));
        assert!(!is_blank(&entry(T2, false, false, Some("blues"), &[])));
    }

    /// Counts at T1, a removal at T2, a blank re-add at T3: each leg is required, and together
    /// they are not transitive (see the module doc).
    #[test]
    fn known_three_way_pattern_is_not_transitive() {
        assert!(incoming_wins(&tombstone2(), &counts1()));
        assert!(incoming_wins(&blank(T3), &tombstone2()));
        assert!(incoming_wins(&counts1(), &blank(T3)));
    }
}
