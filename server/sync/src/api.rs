//! The HTTP surface: `GET /api/v1/health`, `GET` and `PUT /api/v1/progress`.
//!
//! The key is accepted only in `Authorization: Bearer`, hashed at once and never put
//! in a response, an error or a log line. There is no DELETE route: an old key's
//! document stays until the 18-month cleanup (D-10).

use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use axum::body::{Body, Bytes};
use axum::extract::rejection::BytesRejection;
use axum::extract::{ConnectInfo, DefaultBodyLimit, Request, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, RETRY_AFTER, X_CONTENT_TYPE_OPTIONS};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::middleware::{Next, from_fn, from_fn_with_state, map_response};
use axum::response::Response;
use axum::routing::get;
use axum::{Extension, Router};
use rusqlite::{Connection, TransactionBehavior};
use serde_json::json;
use time::OffsetDateTime;

use crate::accesslog::{KeyTag, access_log};
use crate::config::Config;
use crate::doc::{Document, ValidationError, format_iso, validate, within_size_limits};
use crate::error::{ApiError, StoreError};
use crate::keyauth::{invite_ok, key_hash};
use crate::limits::{ClientIp, Limiters, Refused, client_ip};
use crate::merge::{MergeError, merge_documents};
use crate::store::Store;

/// Where the handlers get "now" from. Tests inject a fixed instant.
pub type Clock = Arc<dyn Fn() -> OffsetDateTime + Send + Sync>;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<Connection>>,
    pub cfg: Arc<Config>,
    pub clock: Clock,
    /// The per-IP limiters, built from `cfg.rate_limits`. `main` starts their cleanup.
    pub limiters: Arc<Limiters>,
}

impl AppState {
    /// State that reads the system clock.
    pub fn new(conn: Connection, cfg: Config) -> AppState {
        AppState::with_clock(conn, cfg, Arc::new(OffsetDateTime::now_utc))
    }

    pub fn with_clock(conn: Connection, cfg: Config, clock: Clock) -> AppState {
        let limiters = Arc::new(Limiters::new(&cfg.rate_limits));
        AppState {
            db: Arc::new(Mutex::new(conn)),
            cfg: Arc::new(cfg),
            clock,
            limiters,
        }
    }
}

pub fn router(state: AppState) -> Router {
    let body_limit = state.cfg.body_limit_bytes;
    Router::new()
        .route("/api/v1/health", get(health))
        .route("/api/v1/progress", get(get_progress).put(put_progress))
        .layer(DefaultBodyLimit::max(body_limit))
        .layer(from_fn_with_state(state.clone(), general_limit))
        .layer(map_response(api_headers))
        // Outermost, so it sees the final status of every request, 429s included.
        .layer(from_fn(access_log))
        .with_state(state)
}

/// The all-routes limiter. It runs before routing's handlers, so a flood of anything,
/// unknown paths and health checks included, is refused with 429, and it hands the
/// client address to the handlers.
async fn general_limit(State(app): State<AppState>, mut req: Request, next: Next) -> Response {
    let peer = req
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|info| info.0);
    let ip = client_ip(req.headers(), peer);
    if let Err(refused) = app.limiters.check_general(ip) {
        return error_response(&rate_limited(refused));
    }
    req.extensions_mut().insert(ClientIp(ip));
    next.run(req).await
}

fn rate_limited(refused: Refused) -> ApiError {
    ApiError::RateLimited {
        retry_after_secs: refused.retry_after_secs,
    }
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
    let mut res = json_response(err.status(), body.to_string());
    // 429 carries `Retry-After` in whole seconds, from governor's not-until time.
    if let ApiError::RateLimited { retry_after_secs } = err {
        res.headers_mut()
            .insert(RETRY_AFTER, HeaderValue::from(*retry_after_secs));
    }
    res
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

async fn health(State(app): State<AppState>) -> Response {
    json_response(
        StatusCode::OK,
        json!({ "status": "ok", "build": app.cfg.build_id }).to_string(),
    )
}

async fn get_progress(
    State(app): State<AppState>,
    Extension(ClientIp(ip)): Extension<ClientIp>,
    headers: HeaderMap,
) -> Response {
    let Some(hash) = key_hash(&headers) else {
        return error_response(&ApiError::BadKey);
    };
    let tag = KeyTag::from_hash(&hash);
    let now = (app.clock)();
    let result = tokio::task::spawn_blocking(move || get_blocking(&app, &hash, now, ip)).await;
    let mut res = match result {
        Ok(Ok(doc)) => document_response(&doc),
        Ok(Err(err)) => error_response(&err),
        Err(_) => error_response(&ApiError::Internal),
    };
    res.extensions_mut().insert(tag);
    res
}

fn get_blocking(
    app: &AppState,
    hash: &str,
    now: OffsetDateTime,
    ip: IpAddr,
) -> Result<Document, ApiError> {
    let conn = lock(&app.db);
    let Some(doc) = Store::get(&conn, hash).map_err(|e| internal(&e))? else {
        // Only a miss spends the failed-lookup budget: a family's own syncs never do.
        return Err(match app.limiters.check_failed_get(ip) {
            Ok(()) => ApiError::UnknownKey,
            Err(refused) => rate_limited(refused),
        });
    };
    Store::touch(&conn, hash, &format_iso(now)).map_err(|e| internal(&e))?;
    Ok(doc)
}

async fn put_progress(
    State(app): State<AppState>,
    Extension(ClientIp(ip)): Extension<ClientIp>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Some(hash) = key_hash(&headers) else {
        return error_response(&ApiError::BadKey);
    };
    let tag = KeyTag::from_hash(&hash);
    // Only the verdict leaves this function; the header bytes are never kept.
    let invited = invite_ok(&headers, app.cfg.invite_code.as_ref());
    let mut res = put_authenticated(app, ip, hash, invited, body).await;
    res.extensions_mut().insert(tag);
    res
}

/// Everything after the key was accepted: body, validation, merge.
async fn put_authenticated(
    app: AppState,
    ip: IpAddr,
    hash: String,
    invited: bool,
    body: Result<Bytes, BytesRejection>,
) -> Response {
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
        tokio::task::spawn_blocking(move || put_blocking(&app, &hash, &incoming, now, ip, invited))
            .await;
    match result {
        Ok(Ok(merged)) => document_response(&merged),
        Ok(Err(err)) => error_response(&err),
        Err(_) => error_response(&ApiError::Internal),
    }
}

/// Read, merge and write in one `BEGIN IMMEDIATE` transaction under the connection
/// mutex, so two devices' concurrent PUTs cannot overwrite each other's merge. A merge
/// error drops the transaction, which rolls back: nothing is stored.
///
/// A key with no row yet goes through four steps, only once the merge has succeeded and
/// right before the insert: (1) the new-key rate limit, (2) the invite code (a missing or
/// wrong one spends the failed-lookup budget, then answers 403 `invite_required`),
/// (3) the global key and byte caps (507 `capacity_reached`), (4) the insert. Any refusal
/// drops the transaction, so nothing is stored. An existing key skips all four.
///
/// For every key the merged document is also held to the per-document limits, and an
/// existing key's write may not grow the stored bytes past the global byte cap; both
/// answer 413 `payload_too_large` (WR-01).
fn put_blocking(
    app: &AppState,
    hash: &str,
    incoming: &Document,
    now: OffsetDateTime,
    ip: IpAddr,
    invited: bool,
) -> Result<Document, ApiError> {
    let mut conn = lock(&app.db);
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| internal(&StoreError::from(e)))?;
    let stored = Store::get(&tx, hash).map_err(|e| internal(&e))?;
    let is_new_key = stored.is_none();
    let merged =
        merge_documents(&stored.unwrap_or_default(), incoming, now).map_err(|e| match e {
            MergeError::InvalidTimestamp => ApiError::InvalidDocument,
            MergeError::ClockAhead => ApiError::ClockAhead {
                server_time: format_iso(now),
            },
        })?;
    // The merge is the union of the stored and the incoming sets, so it can be larger than
    // either was allowed to be. Refuse a result over the per-document limits with the same
    // "too large" answer the client already handles (413, its `refused` copy). Nothing is
    // stored: the transaction is dropped.
    if !within_size_limits(&merged, &app.cfg.doc_limits) {
        return Err(ApiError::PayloadTooLarge);
    }
    let usage_before = Store::usage(&tx).map_err(|e| internal(&e))?;
    if is_new_key {
        app.limiters.check_new_key(ip).map_err(rate_limited)?;
        if !invited {
            return Err(match app.limiters.check_failed_get(ip) {
                Ok(()) => ApiError::InviteRequired,
                Err(refused) => rate_limited(refused),
            });
        }
        if usage_before.keys >= app.cfg.max_keys || usage_before.bytes >= app.cfg.max_total_bytes {
            return Err(ApiError::CapacityReached);
        }
    }
    Store::put(&tx, hash, &merged, &format_iso(now)).map_err(|e| internal(&e))?;
    if !is_new_key {
        // An existing key may not push the store over its byte cap by growing. A sync that
        // does not grow the document always goes through, even when the store is full.
        let usage_after = Store::usage(&tx).map_err(|e| internal(&e))?;
        if usage_after.bytes > app.cfg.max_total_bytes && usage_after.bytes > usage_before.bytes {
            return Err(ApiError::PayloadTooLarge);
        }
    }
    tx.commit().map_err(|e| internal(&StoreError::from(e)))?;
    Ok(merged)
}
