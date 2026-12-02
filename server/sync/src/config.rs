//! Service configuration, read from the environment. The size limits are constants
//! with defaults held in the struct, so tests can shrink them.

use std::net::SocketAddr;
use std::path::{Path, PathBuf};

use crate::doc::DocLimits;

const DEFAULT_DB_PATH: &str = "/data/progress.sqlite";
const DEFAULT_BACKUP_DIR: &str = "/data/backups";
const DEFAULT_BIND: &str = "0.0.0.0:8080";

/// The request body limit, 1 MiB (D-23, replacing the 512 KB of the requirements).
/// A fully found 1,500-part set is 17 to 27 KB, so this is far above real use.
pub const BODY_LIMIT_BYTES: usize = 1_048_576;

#[derive(Debug, Clone)]
pub struct Config {
    pub db_path: PathBuf,
    pub backup_dir: PathBuf,
    pub bind: SocketAddr,
    pub body_limit_bytes: usize,
    pub doc_limits: DocLimits,
}

impl Config {
    /// `SYNC_DB_PATH`, `SYNC_BACKUP_DIR` and `SYNC_BIND`, each with a default for the
    /// container layout.
    pub fn from_env() -> Result<Config, String> {
        let db_path = env_or("SYNC_DB_PATH", DEFAULT_DB_PATH);
        let backup_dir = env_or("SYNC_BACKUP_DIR", DEFAULT_BACKUP_DIR);
        let bind = env_or("SYNC_BIND", DEFAULT_BIND);
        let bind = bind
            .parse::<SocketAddr>()
            .map_err(|e| format!("SYNC_BIND `{bind}` is not a socket address: {e}"))?;
        Ok(Config {
            db_path: PathBuf::from(db_path),
            backup_dir: PathBuf::from(backup_dir),
            bind,
            body_limit_bytes: BODY_LIMIT_BYTES,
            doc_limits: DocLimits::default(),
        })
    }

    /// A configuration that keeps everything inside `dir`, for tests.
    pub fn for_tests(dir: &Path) -> Config {
        Config {
            db_path: dir.join("progress.sqlite"),
            backup_dir: dir.join("backups"),
            bind: SocketAddr::from(([127, 0, 0, 1], 0)),
            body_limit_bytes: BODY_LIMIT_BYTES,
            doc_limits: DocLimits::default(),
        }
    }
}

fn env_or(name: &str, default: &str) -> String {
    match std::env::var(name) {
        Ok(v) if !v.is_empty() => v,
        _ => default.to_string(),
    }
}
