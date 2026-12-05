//! The service's error type and how it reaches the client: a status and a short
//! machine code. Messages never contain the key or the Authorization value.

use axum::http::StatusCode;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ApiError {
    #[error("missing or malformed key")]
    BadKey,
    #[error("unknown key")]
    UnknownKey,
    #[error("invalid document")]
    InvalidDocument,
    /// `schemaVersion` is not one this service understands.
    #[error("unsupported schema version")]
    UnsupportedSchema,
    /// The request body is larger than the body limit.
    #[error("payload too large")]
    PayloadTooLarge,
    /// The incoming document has a timestamp more than 300 s in the future. Carries the
    /// server time in the fixed 24-character form so the client can show the skew.
    #[error("device clock is ahead")]
    ClockAhead { server_time: String },
    /// A per-IP limiter is empty. Carries whole seconds for the `Retry-After` header.
    #[error("rate limited")]
    RateLimited { retry_after_secs: u64 },
    /// A PUT would create a new key but carries no valid invite code (or none is configured).
    #[error("invite code required")]
    InviteRequired,
    /// A new key was refused because the global key count or stored-bytes cap is reached.
    #[error("capacity reached")]
    CapacityReached,
    #[error("internal error")]
    Internal,
}

impl ApiError {
    pub fn status(&self) -> StatusCode {
        match self {
            ApiError::BadKey => StatusCode::UNAUTHORIZED,
            ApiError::UnknownKey => StatusCode::NOT_FOUND,
            ApiError::InvalidDocument
            | ApiError::UnsupportedSchema
            | ApiError::ClockAhead { .. } => StatusCode::UNPROCESSABLE_ENTITY,
            ApiError::PayloadTooLarge => StatusCode::PAYLOAD_TOO_LARGE,
            ApiError::RateLimited { .. } => StatusCode::TOO_MANY_REQUESTS,
            ApiError::InviteRequired => StatusCode::FORBIDDEN,
            ApiError::CapacityReached => StatusCode::INSUFFICIENT_STORAGE,
            ApiError::Internal => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    pub fn code(&self) -> &'static str {
        match self {
            ApiError::BadKey => "bad_key",
            ApiError::UnknownKey => "unknown_key",
            ApiError::InvalidDocument => "invalid_document",
            ApiError::UnsupportedSchema => "unsupported_schema",
            ApiError::PayloadTooLarge => "payload_too_large",
            ApiError::ClockAhead { .. } => "clock_ahead",
            ApiError::RateLimited { .. } => "rate_limited",
            ApiError::InviteRequired => "invite_required",
            ApiError::CapacityReached => "capacity_reached",
            ApiError::Internal => "internal",
        }
    }
}

/// Anything that goes wrong inside the store (SQLite or a stored document that no
/// longer parses). The text can name a table or column but never a key.
#[derive(Debug, Error)]
pub enum StoreError {
    #[error("database error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("stored document is not valid JSON: {0}")]
    Json(#[from] serde_json::Error),
}
