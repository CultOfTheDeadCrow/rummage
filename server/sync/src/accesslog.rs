//! One access-log line per request (SYNC-10), written by our own middleware so the
//! content is exactly what we choose:
//!
//! `method`, the fixed `route` string, the `status`, the latency `ms` and, when the
//! `Authorization` header carried a well-formed key (known or not, so a 404 or a 403 is
//! tagged too), `key=` plus the first 8 hex characters of the key hash.
//!
//! What this module never touches: the request headers (so never the `Authorization`
//! value), the URI (so never a query or a raw path), the body. There is no
//! `tower-http` request-tracing layer and nothing here formats a `Debug` of a request.

use std::time::Instant;

use axum::extract::{MatchedPath, Request};
use axum::http::Method;
use axum::middleware::Next;
use axum::response::Response;

/// How many characters of the key hash may be logged.
const HASH_CHARS_LOGGED: usize = 8;

/// A response extension the handlers set once a well-formed key was read from the header,
/// whether or not the key is known. It holds at most the first 8 characters of `key_hash`, never the key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyTag(String);

impl KeyTag {
    /// Keep only the first 8 characters of a key hash.
    pub fn from_hash(key_hash: &str) -> KeyTag {
        KeyTag(key_hash.chars().take(HASH_CHARS_LOGGED).collect())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The route as a fixed string: one of the known routes, else `other`. The request's
/// own path is never echoed, so a key put in a URL cannot reach the log.
fn route_label(matched: Option<&MatchedPath>) -> &'static str {
    match matched.map(MatchedPath::as_str) {
        Some("/api/v1/health") => "/api/v1/health",
        Some("/api/v1/progress") => "/api/v1/progress",
        _ => "other",
    }
}

/// Only methods the service knows are named; anything else is `other`.
fn method_label(method: &Method) -> &'static str {
    match *method {
        Method::GET => "GET",
        Method::PUT => "PUT",
        Method::POST => "POST",
        Method::DELETE => "DELETE",
        Method::HEAD => "HEAD",
        Method::OPTIONS => "OPTIONS",
        Method::PATCH => "PATCH",
        _ => "other",
    }
}

/// The outermost middleware: time the request, then log one line.
pub async fn access_log(req: Request, next: Next) -> Response {
    let started = Instant::now();
    let method = method_label(req.method());
    let route = route_label(req.extensions().get::<MatchedPath>());
    let response = next.run(req).await;
    let status = response.status().as_u16();
    let ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    let key = response.extensions().get::<KeyTag>().map(KeyTag::as_str);
    tracing::info!(target: "access", method, route, status, ms, key);
    response
}
