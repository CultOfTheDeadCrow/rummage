//! Housekeeping jobs (stub for the RED commit).

use std::path::{Path, PathBuf};

use rusqlite::Connection;
use time::OffsetDateTime;

use crate::config::Config;

pub const CLEANUP_AFTER_DAYS: i64 = 548;
pub const BACKUP_KEEP: usize = 14;

#[derive(Debug)]
pub struct JobError;

pub fn run_cleanup(_conn: &Connection, _now: OffsetDateTime) -> rusqlite::Result<usize> {
    unimplemented!()
}

pub fn run_backup(
    _db_path: &Path,
    _backup_dir: &Path,
    _today: time::Date,
    _keep: usize,
) -> Result<PathBuf, JobError> {
    unimplemented!()
}

pub fn next_backup_at(_now: OffsetDateTime) -> OffsetDateTime {
    unimplemented!()
}

pub fn spawn_jobs(_cfg: &Config) {}
