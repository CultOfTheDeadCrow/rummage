//! Housekeeping job tests: the jobs take `now` or `today` as parameters, so every
//! boundary is tested with an injected date and no clock.

use std::fs;
use std::path::Path;

use rummage_sync::doc::{format_iso, parse_iso};
use rummage_sync::jobs::{
    BACKUP_KEEP, CLEANUP_AFTER_DAYS, next_backup_at, run_backup, run_cleanup,
};
use rummage_sync::store::Store;
use rusqlite::Connection;
use tempfile::TempDir;
use time::{Date, Duration, Month, OffsetDateTime};

fn now() -> OffsetDateTime {
    parse_iso("2026-12-02T10:00:00.000Z").unwrap()
}

fn today() -> Date {
    Date::from_calendar_date(2026, Month::December, 2).unwrap()
}

fn insert(conn: &Connection, key_hash: &str, last_access: &str) {
    conn.execute(
        "INSERT INTO progress (key_hash, doc, created_at, updated_at, last_access_at)
         VALUES (?1, '{\"schemaVersion\":1,\"sets\":{}}', ?2, ?2, ?2)",
        rusqlite::params![key_hash, last_access],
    )
    .unwrap();
}

fn hashes(conn: &Connection) -> Vec<String> {
    let mut stmt = conn
        .prepare("SELECT key_hash FROM progress ORDER BY key_hash")
        .unwrap();
    stmt.query_map([], |row| row.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn file_names(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

fn dated_names(dir: &Path) -> Vec<String> {
    file_names(dir)
        .into_iter()
        .filter(|n| n.starts_with("progress-") && n.ends_with(".sqlite") && n.len() == 26)
        .collect()
}

#[test]
fn cleanup_deletes_only_documents_older_than_548_days() {
    assert_eq!(CLEANUP_AFTER_DAYS, 548);
    let dir = TempDir::new().unwrap();
    let conn = Store::open(&dir.path().join("progress.sqlite")).unwrap();
    insert(&conn, "old549", &format_iso(now() - Duration::days(549)));
    insert(&conn, "edge548", &format_iso(now() - Duration::days(548)));
    insert(&conn, "new547", &format_iso(now() - Duration::days(547)));

    assert_eq!(run_cleanup(&conn, now()).unwrap(), 1);
    assert_eq!(
        hashes(&conn),
        vec!["edge548".to_string(), "new547".to_string()]
    );
}

#[test]
fn backup_writes_a_dated_snapshot_with_the_same_rows() {
    let dir = TempDir::new().unwrap();
    let db_path = dir.path().join("progress.sqlite");
    let conn = Store::open(&db_path).unwrap();
    insert(&conn, "aaa", "2026-12-01T09:00:00.000Z");
    insert(&conn, "bbb", "2026-12-01T10:00:00.000Z");
    let backups = dir.path().join("backups");

    let written = run_backup(&db_path, &backups, today(), BACKUP_KEEP).unwrap();
    assert_eq!(written, backups.join("progress-2026-12-02.sqlite"));

    let copy = Connection::open(&written).unwrap();
    assert_eq!(hashes(&copy), vec!["aaa".to_string(), "bbb".to_string()]);
}

#[test]
fn backup_keeps_the_newest_14_dated_files_and_leaves_other_files_alone() {
    assert_eq!(BACKUP_KEEP, 14);
    let dir = TempDir::new().unwrap();
    let db_path = dir.path().join("progress.sqlite");
    Store::open(&db_path).unwrap();
    let backups = dir.path().join("backups");
    fs::create_dir_all(&backups).unwrap();
    // 16 older dated files: 2026-11-16 to 2026-12-01.
    for day in 16..=30 {
        fs::write(
            backups.join(format!("progress-2026-11-{day:02}.sqlite")),
            "old",
        )
        .unwrap();
    }
    fs::write(backups.join("progress-2026-12-01.sqlite"), "old").unwrap();
    fs::write(backups.join("notes.txt"), "keep me").unwrap();
    fs::write(backups.join("progress-latest.sqlite"), "keep me too").unwrap();
    assert_eq!(dated_names(&backups).len(), 16);

    run_backup(&db_path, &backups, today(), BACKUP_KEEP).unwrap();

    // 17 dated files after the new one; the oldest 3 go, the newest 14 stay.
    let names = dated_names(&backups);
    assert_eq!(names.len(), 14);
    assert_eq!(names.first().unwrap(), "progress-2026-11-19.sqlite");
    assert_eq!(names.last().unwrap(), "progress-2026-12-02.sqlite");
    assert_eq!(
        fs::read_to_string(backups.join("notes.txt")).unwrap(),
        "keep me"
    );
    assert_eq!(
        fs::read_to_string(backups.join("progress-latest.sqlite")).unwrap(),
        "keep me too"
    );
}

#[test]
fn backup_replaces_a_same_day_file_and_a_leftover_temp_file() {
    let dir = TempDir::new().unwrap();
    let db_path = dir.path().join("progress.sqlite");
    let conn = Store::open(&db_path).unwrap();
    insert(&conn, "aaa", "2026-12-01T09:00:00.000Z");
    let backups = dir.path().join("backups");
    fs::create_dir_all(&backups).unwrap();
    fs::write(
        backups.join("progress-2026-12-02.sqlite.tmp"),
        "half written",
    )
    .unwrap();
    fs::write(backups.join("progress-2026-12-02.sqlite"), "an earlier try").unwrap();

    let written = run_backup(&db_path, &backups, today(), BACKUP_KEEP).unwrap();

    let copy = Connection::open(&written).unwrap();
    assert_eq!(hashes(&copy), vec!["aaa".to_string()]);
    assert_eq!(
        file_names(&backups),
        vec!["progress-2026-12-02.sqlite".to_string()]
    );
}

#[test]
fn backup_succeeds_while_another_connection_holds_a_write_transaction() {
    let dir = TempDir::new().unwrap();
    let db_path = dir.path().join("progress.sqlite");
    let writer = Store::open(&db_path).unwrap();
    insert(&writer, "committed", "2026-12-01T09:00:00.000Z");
    writer.execute_batch("BEGIN IMMEDIATE").unwrap();
    insert(&writer, "in-flight", "2026-12-01T10:00:00.000Z");
    let backups = dir.path().join("backups");

    let written = run_backup(&db_path, &backups, today(), BACKUP_KEEP).unwrap();
    writer.execute_batch("COMMIT").unwrap();

    // The snapshot is consistent: the committed row, never half a transaction.
    let copy = Connection::open(&written).unwrap();
    assert_eq!(hashes(&copy), vec!["committed".to_string()]);
}

#[test]
fn next_backup_is_the_next_0100_utc_strictly_after_now() {
    let at = |s: &str| parse_iso(s).unwrap();
    assert_eq!(
        next_backup_at(at("2026-12-02T00:30:00.000Z")),
        at("2026-12-02T01:00:00.000Z")
    );
    assert_eq!(
        next_backup_at(at("2026-12-02T01:00:00.000Z")),
        at("2026-12-03T01:00:00.000Z")
    );
    assert_eq!(
        next_backup_at(at("2026-12-02T23:59:59.000Z")),
        at("2026-12-03T01:00:00.000Z")
    );
    assert_eq!(
        next_backup_at(at("2026-12-31T12:00:00.000Z")),
        at("2027-01-01T01:00:00.000Z")
    );
}

#[test]
fn only_the_dated_snapshot_is_written_to_the_backup_directory() {
    let dir = TempDir::new().unwrap();
    let db_path = dir.path().join("progress.sqlite");
    let conn = Store::open(&db_path).unwrap();
    insert(&conn, "aaa", "2026-12-01T09:00:00.000Z");
    let backups = dir.path().join("backups");
    run_backup(&db_path, &backups, today(), BACKUP_KEEP).unwrap();
    assert_eq!(
        file_names(&backups),
        vec!["progress-2026-12-02.sqlite".to_string()]
    );
}
