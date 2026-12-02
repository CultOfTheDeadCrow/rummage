//! API integration tests: the router runs in-process (`tower::ServiceExt::oneshot`)
//! against a temp SQLite file and an injected fixed clock. No socket is opened.

use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, Request, StatusCode};
use http_body_util::BodyExt;
use rummage_sync::api::{AppState, router};
use rummage_sync::config::Config;
use rummage_sync::doc::parse_iso;
use rummage_sync::store::Store;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tempfile::TempDir;
use tower::ServiceExt;

/// 128-bit keys in the 26-character Crockford form.
const KEY_A: &str = "7K3MQX9P4D2RW8NBT5VH6JCEZA";
const KEY_B: &str = "0123456789ABCDEFGHJKMNPQRS";

const NOW: &str = "2026-12-02T10:00:00.000Z";
const T1: &str = "2026-12-01T09:00:00.000Z";
const T2: &str = "2026-12-01T10:00:00.000Z";

struct Harness {
    app: Router,
    db_path: PathBuf,
    _dir: TempDir,
}

fn harness() -> Harness {
    let dir = TempDir::new().unwrap();
    let cfg = Config::for_tests(dir.path());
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

/// Send one request. `auth` is the full Authorization header value. Whatever the
/// answer, neither the body nor any header may echo the Authorization value.
async fn send(app: &Router, method: &str, uri: &str, auth: Option<&str>, body: &str) -> Reply {
    let mut req = Request::builder().method(method).uri(uri);
    if let Some(value) = auth {
        req = req.header("authorization", value);
    }
    let res = app
        .clone()
        .oneshot(req.body(Body::from(body.to_string())).unwrap())
        .await
        .unwrap();
    let status = res.status();
    let headers = res.headers().clone();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let body = String::from_utf8(bytes.to_vec()).unwrap();
    if let Some(value) = auth {
        let key = value.strip_prefix("Bearer ").unwrap_or(value);
        assert!(!body.contains(key), "the response body echoes the key");
        for (_, v) in &headers {
            assert!(
                !v.to_str().unwrap_or("").contains(key),
                "a response header echoes the key"
            );
        }
    }
    Reply {
        status,
        headers,
        body,
    }
}

fn bearer(key: &str) -> String {
    format!("Bearer {key}")
}

fn entry(updated_at: &str, found: &[(&str, u32, u32)]) -> Value {
    json!({
        "updatedAt": updated_at,
        "deletedAt": null,
        "dataVersion": "2026-11-28",
        "onShoppingList": false,
        "currentPile": null,
        "found": found,
    })
}

fn document(sets: &[(&str, Value)]) -> Value {
    let mut map = serde_json::Map::new();
    for (set_num, entry) in sets {
        map.insert((*set_num).to_string(), entry.clone());
    }
    json!({ "schemaVersion": 1, "sets": map })
}

async fn put(h: &Harness, key: &str, doc: &Value) -> Reply {
    send(
        &h.app,
        "PUT",
        "/api/v1/progress",
        Some(&bearer(key)),
        &doc.to_string(),
    )
    .await
}

async fn get(h: &Harness, key: &str) -> Reply {
    send(&h.app, "GET", "/api/v1/progress", Some(&bearer(key)), "").await
}

fn assert_api_headers(reply: &Reply) {
    assert_eq!(reply.headers["cache-control"], "no-store");
    assert_eq!(reply.headers["x-content-type-options"], "nosniff");
    assert_eq!(reply.headers["content-type"], "application/json");
}

#[tokio::test]
async fn health_answers_ok_without_a_key() {
    let h = harness();
    let reply = send(&h.app, "GET", "/api/v1/health", None, "").await;
    assert_eq!(reply.status, StatusCode::OK);
    assert_eq!(reply.json(), json!({ "status": "ok" }));
    assert_api_headers(&reply);
}

#[tokio::test]
async fn put_creates_the_row_for_an_unknown_key_and_returns_the_document() {
    let h = harness();
    let doc = document(&[("10283-1", entry(T1, &[("3023", 71, 8), ("3024", 5, 2)]))]);
    let reply = put(&h, KEY_A, &doc).await;
    assert_eq!(reply.status, StatusCode::OK);
    assert_eq!(reply.json(), doc);
    assert_api_headers(&reply);
    assert_eq!(get(&h, KEY_A).await.json(), doc);
}

#[tokio::test]
async fn put_merges_with_the_stored_document() {
    let h = harness();
    let first = document(&[
        ("10283-1", entry(T1, &[("3023", 71, 8)])),
        ("75419-1", entry(T1, &[("3001", 4, 1)])),
    ]);
    assert_eq!(put(&h, KEY_A, &first).await.status, StatusCode::OK);

    let second = document(&[
        ("10283-1", entry(T2, &[("3023", 71, 9)])),
        ("21330-1", entry(T2, &[("3020", 1, 3)])),
    ]);
    let merged = put(&h, KEY_A, &second).await;
    assert_eq!(merged.status, StatusCode::OK);
    let expected = document(&[
        ("10283-1", entry(T2, &[("3023", 71, 9)])),
        ("21330-1", entry(T2, &[("3020", 1, 3)])),
        ("75419-1", entry(T1, &[("3001", 4, 1)])),
    ]);
    assert_eq!(merged.json(), expected);
    assert_eq!(get(&h, KEY_A).await.json(), expected);
}

#[tokio::test]
async fn an_older_incoming_entry_does_not_replace_the_stored_one() {
    let h = harness();
    put(
        &h,
        KEY_A,
        &document(&[("10283-1", entry(T2, &[("3023", 71, 9)]))]),
    )
    .await;
    let stale = put(
        &h,
        KEY_A,
        &document(&[("10283-1", entry(T1, &[("3023", 71, 1)]))]),
    )
    .await;
    assert_eq!(
        stale.json(),
        document(&[("10283-1", entry(T2, &[("3023", 71, 9)]))])
    );
}

#[tokio::test]
async fn get_with_an_unknown_key_is_404_unknown_key() {
    let h = harness();
    put(&h, KEY_A, &document(&[])).await;
    let reply = get(&h, KEY_B).await;
    assert_eq!(reply.status, StatusCode::NOT_FOUND);
    assert_eq!(reply.json(), json!({ "error": "unknown_key" }));
    assert_api_headers(&reply);
}

#[tokio::test]
async fn a_bad_authorization_value_is_401_bad_key_on_get_and_put() {
    let h = harness();
    let doc = document(&[]).to_string();
    let bad: Vec<Option<String>> = vec![
        None,
        Some(format!("Basic {KEY_A}")),
        Some(KEY_A.to_string()),
        Some(bearer(&KEY_A[..25])),
        Some(bearer(&format!("{KEY_A}A"))),
        Some(bearer(&KEY_A.to_lowercase())),
        // O is not in the Crockford alphabet.
        Some(bearer("7K3MQX9P4D2RW8NBT5VH6JCEZO")),
        Some(format!("bearer {KEY_A}")),
        Some(format!("Bearer  {KEY_A}")),
    ];
    for auth in &bad {
        for (method, body) in [("GET", ""), ("PUT", doc.as_str())] {
            let reply = send(&h.app, method, "/api/v1/progress", auth.as_deref(), body).await;
            assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{method} {auth:?}");
            assert_eq!(reply.json(), json!({ "error": "bad_key" }));
            assert_api_headers(&reply);
        }
    }
}

#[tokio::test]
async fn the_key_in_the_url_is_never_accepted() {
    let h = harness();
    put(&h, KEY_A, &document(&[])).await;
    for uri in [
        format!("/api/v1/progress?key={KEY_A}"),
        format!("/api/v1/progress?authorization=Bearer%20{KEY_A}"),
    ] {
        let reply = send(&h.app, "GET", &uri, None, "").await;
        assert_eq!(reply.status, StatusCode::UNAUTHORIZED);
        assert_eq!(reply.json(), json!({ "error": "bad_key" }));
    }
}

#[tokio::test]
async fn an_unparsable_body_is_422_invalid_document() {
    let h = harness();
    let auth = bearer(KEY_A);
    let with_unknown_field = json!({ "schemaVersion": 1, "sets": {}, "extra": 1 }).to_string();
    for body in ["not json", "", "[]", with_unknown_field.as_str()] {
        let reply = send(&h.app, "PUT", "/api/v1/progress", Some(&auth), body).await;
        assert_eq!(reply.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(reply.json(), json!({ "error": "invalid_document" }));
    }
    assert_eq!(get(&h, KEY_A).await.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn there_is_no_delete_route_and_every_reply_has_the_api_headers() {
    let h = harness();
    put(&h, KEY_A, &document(&[])).await;
    let delete = send(
        &h.app,
        "DELETE",
        "/api/v1/progress",
        Some(&bearer(KEY_A)),
        "",
    )
    .await;
    assert_eq!(delete.status, StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(delete.headers["cache-control"], "no-store");
    assert_eq!(delete.headers["x-content-type-options"], "nosniff");
    // The document is still there.
    assert_eq!(get(&h, KEY_A).await.status, StatusCode::OK);

    let missing = send(&h.app, "GET", "/api/v1/nothing", None, "").await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
    assert_eq!(missing.headers["cache-control"], "no-store");
}

#[tokio::test]
async fn only_the_key_hash_is_stored() {
    let h = harness();
    put(
        &h,
        KEY_A,
        &document(&[("10283-1", entry(T1, &[("3023", 71, 8)]))]),
    )
    .await;
    get(&h, KEY_A).await;

    let conn = rusqlite::Connection::open(&h.db_path).unwrap();
    let columns: Vec<String> = conn
        .prepare("SELECT name FROM pragma_table_info('progress') ORDER BY cid")
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(
        columns,
        [
            "key_hash",
            "doc",
            "created_at",
            "updated_at",
            "last_access_at"
        ]
    );

    let rows: Vec<(String, String, String, String, String)> = conn
        .prepare("SELECT key_hash, doc, created_at, updated_at, last_access_at FROM progress")
        .unwrap()
        .query_map([], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(rows.len(), 1);
    let (hash, doc, created, updated, accessed) = &rows[0];

    assert_eq!(hash.len(), 64);
    assert!(
        hash.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    );
    let expected: String = Sha256::digest(KEY_A.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    assert_eq!(hash, &expected);

    for column in [hash, doc, created, updated, accessed] {
        assert!(!column.contains(KEY_A), "a column holds the raw key");
    }
    assert_eq!(created, NOW);
    assert_eq!(accessed, NOW);
}

#[tokio::test]
async fn a_document_from_a_fast_clock_is_422_clock_ahead_and_stores_nothing() {
    let h = harness();
    // NOW plus 301 s; exactly plus 300 s is accepted.
    let ahead = document(&[(
        "10283-1",
        entry("2026-12-02T10:05:01.000Z", &[("3023", 71, 8)]),
    )]);
    let reply = put(&h, KEY_A, &ahead).await;
    assert_eq!(reply.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        reply.json(),
        json!({ "error": "clock_ahead", "serverTime": NOW })
    );
    assert_api_headers(&reply);
    // Nothing was stored, so the key is still unknown.
    assert_eq!(get(&h, KEY_A).await.status, StatusCode::NOT_FOUND);

    let on_the_limit = document(&[(
        "10283-1",
        entry("2026-12-02T10:05:00.000Z", &[("3023", 71, 8)]),
    )]);
    assert_eq!(put(&h, KEY_A, &on_the_limit).await.status, StatusCode::OK);
}

#[tokio::test]
async fn a_rejected_put_leaves_the_stored_document_alone() {
    let h = harness();
    let stored = document(&[("10283-1", entry(T1, &[("3023", 71, 8)]))]);
    put(&h, KEY_A, &stored).await;
    let ahead = document(&[(
        "75419-1",
        entry("2026-12-02T10:05:01.000Z", &[("3001", 4, 1)]),
    )]);
    assert_eq!(
        put(&h, KEY_A, &ahead).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(get(&h, KEY_A).await.json(), stored);
}

/// Edge SYNC-12 adjacency: the same updatedAt on both sides is decided by the
/// tie-break order, the same entry the matching fixture (05, 06, 03) expects.
#[tokio::test]
async fn equal_updated_at_is_decided_by_the_tie_break_order() {
    let h = harness();
    let at = |count| document(&[("10283-1", entry(T2, &[("3023", 71, count)]))]);
    put(&h, KEY_A, &at(8)).await;

    // A larger count wins (fixture 05).
    assert_eq!(put(&h, KEY_A, &at(9)).await.json(), at(9));

    // A smaller count loses against the stored one (fixture 06).
    assert_eq!(put(&h, KEY_A, &at(2)).await.json(), at(9));

    // A tombstone with the same updatedAt beats the live entry (fixture 03).
    let tombstone = json!({
        "updatedAt": T2,
        "deletedAt": T2,
        "dataVersion": "2026-11-28",
        "onShoppingList": false,
        "currentPile": null,
        "found": [],
    });
    let deleted = put(&h, KEY_A, &document(&[("10283-1", tombstone.clone())])).await;
    assert_eq!(deleted.json(), document(&[("10283-1", tombstone)]));
}

#[tokio::test]
async fn a_found_list_in_any_order_comes_back_sorted() {
    let h = harness();
    let unsorted = document(&[(
        "10283-1",
        entry(
            T1,
            &[
                ("973", 1, 2),
                ("3023", 71, 1),
                ("3023", 9, 2),
                ("3001", 4, 5),
            ],
        ),
    )]);
    let sorted = document(&[(
        "10283-1",
        entry(
            T1,
            &[
                ("3001", 4, 5),
                ("3023", 9, 2),
                ("3023", 71, 1),
                ("973", 1, 2),
            ],
        ),
    )]);
    assert_eq!(put(&h, KEY_A, &unsorted).await.json(), sorted);
}
