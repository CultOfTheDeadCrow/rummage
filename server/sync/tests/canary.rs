//! The log canary (SYNC-10, T-06-10): a valid-format key and a non-key bearer value are
//! sent through every status path with tracing captured into a buffer. Every request
//! must have exactly one access line, the 8-character hash prefix may appear for the
//! valid key, and neither raw value nor the word "authorization" may appear anywhere.
//!
//! The subscriber is installed with `set_default` (thread-local), and the tests use the
//! default current-thread runtime, so the access lines are written on this thread.

use std::io;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::Router;
use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use rummage_sync::api::{AppState, router};
use rummage_sync::config::{Config, RateLimits, TEST_INVITE_CODE};
use rummage_sync::doc::parse_iso;
use rummage_sync::store::Store;
use serde_json::json;
use sha2::{Digest, Sha256};
use tempfile::TempDir;
use tower::ServiceExt;
use tracing_subscriber::fmt::MakeWriter;

/// The canary: a valid 26-character Crockford key whose characters must never be logged.
const CANARY_KEY: &str = "7K3MQX9P4D2RW8NBT5VH6JCEZA";
/// A bearer value that is not a key at all.
const CANARY_TEXT: &str = "CANARY-NOT-A-KEY";

#[derive(Clone, Default)]
struct Capture(Arc<Mutex<Vec<u8>>>);

impl Capture {
    fn text(&self) -> String {
        String::from_utf8(self.0.lock().unwrap().clone()).unwrap()
    }
}

impl io::Write for Capture {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(buf);
        Ok(buf.len())
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl<'a> MakeWriter<'a> for Capture {
    type Writer = Capture;
    fn make_writer(&'a self) -> Capture {
        self.clone()
    }
}

/// Route tracing into a buffer for the life of the returned guard.
fn capture() -> (Capture, tracing::subscriber::DefaultGuard) {
    let buffer = Capture::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .with_max_level(tracing::Level::TRACE)
        .finish();
    let guard = tracing::subscriber::set_default(subscriber);
    (buffer, guard)
}

fn app(rl: RateLimits) -> (Router, TempDir) {
    let dir = TempDir::new().unwrap();
    let mut cfg = Config::for_tests(dir.path());
    cfg.rate_limits = rl;
    let conn = Store::open(&cfg.db_path).unwrap();
    let now = parse_iso("2026-12-02T10:00:00.000Z").unwrap();
    let state = AppState::with_clock(conn, cfg, Arc::new(move || now));
    (router(state), dir)
}

async fn send(app: &Router, method: &str, uri: &str, auth: Option<&str>, body: &str) -> StatusCode {
    let mut req = Request::builder().method(method).uri(uri);
    if let Some(value) = auth {
        req = req.header("authorization", value);
    }
    req = req.header("x-invite-code", TEST_INVITE_CODE);
    let res = app
        .clone()
        .oneshot(req.body(Body::from(body.to_string())).unwrap())
        .await
        .unwrap();
    let status = res.status();
    res.into_body().collect().await.unwrap();
    status
}

fn hash_prefix(key: &str) -> String {
    let hex: String = Sha256::digest(key.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    hex[..8].to_string()
}

fn access_lines(buffer: &Capture) -> Vec<String> {
    buffer
        .text()
        .lines()
        .filter(|line| line.contains("access"))
        .map(str::to_string)
        .collect()
}

fn valid_document() -> String {
    json!({ "schemaVersion": 1, "sets": { "10283-1": {
        "updatedAt": "2026-12-01T09:00:00.000Z",
        "deletedAt": null,
        "dataVersion": "2026-11-28",
        "onShoppingList": false,
        "currentPile": null,
        "found": [["3023", 71, 8]],
    } } })
    .to_string()
}

fn padded_empty_document(len: usize) -> String {
    let base = json!({ "schemaVersion": 1, "sets": {} }).to_string();
    format!("{base}{}", " ".repeat(len - base.len()))
}

fn assert_clean(buffer: &Capture) {
    let text = buffer.text();
    assert!(
        !text.contains(CANARY_KEY),
        "the raw key reached the log:\n{text}"
    );
    assert!(
        !text.contains(CANARY_TEXT),
        "the bearer text reached the log:\n{text}"
    );
    assert!(
        !text.to_lowercase().contains("authorization"),
        "the word authorization reached the log:\n{text}"
    );
    assert!(
        !text.to_lowercase().contains("bearer"),
        "bearer reached the log:\n{text}"
    );
}

#[tokio::test]
async fn the_canary_never_reaches_the_log_on_any_status_path() {
    let (buffer, _guard) = capture();
    let rl = RateLimits {
        failed_get_burst: 1,
        failed_get_period: Duration::from_secs(3_600),
        ..RateLimits::unlimited()
    };
    let (app, _dir) = app(rl);
    let valid = format!("Bearer {CANARY_KEY}");
    let not_a_key = format!("Bearer {CANARY_TEXT}");

    let steps: Vec<(StatusCode, &str, &str, Option<&str>, String)> = vec![
        // 404: a valid-format key that has no document, spends the failed-GET budget.
        (
            StatusCode::NOT_FOUND,
            "GET",
            "/api/v1/progress",
            Some(&valid),
            String::new(),
        ),
        // 429: the failed-GET budget of one is gone.
        (
            StatusCode::TOO_MANY_REQUESTS,
            "GET",
            "/api/v1/progress",
            Some(&valid),
            String::new(),
        ),
        // 200: create the document.
        (
            StatusCode::OK,
            "PUT",
            "/api/v1/progress",
            Some(&valid),
            valid_document(),
        ),
        // 413: one byte over the body limit.
        (
            StatusCode::PAYLOAD_TOO_LARGE,
            "PUT",
            "/api/v1/progress",
            Some(&valid),
            padded_empty_document(1_048_577),
        ),
        // 422: an unknown field.
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            "PUT",
            "/api/v1/progress",
            Some(&valid),
            r#"{"schemaVersion":1,"sets":{},"extra":1}"#.to_string(),
        ),
        // 401: a bearer value that is not a key.
        (
            StatusCode::UNAUTHORIZED,
            "GET",
            "/api/v1/progress",
            Some(&not_a_key),
            String::new(),
        ),
        (
            StatusCode::UNAUTHORIZED,
            "PUT",
            "/api/v1/progress",
            Some(&not_a_key),
            valid_document(),
        ),
        // 200 again, a success after the failures.
        (
            StatusCode::OK,
            "GET",
            "/api/v1/progress",
            Some(&valid),
            String::new(),
        ),
    ];

    for (want, method, uri, auth, body) in &steps {
        let got = send(&app, method, uri, *auth, body).await;
        assert_eq!(got, *want, "{method} {uri}");
    }

    let lines = access_lines(&buffer);
    assert_eq!(
        lines.len(),
        steps.len(),
        "one access line per request:\n{lines:#?}"
    );
    for (line, (want, method, ..)) in lines.iter().zip(&steps) {
        assert!(
            line.contains(&format!("status={}", want.as_u16())),
            "{line}"
        );
        assert!(line.contains(&format!("method=\"{method}\"")), "{line}");
        assert!(line.contains("route=\"/api/v1/progress\""), "{line}");
        assert!(line.contains("ms="), "{line}");
    }

    // Authenticated lines carry exactly the 8-character hash prefix; 401 lines carry none.
    let prefix = hash_prefix(CANARY_KEY);
    let full_hash: String = Sha256::digest(CANARY_KEY.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    for (line, (want, ..)) in lines.iter().zip(&steps) {
        if *want == StatusCode::UNAUTHORIZED {
            assert!(!line.contains("key="), "a 401 line has a key field: {line}");
        } else {
            assert!(line.contains(&format!("key=\"{prefix}\"")), "{line}");
        }
    }
    let text = buffer.text();
    assert!(!text.contains(&full_hash), "the full hash was logged");
    assert!(
        !text.contains(&full_hash[..9]),
        "more than 8 hash characters were logged"
    );
    assert_clean(&buffer);
}

#[tokio::test]
async fn the_route_is_a_fixed_string_and_the_query_is_never_logged() {
    let (buffer, _guard) = capture();
    let (app, _dir) = app(RateLimits::unlimited());

    // An unknown path with the canary in its query and in its path.
    let uris = [
        format!("/api/v1/progress-x?key={CANARY_KEY}"),
        format!("/api/v1/{CANARY_KEY}"),
        format!("/{CANARY_TEXT}"),
        format!("/api/v1/progress?key={CANARY_KEY}&authorization=Bearer%20{CANARY_KEY}"),
        "/api/v1/health".to_string(),
    ];
    for uri in &uris {
        send(&app, "GET", uri, None, "").await;
    }
    let lines = access_lines(&buffer);
    assert_eq!(lines.len(), uris.len(), "{lines:#?}");
    assert!(lines[0].contains("route=\"other\""), "{}", lines[0]);
    assert!(lines[1].contains("route=\"other\""), "{}", lines[1]);
    assert!(lines[2].contains("route=\"other\""), "{}", lines[2]);
    assert!(
        lines[3].contains("route=\"/api/v1/progress\""),
        "{}",
        lines[3]
    );
    assert!(
        lines[4].contains("route=\"/api/v1/health\""),
        "{}",
        lines[4]
    );
    for line in &lines {
        assert!(
            !line.contains("key="),
            "no key field without authentication: {line}"
        );
        assert!(!line.contains('?'), "a query reached the log: {line}");
    }
    assert_clean(&buffer);
}

#[tokio::test]
async fn malformed_authorization_values_are_401_and_their_line_has_no_key_field() {
    let (buffer, _guard) = capture();
    let (app, _dir) = app(RateLimits::unlimited());

    let lower = CANARY_KEY.to_lowercase();
    let values: Vec<Option<String>> = vec![
        None,
        Some(String::new()),
        Some("Bearer ".to_string()),
        Some("Bearer".to_string()),
        Some(format!("Bearer {lower}")),
        Some(format!("Bearer {}", &CANARY_KEY[..25])),
        Some(format!("Bearer {CANARY_KEY}A")),
        Some(format!("Basic {CANARY_KEY}")),
        Some(CANARY_KEY.to_string()),
    ];
    for value in &values {
        let status = send(&app, "GET", "/api/v1/progress", value.as_deref(), "").await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{value:?}");
    }
    let lines = access_lines(&buffer);
    assert_eq!(lines.len(), values.len(), "{lines:#?}");
    for line in &lines {
        assert!(line.contains("status=401"), "{line}");
        assert!(!line.contains("key="), "{line}");
    }
    let text = buffer.text();
    assert!(
        !text.contains(CANARY_KEY) && !text.contains(&lower),
        "{text}"
    );
    assert!(!text.to_lowercase().contains("authorization"), "{text}");
}

#[tokio::test]
async fn the_key_of_a_rate_limited_or_refused_request_is_not_logged_either() {
    let (buffer, _guard) = capture();
    let rl = RateLimits {
        general_burst: 2,
        general_per_sec: 1,
        ..RateLimits::unlimited()
    };
    let (app, _dir) = app(rl);
    let auth = format!("Bearer {CANARY_KEY}");
    let mut statuses = Vec::new();
    for _ in 0..4 {
        statuses.push(send(&app, "GET", "/api/v1/progress", Some(&auth), "").await);
    }
    assert!(
        statuses.contains(&StatusCode::TOO_MANY_REQUESTS),
        "{statuses:?}"
    );
    assert_eq!(access_lines(&buffer).len(), 4);
    assert_clean(&buffer);
}

/// The invite code, right or wrong, is never logged.
#[tokio::test]
async fn the_invite_code_never_reaches_the_log() {
    const CANARY_INVITE: &str = "CANARY-INVITE-CODE";
    let (buffer, _guard) = capture();
    let (app, _dir) = app(RateLimits::unlimited());
    let auth = format!("Bearer {CANARY_KEY}");

    let req = Request::builder()
        .method("PUT")
        .uri("/api/v1/progress")
        .header("authorization", &auth)
        .header("x-invite-code", CANARY_INVITE);
    let res = app
        .clone()
        .oneshot(req.body(Body::from(valid_document())).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::FORBIDDEN);
    res.into_body().collect().await.unwrap();

    let status = send(
        &app,
        "PUT",
        "/api/v1/progress",
        Some(&auth),
        &valid_document(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let text = buffer.text();
    assert!(
        !text.contains(CANARY_INVITE),
        "a wrong invite was logged:\n{text}"
    );
    assert!(
        !text.contains(TEST_INVITE_CODE),
        "the invite was logged:\n{text}"
    );
    assert_clean(&buffer);
}
