//! Housekeeping jobs (SYNC-11): the 18-month cleanup and the nightly backup.
//!
//! Both are pure with respect to time: they take `now` or `today` as a parameter, so a
//! test can inject any date. Only `spawn_jobs` reads the clock. Nothing here sees a key
//! or a document body; the log lines carry a count or a file name.
//!
//! The backup directory holds only the dated `VACUUM INTO` snapshots. The live database
//! and its WAL never go there, so the off-site copy of that directory is always a
//! consistent, closed SQLite file.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration as StdDuration;

use rusqlite::{Connection, params};
use thiserror::Error;
use time::{Date, Duration, OffsetDateTime};

use crate::config::Config;
use crate::doc::format_iso;
use crate::store::Store;

/// 18 months, as a fixed number of days (RESEARCH A8).
pub const CLEANUP_AFTER_DAYS: i64 = 548;
/// How many dated snapshots stay in the backup directory.
pub const BACKUP_KEEP: usize = 14;

const DATED_PREFIX: &str = "progress-";
const DATED_SUFFIX: &str = ".sqlite";

#[derive(Debug, Error)]
pub enum JobError {
    #[error("database: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("store: {0}")]
    Store(#[from] crate::error::StoreError),
    #[error("file: {0}")]
    Io(#[from] io::Error),
}

/// Delete every document last accessed strictly more than `CLEANUP_AFTER_DAYS` before
/// `now`; a document exactly that old is kept. Returns how many rows went.
pub fn run_cleanup(conn: &Connection, now: OffsetDateTime) -> rusqlite::Result<usize> {
    let cutoff = format_iso(now - Duration::days(CLEANUP_AFTER_DAYS));
    conn.execute(
        "DELETE FROM progress WHERE last_access_at < ?1",
        params![cutoff],
    )
}

/// The dated file name for a day: `progress-YYYY-MM-DD.sqlite`.
fn dated_name(day: Date) -> String {
    format!(
        "{DATED_PREFIX}{:04}-{:02}-{:02}{DATED_SUFFIX}",
        day.year(),
        u8::from(day.month()),
        day.day()
    )
}

/// True for exactly `^progress-\d{4}-\d{2}-\d{2}\.sqlite$`.
fn is_dated_name(name: &str) -> bool {
    let Some(rest) = name.strip_prefix(DATED_PREFIX) else {
        return false;
    };
    let Some(date) = rest.strip_suffix(DATED_SUFFIX) else {
        return false;
    };
    let bytes = date.as_bytes();
    bytes.len() == 10
        && bytes.iter().enumerate().all(|(i, b)| match i {
            4 | 7 => *b == b'-',
            _ => b.is_ascii_digit(),
        })
}

/// Write a consistent snapshot of the database to `backup_dir/progress-<today>.sqlite`
/// and keep only the newest `keep` dated files there. The snapshot is made by
/// `VACUUM INTO` over a second connection (a reader in WAL mode, so a concurrent write
/// does not block it and it never sees half a transaction) into a temp name, then
/// renamed into place, so a crash leaves either the old file or the whole new one.
pub fn run_backup(
    db_path: &Path,
    backup_dir: &Path,
    today: Date,
    keep: usize,
) -> Result<PathBuf, JobError> {
    fs::create_dir_all(backup_dir)?;
    let final_path = backup_dir.join(dated_name(today));
    let tmp_path = backup_dir.join(format!("{}.tmp", dated_name(today)));
    // VACUUM INTO refuses an existing target, so clear a leftover of an earlier crash.
    remove_if_exists(&tmp_path)?;

    let snapshot = (|| -> Result<(), JobError> {
        let conn = Connection::open(db_path)?;
        conn.busy_timeout(StdDuration::from_secs(5))?;
        let target = tmp_path.to_str().ok_or_else(|| {
            io::Error::new(io::ErrorKind::InvalidInput, "backup path is not UTF-8")
        })?;
        conn.execute("VACUUM INTO ?1", params![target])?;
        Ok(())
    })();
    if let Err(err) = snapshot {
        // Best effort: never leave a half-written temp file behind.
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }
    fs::rename(&tmp_path, &final_path)?;
    prune(backup_dir, keep)?;
    Ok(final_path)
}

fn remove_if_exists(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e),
    }
}

/// Delete the dated snapshots beyond the newest `keep` (names sort by date). Files that
/// do not match the dated pattern, and anything that is not a regular file, stay.
fn prune(backup_dir: &Path, keep: usize) -> io::Result<()> {
    let mut dated: Vec<String> = Vec::new();
    for entry in fs::read_dir(backup_dir)? {
        let entry = entry?;
        if !entry.file_type()?.is_file() {
            continue;
        }
        if let Ok(name) = entry.file_name().into_string()
            && is_dated_name(&name)
        {
            dated.push(name);
        }
    }
    dated.sort();
    let excess = dated.len().saturating_sub(keep);
    for name in dated.into_iter().take(excess) {
        fs::remove_file(backup_dir.join(name))?;
    }
    Ok(())
}

/// The next 01:00 UTC strictly after `now`: an hour before the infra repo's restic run.
pub fn next_backup_at(now: OffsetDateTime) -> OffsetDateTime {
    let now = now.to_offset(time::UtcOffset::UTC);
    let today_at_one = now.date().midnight().assume_utc() + Duration::hours(1);
    if today_at_one > now {
        today_at_one
    } else {
        today_at_one + Duration::days(1)
    }
}

/// Start the two jobs on the running tokio runtime: the cleanup at start and then every
/// 24 hours, the backup at each 01:00 UTC. Each run is a blocking task with its own
/// connection; a failure is logged and the next run still happens.
pub fn spawn_jobs(cfg: &Config) {
    let db_path = cfg.db_path.clone();
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(StdDuration::from_secs(24 * 60 * 60));
        loop {
            tick.tick().await;
            let path = db_path.clone();
            let result = tokio::task::spawn_blocking(move || -> Result<usize, JobError> {
                let conn = Store::open(&path)?;
                Ok(run_cleanup(&conn, OffsetDateTime::now_utc())?)
            })
            .await;
            match result {
                Ok(Ok(deleted)) => tracing::info!(deleted, "cleanup finished"),
                Ok(Err(err)) => tracing::error!(error = %err, "cleanup failed"),
                Err(err) => tracing::error!(error = %err, "cleanup task failed"),
            }
        }
    });

    let db_path = cfg.db_path.clone();
    let backup_dir = cfg.backup_dir.clone();
    tokio::spawn(async move {
        loop {
            let now = OffsetDateTime::now_utc();
            let at = next_backup_at(now);
            let wait = (at - now).try_into().unwrap_or(StdDuration::from_secs(60));
            tokio::time::sleep(wait).await;
            let (db, dir, today) = (db_path.clone(), backup_dir.clone(), at.date());
            let result =
                tokio::task::spawn_blocking(move || run_backup(&db, &dir, today, BACKUP_KEEP))
                    .await;
            match result {
                Ok(Ok(path)) => tracing::info!(file = %path.display(), "backup written"),
                Ok(Err(err)) => tracing::error!(error = %err, "backup failed"),
                Err(err) => tracing::error!(error = %err, "backup task failed"),
            }
        }
    });
}
