//! Reading the sync key from `Authorization: Bearer <key>` and hashing it.
//!
//! The raw key only ever exists as a borrowed slice of the header inside `key_hash`:
//! no struct holds it, nothing derives `Debug` over it, and it is never logged.

use axum::http::{HeaderMap, header::AUTHORIZATION};
use sha2::{Digest, Sha256};

/// A key is 128 bits as 26 Crockford base32 characters.
pub const KEY_LEN: usize = 26;

/// Crockford base32: 0-9 and A-Z without I, L, O and U. Upper case only; the client
/// cleans what the user types, the server does not.
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/// The lowercase hex SHA-256 (64 characters) of the 26 key characters, or `None` when
/// the header is missing, is not `Bearer <key>` or the key is malformed.
pub fn key_hash(headers: &HeaderMap) -> Option<String> {
    let value = headers.get(AUTHORIZATION)?.to_str().ok()?;
    let key = value.strip_prefix("Bearer ")?.as_bytes();
    if key.len() != KEY_LEN || !key.iter().all(|b| ALPHABET.contains(b)) {
        return None;
    }
    let digest = Sha256::digest(key);
    Some(digest.iter().map(|b| format!("{b:02x}")).collect())
}
