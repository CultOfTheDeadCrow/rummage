//! Service configuration, read from the environment. The size limits are constants
//! with defaults held in the struct, so tests can shrink them.

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::doc::DocLimits;

const DEFAULT_DB_PATH: &str = "/data/progress.sqlite";
const DEFAULT_BACKUP_DIR: &str = "/data/backups";
const DEFAULT_BIND: &str = "0.0.0.0:8080";
const DEFAULT_BUILD_ID: &str = "dev";

/// The request body limit, 1 MiB (D-23, replacing the 512 KB of the requirements).
/// A fully found 1,500-part set is 17 to 27 KB, so this is far above real use.
pub const BODY_LIMIT_BYTES: usize = 1_048_576;

/// Per-IP limits (RESEARCH A7, Claude's discretion). Each `*_burst` is how many events a
/// fresh client may make at once; the `*_period` is how long one spent event takes to
/// come back. Tests inject tiny bursts and periods of at least an hour so nothing
/// refills while a test runs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RateLimits {
    /// Every route: requests per second that come back.
    pub general_per_sec: u32,
    pub general_burst: u32,
    /// A PUT that would create a new key.
    pub new_key_burst: u32,
    pub new_key_period: Duration,
    /// A GET that answers 404.
    pub failed_get_burst: u32,
    pub failed_get_period: Duration,
}

impl Default for RateLimits {
    fn default() -> Self {
        RateLimits {
            general_per_sec: 5,
            general_burst: 30,
            new_key_burst: 5,
            new_key_period: Duration::from_secs(12 * 60),
            failed_get_burst: 10,
            failed_get_period: Duration::from_secs(60),
        }
    }
}

impl RateLimits {
    /// Limits so high that a test never meets them unless it asks to.
    pub fn unlimited() -> RateLimits {
        RateLimits {
            general_per_sec: 1_000,
            general_burst: 1_000_000,
            new_key_burst: 1_000_000,
            new_key_period: Duration::from_secs(1),
            failed_get_burst: 1_000_000,
            failed_get_period: Duration::from_secs(1),
        }
    }
}

#[derive(Debug, Clone)]
pub struct Config {
    pub db_path: PathBuf,
    pub backup_dir: PathBuf,
    pub bind: SocketAddr,
    /// The deployed build, from `SYNC_BUILD_ID`; health reports it so a deploy can be waited for.
    pub build_id: String,
    pub body_limit_bytes: usize,
    pub doc_limits: DocLimits,
    pub rate_limits: RateLimits,
}

impl Config {
    /// `SYNC_DB_PATH`, `SYNC_BACKUP_DIR`, `SYNC_BIND` and `SYNC_BUILD_ID`, each with a default for the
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
            build_id: env_or("SYNC_BUILD_ID", DEFAULT_BUILD_ID),
            body_limit_bytes: BODY_LIMIT_BYTES,
            doc_limits: DocLimits::default(),
            rate_limits: RateLimits::default(),
        })
    }

    /// A configuration that keeps everything inside `dir`, for tests. The rate limits are
    /// effectively off; a test that wants them sets `rate_limits` itself.
    pub fn for_tests(dir: &Path) -> Config {
        Config {
            db_path: dir.join("progress.sqlite"),
            backup_dir: dir.join("backups"),
            bind: SocketAddr::from(([127, 0, 0, 1], 0)),
            build_id: DEFAULT_BUILD_ID.to_string(),
            body_limit_bytes: BODY_LIMIT_BYTES,
            doc_limits: DocLimits::default(),
            rate_limits: RateLimits::unlimited(),
        }
    }
}

fn env_or(name: &str, default: &str) -> String {
    match std::env::var(name) {
        Ok(v) if !v.is_empty() => v,
        _ => default.to_string(),
    }
}
