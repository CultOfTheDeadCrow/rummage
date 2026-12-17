//! Reading the sync key from `Authorization: Bearer <key>` and hashing it.
//!
//! The raw key only ever exists as a borrowed slice of the header inside `key_hash`:
//! no struct holds it, nothing derives `Debug` over it, and it is never logged.
//!
//! The invite value is handled the same way: only its SHA-256 digest is kept, it is
//! compared in constant time, and it is never stored as text, logged or echoed.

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

/// The request header that carries the family invite code on a PUT.
pub const INVITE_HEADER: &str = "x-invite-code";

/// The shortest invite code the server will run with, in bytes. Real codes are generated
/// and long; this only stops a typo or a placeholder from guarding new keys.
pub const INVITE_MIN_LEN: usize = 12;

/// The longest invite code, in bytes. A longer header is refused without being hashed.
pub const INVITE_MAX_LEN: usize = 128;

/// The configured invite code, held as its SHA-256 digest only. The text is never kept,
/// and `Debug` is written by hand so no `{:?}` of the config can show anything.
#[derive(Clone)]
pub struct InviteCode {
    digest: [u8; 32],
}

impl std::fmt::Debug for InviteCode {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("InviteCode(..)")
    }
}

impl InviteCode {
    /// `Some` only when `raw` is `INVITE_MIN_LEN` to `INVITE_MAX_LEN` bytes of visible
    /// ASCII (`!`..`~`, so no spaces). Anything else is not a usable code.
    pub fn parse(raw: &str) -> Option<InviteCode> {
        let bytes = raw.as_bytes();
        if bytes.len() < INVITE_MIN_LEN || bytes.len() > INVITE_MAX_LEN {
            return None;
        }
        if !bytes.iter().all(|b| (b'!'..=b'~').contains(b)) {
            return None;
        }
        Some(InviteCode {
            digest: Sha256::digest(bytes).into(),
        })
    }
}

/// Does the request carry the configured invite code? `false` when none is configured
/// (fail closed) or the header is missing, empty or too long. Both sides are hashed and
/// the two fixed-length digests are compared without an early exit, so the time taken
/// does not depend on how much of the code was right.
pub fn invite_ok(headers: &HeaderMap, expected: Option<&InviteCode>) -> bool {
    let Some(expected) = expected else {
        return false;
    };
    let Some(value) = headers.get(INVITE_HEADER) else {
        return false;
    };
    let bytes = value.as_bytes();
    if bytes.is_empty() || bytes.len() > INVITE_MAX_LEN {
        return false;
    }
    let presented: [u8; 32] = Sha256::digest(bytes).into();
    let mut diff = 0u8;
    for (a, b) in presented.iter().zip(expected.digest.iter()) {
        diff |= a ^ b;
    }
    std::hint::black_box(diff) == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_short_invite_code_is_not_usable() {
        assert!(InviteCode::parse("").is_none());
        assert!(InviteCode::parse("a").is_none());
        assert!(InviteCode::parse(&"x".repeat(INVITE_MIN_LEN - 1)).is_none());
        assert!(InviteCode::parse(&"x".repeat(INVITE_MIN_LEN)).is_some());
    }

    #[test]
    fn a_long_or_non_visible_invite_code_is_not_usable() {
        assert!(InviteCode::parse(&"x".repeat(INVITE_MAX_LEN)).is_some());
        assert!(InviteCode::parse(&"x".repeat(INVITE_MAX_LEN + 1)).is_none());
        assert!(InviteCode::parse("has a space in it").is_none());
    }
}
