//! The HTTP surface: `GET /api/v1/health`, `GET` and `PUT /api/v1/progress`.
//!
//! The key is accepted only in `Authorization: Bearer`, hashed at once and never put
//! in a response, an error or a log line. There is no DELETE route: an old key's
//! document stays until the 18-month cleanup (D-10).

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::rejection::BytesRejection;
use axum::extract::{DefaultBodyLimit, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, X_CONTENT_TYPE_OPTIONS};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::middleware::map_response;
use axum::response::Response;
use axum::routing::get;
use rusqlite::{Connection, TransactionBehavior};
use serde_json::json;
use time::OffsetDateTime;

use crate::config::Config;
use crate::doc::{Document, ValidationError, format_iso, validate};
use crate::error::{ApiError, StoreError};
use crate::keyauth::key_hash;
use crate::merge::{MergeError, merge_documents};
use crate::store::Store;

/// Where the handlers get "now" from. Tests inject a fixed instant.
pub type Clock = Arc<dyn Fn() -> OffsetDateTime + Send + Sync>;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<Connection>>,
    pub cfg: Arc<Config>,
    pub clock: Clock,
}

impl AppState {
    /// State that reads the system clock.
    pub fn new(conn: Connection, cfg: Config) -> AppState {
        AppState::with_clock(conn, cfg, Arc::new(OffsetDateTime::now_utc))
    }

    pub fn with_clock(conn: Connection, cfg: Config, clock: Clock) -> AppState {
        AppState {
            db: Arc::new(Mutex::new(conn)),
            cfg: Arc::new(cfg),
            clock,
        }
    }
}

pub fn router(state: AppState) -> Router {
    let body_limit = state.cfg.body_limit_bytes;
    Router::new()
        .route("/api/v1/health", get(health))
        .route("/api/v1/progress", get(get_progress).put(put_progress))
        .layer(DefaultBodyLimit::max(body_limit))
        .layer(map_response(api_headers))
        .with_state(state)
}

/// Every response, errors and unknown routes included, is uncacheable and not sniffable.
async fn api_headers(mut res: Response) -> Response {
    let headers = res.headers_mut();
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    res
}

fn json_response(status: StatusCode, body: String) -> Response {
    let mut res = Response::new(Body::from(body));
    *res.status_mut() = status;
    res.headers_mut()
        .insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    res
}

fn error_response(err: &ApiError) -> Response {
    let body = match err {
        ApiError::ClockAhead { server_time } => {
            json!({ "error": err.code(), "serverTime": server_time })
        }
        _ => json!({ "error": err.code() }),
    };
    json_response(err.status(), body.to_string())
}

fn document_response(doc: &Document) -> Response {
    match serde_json::to_string(doc) {
        Ok(text) => json_response(StatusCode::OK, text),
        Err(e) => {
            tracing::error!(error = %e, "could not serialise a document");
            error_response(&ApiError::Internal)
        }
    }
}

/// Log a failure without any request data, then answer 500.
fn internal(err: &StoreError) -> ApiError {
    tracing::error!(error = %err, "store failure");
    ApiError::Internal
}

fn lock(db: &Mutex<Connection>) -> MutexGuard<'_, Connection> {
    // A panic in an earlier request rolled its transaction back; the connection is fine.
    db.lock().unwrap_or_else(PoisonError::into_inner)
}

async fn health() -> Response {
    json_response(StatusCode::OK, json!({ "status": "ok" }).to_string())
}

async fn get_progress(State(app): State<AppState>, headers: HeaderMap) -> Response {
    let Some(hash) = key_hash(&headers) else {
        return error_response(&ApiError::BadKey);
    };
    let now = (app.clock)();
    let result = tokio::task::spawn_blocking(move || get_blocking(&app, &hash, now)).await;
    match result {
        Ok(Ok(doc)) => document_response(&doc),
        Ok(Err(err)) => error_response(&err),
        Err(_) => error_response(&ApiError::Internal),
    }
}

fn get_blocking(app: &AppState, hash: &str, now: OffsetDateTime) -> Result<Document, ApiError> {
    let conn = lock(&app.db);
    let doc = Store::get(&conn, hash)
        .map_err(|e| internal(&e))?
        .ok_or(ApiError::UnknownKey)?;
    Store::touch(&conn, hash, &format_iso(now)).map_err(|e| internal(&e))?;
    Ok(doc)
}

async fn put_progress(
    State(app): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Some(hash) = key_hash(&headers) else {
        return error_response(&ApiError::BadKey);
    };
    // The body limit trips while the extractor reads: a JSON 413 `payload_too_large`,
    // never axum's plain text.
    let body = match body {
        Ok(body) => body,
        Err(rejection) if rejection.status() == StatusCode::PAYLOAD_TOO_LARGE => {
            return error_response(&ApiError::PayloadTooLarge);
        }
        Err(_) => return error_response(&ApiError::InvalidDocument),
    };
    let incoming: Document = match serde_json::from_slice(&body) {
        Ok(doc) => doc,
        Err(_) => return error_response(&ApiError::InvalidDocument),
    };
    if let Err(err) = validate(&incoming, &app.cfg.doc_limits) {
        return error_response(&match err {
            ValidationError::UnsupportedSchema => ApiError::UnsupportedSchema,
            ValidationError::Invalid => ApiError::InvalidDocument,
        });
    }
    let now = (app.clock)();
    let result =
        tokio::task::spawn_blocking(move || put_blocking(&app, &hash, &incoming, now)).await;
    match result {
        Ok(Ok(merged)) => document_response(&merged),
        Ok(Err(err)) => error_response(&err),
        Err(_) => error_response(&ApiError::Internal),
    }
}

/// Read, merge and write in one `BEGIN IMMEDIATE` transaction under the connection
/// mutex, so two devices' concurrent PUTs cannot overwrite each other's merge. A merge
/// error drops the transaction, which rolls back: nothing is stored.
fn put_blocking(
    app: &AppState,
    hash: &str,
    incoming: &Document,
    now: OffsetDateTime,
) -> Result<Document, ApiError> {
    let mut conn = lock(&app.db);
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| internal(&StoreError::from(e)))?;
    let stored = Store::get(&tx, hash)
        .map_err(|e| internal(&e))?
        .unwrap_or_default();
    let merged = merge_documents(&stored, incoming, now).map_err(|e| match e {
        MergeError::InvalidTimestamp => ApiError::InvalidDocument,
        MergeError::ClockAhead => ApiError::ClockAhead {
            server_time: format_iso(now),
        },
    })?;
    Store::put(&tx, hash, &merged, &format_iso(now)).map_err(|e| internal(&e))?;
    tx.commit().map_err(|e| internal(&StoreError::from(e)))?;
    Ok(merged)
}
