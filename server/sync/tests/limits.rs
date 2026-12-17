//! Rate-limit integration tests (SYNC-09, SYNC-12). The router runs in-process. Every
//! limiter gets a tiny burst and a refill period of at least one hour, so no token
//! comes back while a test runs and the outcome is deterministic.

use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, Request, StatusCode};
use http_body_util::BodyExt;
use rummage_sync::api::{AppState, router};
use rummage_sync::config::{Config, RateLimits, TEST_INVITE_CODE};
use rummage_sync::doc::parse_iso;
use rummage_sync::store::Store;
use serde_json::{Value, json};
use tempfile::TempDir;
use tower::ServiceExt;

const KEY_1: &str = "7K3MQX9P4D2RW8NBT5VH6JCEZA";
const KEY_2: &str = "0123456789ABCDEFGHJKMNPQRS";
const KEY_3: &str = "ZZZZZZZZZZZZZZZZZZZZZZZZZZ";
const KEY_4: &str = "ABCDEFGHJKMNPQRSTVWXYZ0123";

const NOW: &str = "2026-12-02T10:00:00.000Z";
const HOUR: Duration = Duration::from_secs(3_600);

const IP_A: &str = "203.0.113.10";
const IP_B: &str = "203.0.113.20";

struct Harness {
    app: Router,
    db_path: std::path::PathBuf,
    _dir: TempDir,
}

/// Limits that are off, except what the test overrides.
fn limits(edit: impl FnOnce(&mut RateLimits)) -> RateLimits {
    let mut rl = RateLimits::unlimited();
    // At least an hour per refill: nothing comes back during a test.
    rl.general_per_sec = 1;
    rl.new_key_period = HOUR;
    rl.failed_get_period = HOUR;
    edit(&mut rl);
    rl
}

fn harness(rl: RateLimits) -> Harness {
    let dir = TempDir::new().unwrap();
    let mut cfg = Config::for_tests(dir.path());
    cfg.rate_limits = rl;
    let db_path = cfg.db_path.clone();
    let conn = Store::open(&db_path).unwrap();
    let now = parse_iso(NOW).unwrap();
    let state = AppState::with_clock(conn, cfg, Arc::new(move || now));
    Harness {
        app: router(state),
        db_path,
        _dir: dir,
    }
}

struct Reply {
    status: StatusCode,
    headers: HeaderMap,
    body: String,
}

impl Reply {
    fn json(&self) -> Value {
        serde_json::from_str(&self.body).unwrap_or_else(|e| panic!("not JSON ({e}): {}", self.body))
    }
}

async fn send(
    h: &Harness,
    method: &str,
    uri: &str,
    key: Option<&str>,
    xff: Option<&str>,
    body: &str,
) -> Reply {
    send_invite(h, method, uri, key, xff, Some(TEST_INVITE_CODE), body).await
}

async fn send_invite(
    h: &Harness,
    method: &str,
    uri: &str,
    key: Option<&str>,
    xff: Option<&str>,
    invite: Option<&str>,
    body: &str,
) -> Reply {
    let mut req = Request::builder().method(method).uri(uri);
    if let Some(key) = key {
        req = req.header("authorization", format!("Bearer {key}"));
    }
    if let Some(invite) = invite {
        req = req.header("x-invite-code", invite);
    }
    if let Some(xff) = xff {
        req = req.header("x-forwarded-for", xff);
    }
    let res = h
        .app
        .clone()
        .oneshot(req.body(Body::from(body.to_string())).unwrap())
        .await
        .unwrap();
    let status = res.status();
    let headers = res.headers().clone();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    Reply {
        status,
        headers,
        body: String::from_utf8(bytes.to_vec()).unwrap(),
    }
}

fn empty_doc() -> String {
    json!({ "schemaVersion": 1, "sets": {} }).to_string()
}

fn doc_with_set() -> String {
    json!({
        "schemaVersion": 1,
        "sets": { "10283-1": {
            "updatedAt": "2026-12-01T09:00:00.000Z",
            "deletedAt": null,
            "dataVersion": "2026-11-28",
            "onShoppingList": false,
            "currentPile": null,
            "found": [["3023", 71, 8]],
        } },
    })
    .to_string()
}

async fn put(h: &Harness, key: &str, ip: Option<&str>, body: &str) -> Reply {
    send(h, "PUT", "/api/v1/progress", Some(key), ip, body).await
}

async fn get(h: &Harness, key: &str, ip: Option<&str>) -> Reply {
    send(h, "GET", "/api/v1/progress", Some(key), ip, "").await
}

fn row_count(h: &Harness) -> i64 {
    let conn = rusqlite::Connection::open(&h.db_path).unwrap();
    conn.query_row("SELECT COUNT(*) FROM progress", [], |r| r.get(0))
        .unwrap()
}

fn assert_rate_limited(reply: &Reply) {
    assert_eq!(
        reply.status,
        StatusCode::TOO_MANY_REQUESTS,
        "{}",
        reply.body
    );
    assert_eq!(reply.json(), json!({ "error": "rate_limited" }));
    let retry: u64 = reply.headers["retry-after"]
        .to_str()
        .unwrap()
        .parse()
        .expect("Retry-After is whole seconds");
    assert!(retry >= 1, "Retry-After must be at least one second");
    assert_eq!(reply.headers["cache-control"], "no-store");
    assert_eq!(reply.headers["x-content-type-options"], "nosniff");
    assert_eq!(reply.headers["content-type"], "application/json");
}

/// The spec's "rate limit" integration test: with a new-key burst of 2 the third new
/// key from one IP is refused with 429 and Retry-After, and no row is created for it.
#[tokio::test]
async fn the_third_new_key_from_one_ip_is_429_and_creates_no_row() {
    let h = harness(limits(|rl| rl.new_key_burst = 2));
    assert_eq!(
        put(&h, KEY_1, Some(IP_A), &empty_doc()).await.status,
        StatusCode::OK
    );
    assert_eq!(
        put(&h, KEY_2, Some(IP_A), &empty_doc()).await.status,
        StatusCode::OK
    );

    let refused = put(&h, KEY_3, Some(IP_A), &empty_doc()).await;
    assert_rate_limited(&refused);
    assert_eq!(row_count(&h), 2, "a refused new-key PUT created a row");

    // The third key really is unknown.
    let lookup = get(&h, KEY_3, Some(IP_A)).await;
    assert_eq!(lookup.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_put_to_an_existing_key_never_uses_the_new_key_budget() {
    let h = harness(limits(|rl| rl.new_key_burst = 1));
    assert_eq!(
        put(&h, KEY_1, Some(IP_A), &empty_doc()).await.status,
        StatusCode::OK
    );
    // The budget is spent, a second new key is refused...
    assert_rate_limited(&put(&h, KEY_2, Some(IP_A), &empty_doc()).await);
    // ...but the family's normal syncing to its own key goes on, as often as it likes.
    for _ in 0..5 {
        let reply = put(&h, KEY_1, Some(IP_A), &doc_with_set()).await;
        assert_eq!(reply.status, StatusCode::OK, "{}", reply.body);
    }
}

#[tokio::test]
async fn failed_gets_are_limited_and_successful_gets_never_are() {
    let h = harness(limits(|rl| rl.failed_get_burst = 3));
    assert_eq!(
        put(&h, KEY_1, Some(IP_A), &empty_doc()).await.status,
        StatusCode::OK
    );

    for _ in 0..4 {
        assert_eq!(get(&h, KEY_1, Some(IP_A)).await.status, StatusCode::OK);
    }
    for _ in 0..3 {
        assert_eq!(
            get(&h, KEY_2, Some(IP_A)).await.status,
            StatusCode::NOT_FOUND
        );
    }
    assert_rate_limited(&get(&h, KEY_2, Some(IP_A)).await);
    // A guess that hits is still served, and so is the family's own key.
    for _ in 0..4 {
        assert_eq!(get(&h, KEY_1, Some(IP_A)).await.status, StatusCode::OK);
    }
}

#[tokio::test]
async fn a_bad_key_format_does_not_use_the_failed_get_budget() {
    let h = harness(limits(|rl| rl.failed_get_burst = 1));
    for _ in 0..5 {
        let reply = send(&h, "GET", "/api/v1/progress", Some("nope"), Some(IP_A), "").await;
        assert_eq!(reply.status, StatusCode::UNAUTHORIZED);
    }
    // The single failed-GET token is still there.
    assert_eq!(
        get(&h, KEY_1, Some(IP_A)).await.status,
        StatusCode::NOT_FOUND
    );
    assert_rate_limited(&get(&h, KEY_1, Some(IP_A)).await);
}

#[tokio::test]
async fn another_ip_has_its_own_buckets() {
    let h = harness(limits(|rl| {
        rl.new_key_burst = 1;
        rl.failed_get_burst = 1;
    }));
    assert_eq!(
        put(&h, KEY_1, Some(IP_A), &empty_doc()).await.status,
        StatusCode::OK
    );
    assert_rate_limited(&put(&h, KEY_2, Some(IP_A), &empty_doc()).await);
    assert_eq!(
        get(&h, KEY_3, Some(IP_A)).await.status,
        StatusCode::NOT_FOUND
    );
    assert_rate_limited(&get(&h, KEY_3, Some(IP_A)).await);

    // IP B is untouched.
    assert_eq!(
        put(&h, KEY_2, Some(IP_B), &empty_doc()).await.status,
        StatusCode::OK
    );
    assert_eq!(
        get(&h, KEY_3, Some(IP_B)).await.status,
        StatusCode::NOT_FOUND
    );
}

/// WR-02: every address in one IPv6 /64 shares one bucket, so rotating the low 64 bits
/// does not refill the new-key or failed-lookup budgets. A different /64 is separate.
#[tokio::test]
async fn ipv6_clients_are_limited_per_64_prefix() {
    let h = harness(limits(|rl| {
        rl.new_key_burst = 1;
        rl.failed_get_burst = 1;
    }));
    assert_eq!(
        put(&h, KEY_1, Some("2001:db8:1:2::1"), &empty_doc())
            .await
            .status,
        StatusCode::OK
    );
    assert_rate_limited(
        &put(
            &h,
            KEY_2,
            Some("2001:db8:1:2:aaaa:bbbb:cccc:dddd"),
            &empty_doc(),
        )
        .await,
    );
    assert_eq!(
        get(&h, KEY_3, Some("2001:db8:1:2::5")).await.status,
        StatusCode::NOT_FOUND
    );
    assert_rate_limited(&get(&h, KEY_3, Some("2001:db8:1:2:1:2:3:4")).await);

    // The next /64 is its own client.
    assert_eq!(
        put(&h, KEY_2, Some("2001:db8:1:3::1"), &empty_doc())
            .await
            .status,
        StatusCode::OK
    );
}

#[tokio::test]
async fn the_client_ip_is_the_rightmost_forwarded_entry_else_the_peer() {
    let h = harness(limits(|rl| rl.new_key_burst = 1));
    // The leftmost entry is whatever the client claims; the rightmost is what the proxy
    // appended. Both requests are from 203.0.113.10.
    let first = put(&h, KEY_1, Some("9.9.9.9, 203.0.113.10"), &empty_doc()).await;
    assert_eq!(first.status, StatusCode::OK);
    let spoofed = put(&h, KEY_2, Some("8.8.8.8, 203.0.113.10"), &empty_doc()).await;
    assert_rate_limited(&spoofed);
    let plain = put(&h, KEY_2, Some("203.0.113.10"), &empty_doc()).await;
    assert_rate_limited(&plain);

    // Spaces around the entry do not matter; an empty or unparsable rightmost entry
    // falls through to the next one to the left.
    let padded = put(&h, KEY_2, Some("1.2.3.4,  203.0.113.10 "), &empty_doc()).await;
    assert_rate_limited(&padded);

    // Without the header the peer address is used, which is a different bucket (no
    // ConnectInfo in these tests, so 0.0.0.0).
    let no_header = put(&h, KEY_2, None, &empty_doc()).await;
    assert_eq!(no_header.status, StatusCode::OK);
    let no_header_again = put(&h, KEY_3, None, &empty_doc()).await;
    assert_rate_limited(&no_header_again);
}

#[tokio::test]
async fn the_general_limiter_counts_every_route_health_included() {
    let h = harness(limits(|rl| rl.general_burst = 4));
    for _ in 0..4 {
        let reply = send(&h, "GET", "/api/v1/health", None, Some(IP_A), "").await;
        assert_eq!(reply.status, StatusCode::OK);
    }
    let fifth = send(&h, "GET", "/api/v1/health", None, Some(IP_A), "").await;
    assert_rate_limited(&fifth);
    // Another route from the same IP is refused too, an unknown path as well.
    assert_rate_limited(&get(&h, KEY_1, Some(IP_A)).await);
    let other = send(&h, "GET", "/api/v1/nothing", None, Some(IP_A), "").await;
    assert_rate_limited(&other);
    // Another IP is fine.
    let b = send(&h, "GET", "/api/v1/health", None, Some(IP_B), "").await;
    assert_eq!(b.status, StatusCode::OK);
}

#[tokio::test]
async fn putting_the_same_document_twice_only_counts_the_first_as_a_new_key() {
    let h = harness(limits(|rl| rl.new_key_burst = 1));
    let doc = doc_with_set();
    let first = put(&h, KEY_1, Some(IP_A), &doc).await;
    let second = put(&h, KEY_1, Some(IP_A), &doc).await;
    assert_eq!(first.status, StatusCode::OK);
    assert_eq!(second.status, StatusCode::OK);
    assert_eq!(first.body, second.body);
    // The budget of one is spent by the first PUT only: a different key is refused...
    assert_rate_limited(&put(&h, KEY_4, Some(IP_A), &doc).await);
    // ...and the stored document is unchanged.
    assert_eq!(get(&h, KEY_1, Some(IP_A)).await.body, first.body);
}

#[tokio::test]
async fn an_invalid_put_does_not_use_the_new_key_budget() {
    let h = harness(limits(|rl| rl.new_key_burst = 1));
    for _ in 0..3 {
        let bad = put(&h, KEY_1, Some(IP_A), "{}").await;
        assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    assert_eq!(
        put(&h, KEY_1, Some(IP_A), &empty_doc()).await.status,
        StatusCode::OK
    );
}

// ---- Invite code and the limiters ---------------------------------------------------

async fn put_with_invite(h: &Harness, key: &str, ip: &str, invite: &str) -> Reply {
    send_invite(
        h,
        "PUT",
        "/api/v1/progress",
        Some(key),
        Some(ip),
        Some(invite),
        &empty_doc(),
    )
    .await
}

#[tokio::test]
async fn wrong_invites_spend_the_failed_lookup_budget() {
    let h = harness(limits(|rl| rl.failed_get_burst = 1));
    let first = put_with_invite(&h, KEY_1, IP_A, "wrong-code").await;
    assert_eq!(first.status, StatusCode::FORBIDDEN, "{}", first.body);
    assert_eq!(first.json(), json!({ "error": "invite_required" }));

    let second = put_with_invite(&h, KEY_2, IP_A, "wrong-code").await;
    assert_rate_limited(&second);

    // Another address has its own budget, and a right invite never consults it.
    let other = put_with_invite(&h, KEY_3, IP_B, "wrong-code").await;
    assert_eq!(other.status, StatusCode::FORBIDDEN);
    let right = put_with_invite(&h, KEY_4, IP_A, TEST_INVITE_CODE).await;
    assert_eq!(right.status, StatusCode::OK, "{}", right.body);
    assert_eq!(row_count(&h), 1);
}

#[tokio::test]
async fn the_new_key_budget_is_spent_before_the_invite_is_checked() {
    let h = harness(limits(|rl| rl.new_key_burst = 1));
    let wrong = put_with_invite(&h, KEY_1, IP_A, "wrong-code").await;
    assert_eq!(wrong.status, StatusCode::FORBIDDEN);
    let right = put_with_invite(&h, KEY_2, IP_A, TEST_INVITE_CODE).await;
    assert_rate_limited(&right);
    assert_eq!(row_count(&h), 0);
}
