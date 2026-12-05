//! The SQLite store: one row per key hash holding the whole document as JSON text.
//!
//! Only the SHA-256 hex of the key is ever written. Every statement uses bound
//! parameters. `get`, `put` and `touch` take a `&Connection`; a `&Transaction`
//! dereferences to one, so the handler can run read, merge and write in one
//! `BEGIN IMMEDIATE` transaction.

use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};

use crate::doc::Document;
use crate::error::StoreError;

/// Schema version stored in `PRAGMA user_version` on a new file.
const SCHEMA_USER_VERSION: i64 = 1;

pub struct Store;

/// How much the store holds, for the global caps.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Usage {
    /// Number of stored keys.
    pub keys: u64,
    /// Total bytes of stored document text.
    pub bytes: u64,
}

impl Store {
    /// Open (or create) the database in WAL mode and make sure the table exists.
    pub fn open(path: &Path) -> Result<Connection, StoreError> {
        let conn = Connection::open(path)?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA synchronous=NORMAL;
             PRAGMA busy_timeout=5000;",
        )?;
        let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS progress (
                 key_hash       TEXT PRIMARY KEY,
                 doc            TEXT NOT NULL,
                 created_at     TEXT NOT NULL,
                 updated_at     TEXT NOT NULL,
                 last_access_at TEXT NOT NULL
             );",
        )?;
        if version == 0 {
            conn.pragma_update(None, "user_version", SCHEMA_USER_VERSION)?;
        }
        Ok(conn)
    }

    /// The stored document for a key hash, if the key is known.
    pub fn get(conn: &Connection, key_hash: &str) -> Result<Option<Document>, StoreError> {
        let text: Option<String> = conn
            .query_row(
                "SELECT doc FROM progress WHERE key_hash = ?1",
                params![key_hash],
                |row| row.get(0),
            )
            .optional()?;
        match text {
            Some(text) => Ok(Some(serde_json::from_str(&text)?)),
            None => Ok(None),
        }
    }

    /// Insert a new row (created_at = now) or replace the document of an existing one.
    pub fn put(
        conn: &Connection,
        key_hash: &str,
        doc: &Document,
        now_iso: &str,
    ) -> Result<(), StoreError> {
        let text = serde_json::to_string(doc)?;
        conn.execute(
            "INSERT INTO progress (key_hash, doc, created_at, updated_at, last_access_at)
             VALUES (?1, ?2, ?3, ?3, ?3)
             ON CONFLICT(key_hash) DO UPDATE SET
                 doc = excluded.doc,
                 updated_at = excluded.updated_at,
                 last_access_at = excluded.last_access_at",
            params![key_hash, text, now_iso],
        )?;
        Ok(())
    }

    /// The number of keys and the total bytes of their documents. The `CAST` makes
    /// `length` count bytes rather than characters.
    pub fn usage(conn: &Connection) -> Result<Usage, StoreError> {
        let (keys, bytes): (i64, i64) = conn.query_row(
            "SELECT COUNT(*), COALESCE(SUM(length(CAST(doc AS BLOB))), 0) FROM progress",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        Ok(Usage {
            keys: u64::try_from(keys).unwrap_or(0),
            bytes: u64::try_from(bytes).unwrap_or(0),
        })
    }

    /// Record that the key was used, without touching the document.
    pub fn touch(conn: &Connection, key_hash: &str, now_iso: &str) -> Result<(), StoreError> {
        conn.execute(
            "UPDATE progress SET last_access_at = ?2 WHERE key_hash = ?1",
            params![key_hash, now_iso],
        )?;
        Ok(())
    }
}
