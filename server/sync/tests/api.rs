//! API integration tests: the router runs in-process (`tower::ServiceExt::oneshot`)
//! against a temp SQLite file and an injected fixed clock. No socket is opened.

use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, Request, StatusCode};
use http_body_util::BodyExt;
use rummage_sync::api::{AppState, router};
use rummage_sync::config::{Config, TEST_INVITE_CODE};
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
    harness_with(|_| {})
}

fn harness_with(edit: impl FnOnce(&mut Config)) -> Harness {
    let dir = TempDir::new().unwrap();
    let mut cfg = Config::for_tests(dir.path());
    edit(&mut cfg);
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

/// Send one request with the test invite code. `auth` is the full Authorization header
/// value. Whatever the answer, neither the body nor any header may echo it.
async fn send(app: &Router, method: &str, uri: &str, auth: Option<&str>, body: &str) -> Reply {
    send_invite(app, method, uri, auth, Some(TEST_INVITE_CODE), body).await
}

/// Like `send`, with the `x-invite-code` header set to `invite` (or absent). Neither the
/// body nor any header may echo the invite value either.
async fn send_invite(
    app: &Router,
    method: &str,
    uri: &str,
    auth: Option<&str>,
    invite: Option<&str>,
    body: &str,
) -> Reply {
    let mut req = Request::builder().method(method).uri(uri);
    if let Some(value) = auth {
        req = req.header("authorization", value);
    }
    if let Some(value) = invite {
        req = req.header("x-invite-code", value);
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
    if let Some(value) = invite.filter(|v| !v.is_empty()) {
        assert!(!body.contains(value), "the response body echoes the invite");
        for (_, v) in &headers {
            assert!(
                !v.to_str().unwrap_or("").contains(value),
                "a response header echoes the invite"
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
    assert_eq!(reply.json(), json!({ "status": "ok", "build": "dev" }));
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

// ---- SYNC-09: body limit and validation -------------------------------------------

const BODY_LIMIT: usize = 1_048_576;

async fn put_raw(h: &Harness, key: &str, body: &str) -> Reply {
    send(&h.app, "PUT", "/api/v1/progress", Some(&bearer(key)), body).await
}

fn row_count(h: &Harness) -> i64 {
    let conn = rusqlite::Connection::open(&h.db_path).unwrap();
    conn.query_row("SELECT COUNT(*) FROM progress", [], |r| r.get(0))
        .unwrap()
}

fn row_bytes(h: &Harness) -> u64 {
    let conn = rusqlite::Connection::open(&h.db_path).unwrap();
    let bytes: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(length(CAST(doc AS BLOB))), 0) FROM progress",
            [],
            |r| r.get(0),
        )
        .unwrap();
    u64::try_from(bytes).unwrap()
}

fn assert_rejected_and_nothing_stored(h: &Harness, reply: &Reply, status: StatusCode, code: &str) {
    assert_eq!(reply.status, status, "{}", reply.body);
    assert_eq!(reply.json(), json!({ "error": code }));
    assert_api_headers(reply);
    assert_eq!(row_count(h), 0, "a rejected PUT stored something");
}

fn one_set(entry: Value) -> Value {
    document(&[("10283-1", entry)])
}

fn with(mut entry: Value, field: &str, value: Value) -> Value {
    entry[field] = value;
    entry
}

/// A valid document with trailing spaces so the body is exactly `len` bytes.
fn padded_empty_document(len: usize) -> String {
    let base = json!({ "schemaVersion": 1, "sets": {} }).to_string();
    assert!(base.len() <= len);
    format!("{base}{}", " ".repeat(len - base.len()))
}

#[tokio::test]
async fn an_oversized_body_is_413_json_and_stores_nothing() {
    let h = harness();
    let body = padded_empty_document(BODY_LIMIT + 1);
    assert_eq!(body.len(), 1_048_577);
    let reply = put_raw(&h, KEY_A, &body).await;
    assert_rejected_and_nothing_stored(
        &h,
        &reply,
        StatusCode::PAYLOAD_TOO_LARGE,
        "payload_too_large",
    );
    assert_eq!(get(&h, KEY_A).await.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_body_of_exactly_the_limit_is_accepted_exact_limit() {
    let h = harness();
    let body = padded_empty_document(BODY_LIMIT);
    assert_eq!(body.len(), 1_048_576);
    let reply = put_raw(&h, KEY_A, &body).await;
    assert_eq!(reply.status, StatusCode::OK, "{}", reply.body);
    assert_eq!(reply.json(), document(&[]));
}

#[tokio::test]
async fn unknown_fields_and_wrong_tuple_lengths_are_422_and_store_nothing_unknown_field() {
    let h = harness();
    let good = entry(T1, &[("3023", 71, 8)]);

    let mut top = one_set(good.clone());
    top["extra"] = json!(1);

    let mut nested = one_set(good.clone());
    nested["sets"]["10283-1"]["colour"] = json!("red");

    let four = one_set(with(good.clone(), "found", json!([["3023", 71, 8, 1]])));
    let two = one_set(with(good.clone(), "found", json!([["3023", 71]])));
    let wrong_type = one_set(with(good, "found", json!([["3023", "71", 8]])));

    for doc in [top, nested, four, two, wrong_type] {
        let reply = put(&h, KEY_A, &doc).await;
        assert_rejected_and_nothing_stored(
            &h,
            &reply,
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_document",
        );
    }
}

#[tokio::test]
async fn an_empty_body_and_an_empty_object_are_422() {
    let h = harness();
    for body in ["", "{}", "null", "{\"schemaVersion\":1}", "{\"sets\":{}}"] {
        let reply = put_raw(&h, KEY_A, body).await;
        assert_rejected_and_nothing_stored(
            &h,
            &reply,
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_document",
        );
    }
}

#[tokio::test]
async fn an_empty_document_is_valid_and_creates_the_key() {
    let h = harness();
    let reply = put_raw(&h, KEY_A, r#"{"schemaVersion":1,"sets":{}}"#).await;
    assert_eq!(reply.status, StatusCode::OK);
    assert_eq!(reply.json(), document(&[]));
    assert_eq!(row_count(&h), 1);
    assert_eq!(get(&h, KEY_A).await.json(), document(&[]));
}

#[tokio::test]
async fn a_schema_version_other_than_one_is_422_unsupported_schema() {
    let h = harness();
    for version in [0, 2, 99] {
        let doc = json!({ "schemaVersion": version, "sets": {} });
        let reply = put(&h, KEY_A, &doc).await;
        assert_rejected_and_nothing_stored(
            &h,
            &reply,
            StatusCode::UNPROCESSABLE_ENTITY,
            "unsupported_schema",
        );
    }
}

#[tokio::test]
async fn badly_shaped_fields_are_422_and_store_nothing() {
    let h = harness();
    let good = entry(T1, &[("3023", 71, 8)]);

    let mut cases: Vec<(&str, Value)> = Vec::new();

    // Set numbers.
    let long_set = "1".repeat(65);
    for set_num in [
        "",
        ".1",
        "-1",
        "10283 1",
        "10283_1",
        "10283/1",
        "../x",
        "10283-1\n",
        "é1",
        long_set.as_str(),
    ] {
        cases.push(("set number", document(&[(set_num, good.clone())])));
    }

    // Part numbers.
    let long_part = "3".repeat(33);
    for part in [
        "",
        ".1",
        "30 23",
        "30_23",
        "é",
        long_part.as_str(),
        "3023\n",
    ] {
        cases.push((
            "part number",
            one_set(with(good.clone(), "found", json!([[part, 71, 8]]))),
        ));
    }

    // Timestamps: not exactly YYYY-MM-DDTHH:MM:SS.mmmZ.
    for ts in [
        "",
        "2026-12-01T09:00:00Z",
        "2026-12-01T09:00:00.000+00:00",
        "2026-12-01 09:00:00.000Z",
        "2026-12-01T09:00:00.00Z",
        "2026-12-01T09:00:00.0000Z",
        "2026-12-01t09:00:00.000z",
        "2026-13-01T09:00:00.000Z",
        "2026-12-32T09:00:00.000Z",
        "2026-12-01T25:00:00.000Z",
        "+026-12-01T09:00:00.000Z",
        "20261201T090000.000Z",
    ] {
        cases.push((
            "updatedAt",
            one_set(with(good.clone(), "updatedAt", json!(ts))),
        ));
        cases.push((
            "deletedAt",
            one_set(with(
                with(good.clone(), "deletedAt", json!(ts)),
                "found",
                json!([]),
            )),
        ));
    }

    // dataVersion.
    for version in [
        "",
        "2026-1-28",
        "26-11-28",
        "2026/11/28",
        "2026-11-28T00:00:00Z",
        "2026-11-28 ",
        "abcd-ef-gh",
    ] {
        cases.push((
            "dataVersion",
            one_set(with(good.clone(), "dataVersion", json!(version))),
        ));
    }

    // currentPile: null or ^[a-z0-9-]{1,32}$.
    let long_pile = "a".repeat(33);
    for pile in ["", "Red", "red pile", "red_pile", long_pile.as_str()] {
        cases.push((
            "currentPile",
            one_set(with(good.clone(), "currentPile", json!(pile))),
        ));
    }

    // A tombstone must not carry counts.
    cases.push((
        "tombstone with found",
        one_set(with(good.clone(), "deletedAt", json!(T2))),
    ));

    for (what, doc) in &cases {
        let reply = put(&h, KEY_A, doc).await;
        assert_eq!(
            reply.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{what}: {doc}"
        );
        assert_eq!(
            reply.json(),
            json!({ "error": "invalid_document" }),
            "{what}: {doc}"
        );
    }
    assert_eq!(row_count(&h), 0, "a rejected PUT stored something");
}

#[tokio::test]
async fn well_shaped_edge_values_are_accepted() {
    let h = harness();
    let mut doc = one_set(with(
        with(entry(T1, &[("3023", 71, 8)]), "currentPile", json!("a-1")),
        "dataVersion",
        json!("2026-11-28"),
    ));
    doc["sets"]["A"] = entry(T1, &[]);
    doc["sets"]["1".repeat(64)] = entry(T1, &[(&"P".repeat(32), 0, 1)]);
    doc["sets"]["10283.1-2"] = with(entry(T1, &[]), "currentPile", json!("a".repeat(32)));
    let reply = put(&h, KEY_A, &doc).await;
    assert_eq!(reply.status, StatusCode::OK, "{}", reply.body);
}

fn found_of(n: usize) -> Value {
    // n distinct (partNum, colorId) pairs.
    let list: Vec<Value> = (0..n)
        .map(|i| json!([format!("p{}", i / 100), i % 100, 1]))
        .collect();
    Value::Array(list)
}

#[tokio::test]
async fn the_document_limits_are_500_sets_and_2500_found_entries() {
    // 500 sets (tombstones count) are accepted, 501 are not.
    let sets = |n: usize| {
        let mut doc = document(&[]);
        for i in 0..n {
            let e = if i % 2 == 0 {
                entry(T1, &[])
            } else {
                with(entry(T1, &[]), "deletedAt", json!(T1))
            };
            doc["sets"][format!("S{i:04}")] = e;
        }
        doc
    };
    let h = harness();
    let ok = put(&h, KEY_A, &sets(500)).await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    let h2 = harness();
    let too_many = put(&h2, KEY_A, &sets(501)).await;
    assert_rejected_and_nothing_stored(
        &h2,
        &too_many,
        StatusCode::UNPROCESSABLE_ENTITY,
        "invalid_document",
    );

    // 2,500 found entries in one set are accepted, 2,501 are not.
    let h3 = harness();
    let ok = put(
        &h3,
        KEY_A,
        &one_set(with(entry(T1, &[]), "found", found_of(2_500))),
    )
    .await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    let h4 = harness();
    let too_many = put(
        &h4,
        KEY_A,
        &one_set(with(entry(T1, &[]), "found", found_of(2_501))),
    )
    .await;
    assert_rejected_and_nothing_stored(
        &h4,
        &too_many,
        StatusCode::UNPROCESSABLE_ENTITY,
        "invalid_document",
    );
}

#[tokio::test]
async fn counts_and_colour_ids_are_whole_numbers_in_range() {
    let found = |part: &str, colour: Value, count: Value| {
        one_set(with(
            entry(T1, &[]),
            "found",
            json!([[part, colour, count]]),
        ))
    };

    let h = harness();
    for (colour, count) in [
        (json!(0), json!(1)),
        (json!(1_000_000), json!(100_000)),
        (json!(71), json!(1)),
    ] {
        let reply = put(&h, KEY_A, &found("3023", colour.clone(), count.clone())).await;
        assert_eq!(
            reply.status,
            StatusCode::OK,
            "{colour} {count}: {}",
            reply.body
        );
    }

    let h2 = harness();
    for (colour, count) in [
        (json!(71), json!(0)),
        (json!(71), json!(100_001)),
        (json!(71), json!(1.5)),
        (json!(71), json!(-1)),
        (json!(71), json!("3")),
        (json!(71), json!(4_294_967_296_u64)),
        (json!(1_000_001), json!(1)),
        (json!(-1), json!(1)),
        (json!(1.5), json!(1)),
    ] {
        let reply = put(&h2, KEY_A, &found("3023", colour.clone(), count.clone())).await;
        assert_eq!(
            reply.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{colour} {count}"
        );
        assert_eq!(reply.json(), json!({ "error": "invalid_document" }));
    }
    assert_eq!(row_count(&h2), 0);
}

#[tokio::test]
async fn the_same_part_and_colour_twice_in_a_found_list_is_422() {
    let h = harness();
    let dup = one_set(with(
        entry(T1, &[]),
        "found",
        json!([["3023", 71, 8], ["3024", 5, 1], ["3023", 71, 2]]),
    ));
    let reply = put(&h, KEY_A, &dup).await;
    assert_rejected_and_nothing_stored(
        &h,
        &reply,
        StatusCode::UNPROCESSABLE_ENTITY,
        "invalid_document",
    );

    // Same part number in two colours, and two parts in one colour, are fine.
    let fine = one_set(with(
        entry(T1, &[]),
        "found",
        json!([["3023", 71, 8], ["3023", 72, 1], ["3024", 71, 1]]),
    ));
    assert_eq!(put(&h, KEY_A, &fine).await.status, StatusCode::OK);
}

#[tokio::test]
async fn putting_the_same_document_twice_stores_the_same_document() {
    let h = harness();
    let doc = document(&[("10283-1", entry(T1, &[("3023", 71, 8), ("3024", 5, 2)]))]);
    let first = put(&h, KEY_A, &doc).await;
    let second = put(&h, KEY_A, &doc).await;
    assert_eq!(first.status, StatusCode::OK);
    assert_eq!(second.status, StatusCode::OK);
    assert_eq!(first.json(), doc);
    assert_eq!(second.json(), doc);
    assert_eq!(get(&h, KEY_A).await.json(), doc);
    assert_eq!(row_count(&h), 1);
}

// ---- SYNC-05 concurrency and SYNC-10 storage ----------------------------------------

/// Two devices PUT at the same moment with disjoint sets: the read-merge-write runs in
/// one BEGIN IMMEDIATE transaction under the connection mutex, so neither merge is
/// lost. The runtime is multi-threaded and each PUT is its own task.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn two_concurrent_puts_with_disjoint_sets_both_end_up_stored() {
    let h = harness();
    // The row exists first, so both PUTs take the merge path (not the creation path).
    put(&h, KEY_A, &document(&[])).await;

    let mut tasks = Vec::new();
    for round in 0..8 {
        let left = format!("1000{round}-1");
        let right = format!("2000{round}-1");
        for set_num in [left, right] {
            let app = h.app.clone();
            let doc = document(&[(&set_num, entry(T1, &[("3023", 71, 8)]))]).to_string();
            tasks.push(tokio::spawn(async move {
                let res = app
                    .oneshot(
                        Request::builder()
                            .method("PUT")
                            .uri("/api/v1/progress")
                            .header("authorization", bearer(KEY_A))
                            .body(Body::from(doc))
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                res.status()
            }));
        }
    }
    for task in tasks {
        assert_eq!(task.await.unwrap(), StatusCode::OK);
    }

    let stored = get(&h, KEY_A).await.json();
    let sets = stored["sets"].as_object().unwrap();
    assert_eq!(sets.len(), 16, "a concurrent PUT was lost: {stored}");
    for round in 0..8 {
        assert!(sets.contains_key(&format!("1000{round}-1")));
        assert!(sets.contains_key(&format!("2000{round}-1")));
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn two_concurrent_puts_to_a_new_key_both_land() {
    let h = harness();
    let first = document(&[("10283-1", entry(T1, &[("3023", 71, 8)]))]);
    let second = document(&[("75419-1", entry(T1, &[("3001", 4, 1)]))]);
    let (a, b) = tokio::join!(
        tokio::spawn({
            let app = h.app.clone();
            let body = first.to_string();
            async move {
                send(&app, "PUT", "/api/v1/progress", Some(&bearer(KEY_A)), &body)
                    .await
                    .status
            }
        }),
        tokio::spawn({
            let app = h.app.clone();
            let body = second.to_string();
            async move {
                send(&app, "PUT", "/api/v1/progress", Some(&bearer(KEY_A)), &body)
                    .await
                    .status
            }
        }),
    );
    assert_eq!(a.unwrap(), StatusCode::OK);
    assert_eq!(b.unwrap(), StatusCode::OK);
    let merged = document(&[
        ("10283-1", entry(T1, &[("3023", 71, 8)])),
        ("75419-1", entry(T1, &[("3001", 4, 1)])),
    ]);
    assert_eq!(get(&h, KEY_A).await.json(), merged);
    assert_eq!(row_count(&h), 1);
}

/// No row, column or byte of the database files holds the raw key.
#[tokio::test]
async fn the_sqlite_files_never_contain_the_raw_key() {
    let h = harness();
    put(
        &h,
        KEY_A,
        &document(&[("10283-1", entry(T1, &[("3023", 71, 8)]))]),
    )
    .await;
    get(&h, KEY_A).await;
    get(&h, KEY_B).await; // an unknown key is never stored either

    let conn = rusqlite::Connection::open(&h.db_path).unwrap();
    let tables: Vec<String> = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert!(tables.contains(&"progress".to_string()));
    for table in &tables {
        let columns: Vec<String> = conn
            .prepare(&format!("SELECT name FROM pragma_table_info('{table}')"))
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        for column in &columns {
            let values: Vec<String> = conn
                .prepare(&format!(
                    "SELECT CAST(\"{column}\" AS TEXT) FROM \"{table}\""
                ))
                .unwrap()
                .query_map([], |r| r.get::<_, Option<String>>(0))
                .unwrap()
                .map(|v| v.unwrap().unwrap_or_default())
                .collect();
            for value in values {
                assert!(
                    !value.contains(KEY_A) && !value.contains(KEY_B),
                    "{table}.{column} holds a raw key"
                );
            }
        }
    }

    // The files themselves, WAL included.
    let dir = h.db_path.parent().unwrap();
    for file in std::fs::read_dir(dir).unwrap() {
        let path = file.unwrap().path();
        if path.is_file() {
            let bytes = std::fs::read(&path).unwrap();
            for key in [KEY_A, KEY_B] {
                assert!(
                    !bytes.windows(key.len()).any(|w| w == key.as_bytes()),
                    "{} holds a raw key",
                    path.display()
                );
            }
        }
    }
}

// ---- Invite code and global caps ----------------------------------------------------

async fn put_invite(h: &Harness, key: &str, invite: Option<&str>) -> Reply {
    send_invite(
        &h.app,
        "PUT",
        "/api/v1/progress",
        Some(&bearer(key)),
        invite,
        &document(&[]).to_string(),
    )
    .await
}

fn assert_invite_required(reply: &Reply) {
    assert_eq!(reply.status, StatusCode::FORBIDDEN, "{}", reply.body);
    assert_eq!(reply.json(), json!({ "error": "invite_required" }));
    assert_api_headers(reply);
}

fn assert_capacity_reached(reply: &Reply) {
    assert_eq!(
        reply.status,
        StatusCode::INSUFFICIENT_STORAGE,
        "{}",
        reply.body
    );
    assert_eq!(reply.json(), json!({ "error": "capacity_reached" }));
    assert_api_headers(reply);
}

#[tokio::test]
async fn a_new_key_with_the_right_invite_is_created() {
    let h = harness();
    let doc = document(&[("10283-1", entry(T1, &[("3023", 71, 8)]))]);
    let reply = put(&h, KEY_A, &doc).await;
    assert_eq!(reply.status, StatusCode::OK);
    assert_eq!(reply.json(), doc);
    assert_eq!(row_count(&h), 1);
}

#[tokio::test]
async fn a_new_key_without_an_invite_is_403_invite_required_and_stores_nothing() {
    let h = harness();
    let reply = put_invite(&h, KEY_A, None).await;
    assert_invite_required(&reply);
    assert_eq!(row_count(&h), 0);
    assert_eq!(get(&h, KEY_A).await.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_new_key_with_a_wrong_invite_is_403_invite_required_and_stores_nothing() {
    let h = harness();
    let upper = TEST_INVITE_CODE.to_uppercase();
    let long = "a".repeat(129);
    for invite in ["some-other-code", upper.as_str(), "", long.as_str()] {
        let reply = put_invite(&h, KEY_A, Some(invite)).await;
        assert_invite_required(&reply);
        assert_eq!(row_count(&h), 0, "invite {invite:?} stored something");
    }
}

#[tokio::test]
async fn with_no_invite_configured_every_new_key_is_refused_but_existing_keys_sync() {
    let h = harness_with(|cfg| cfg.invite_code = None);
    let reply = put_invite(&h, KEY_A, Some(TEST_INVITE_CODE)).await;
    assert_invite_required(&reply);
    assert_eq!(row_count(&h), 0);

    // A row that exists already still syncs, with or without a header.
    let conn = Store::open(&h.db_path).unwrap();
    let seeded = serde_json::from_value(document(&[])).unwrap();
    Store::put(&conn, &sha_hex(KEY_B), &seeded, NOW).unwrap();
    assert_eq!(
        put_invite(&h, KEY_B, None).await.status,
        StatusCode::OK,
        "an existing key needs no invite"
    );
    assert_eq!(get(&h, KEY_B).await.status, StatusCode::OK);
}

fn sha_hex(key: &str) -> String {
    Sha256::digest(key.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

#[tokio::test]
async fn an_existing_key_never_needs_the_invite() {
    let h = harness();
    assert_eq!(
        put_invite(&h, KEY_A, Some(TEST_INVITE_CODE)).await.status,
        StatusCode::OK
    );
    assert_eq!(put_invite(&h, KEY_A, None).await.status, StatusCode::OK);
    assert_eq!(
        put_invite(&h, KEY_A, Some("wrong")).await.status,
        StatusCode::OK
    );
    assert_eq!(get(&h, KEY_A).await.status, StatusCode::OK);
}

#[tokio::test]
async fn the_key_cap_refuses_a_new_key_but_not_an_existing_one() {
    let h = harness_with(|cfg| cfg.max_keys = 1);
    assert_eq!(put(&h, KEY_A, &document(&[])).await.status, StatusCode::OK);
    let reply = put(&h, KEY_B, &document(&[])).await;
    assert_capacity_reached(&reply);
    assert_eq!(row_count(&h), 1);
    assert_eq!(put(&h, KEY_A, &document(&[])).await.status, StatusCode::OK);
    assert_eq!(get(&h, KEY_B).await.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_byte_cap_refuses_a_new_key_but_not_an_existing_one() {
    let h = harness_with(|cfg| cfg.max_total_bytes = 1);
    assert_eq!(put(&h, KEY_A, &document(&[])).await.status, StatusCode::OK);
    let reply = put(&h, KEY_B, &document(&[])).await;
    assert_capacity_reached(&reply);
    assert_eq!(row_count(&h), 1);
    assert_eq!(put(&h, KEY_A, &document(&[])).await.status, StatusCode::OK);
}

/// WR-01: the merge of two valid documents can exceed the per-document set limit; the
/// result is refused with the 413 the client shows as "too large", and the stored
/// document is left as it was.
#[tokio::test]
async fn a_merge_that_exceeds_the_set_limit_is_413_and_stores_nothing_more() {
    let h = harness_with(|cfg| cfg.doc_limits.max_sets = 2);
    let first = document(&[("10283-1", entry(T1, &[])), ("75419-1", entry(T1, &[]))]);
    assert_eq!(put(&h, KEY_A, &first).await.status, StatusCode::OK);

    let second = document(&[("21330-1", entry(T2, &[]))]);
    let reply = put(&h, KEY_A, &second).await;
    assert_eq!(
        reply.status,
        StatusCode::PAYLOAD_TOO_LARGE,
        "{}",
        reply.body
    );
    assert_eq!(reply.json(), json!({ "error": "payload_too_large" }));
    assert_api_headers(&reply);
    assert_eq!(get(&h, KEY_A).await.json(), first);

    // An update to a set that is already there still goes through at the limit.
    let update = document(&[("10283-1", entry(T2, &[("3023", 71, 1)]))]);
    assert_eq!(put(&h, KEY_A, &update).await.status, StatusCode::OK);
}

/// WR-01: an existing key may not grow the store past the byte cap, but a sync that does
/// not grow its document still works when the store is full.
#[tokio::test]
async fn an_existing_key_cannot_grow_past_the_byte_cap() {
    let h = harness_with(|_| {});
    let first = document(&[("10283-1", entry(T1, &[("3023", 71, 1)]))]);
    assert_eq!(put(&h, KEY_A, &first).await.status, StatusCode::OK);
    let size = row_bytes(&h);

    let h = harness_with(|cfg| cfg.max_total_bytes = size);
    assert_eq!(put(&h, KEY_A, &first).await.status, StatusCode::OK);
    assert_eq!(row_bytes(&h), size);

    // The same document again does not grow it.
    assert_eq!(put(&h, KEY_A, &first).await.status, StatusCode::OK);

    // A second set grows it past the cap.
    let bigger = document(&[("75419-1", entry(T2, &[("3001", 4, 1)]))]);
    let reply = put(&h, KEY_A, &bigger).await;
    assert_eq!(
        reply.status,
        StatusCode::PAYLOAD_TOO_LARGE,
        "{}",
        reply.body
    );
    assert_eq!(reply.json(), json!({ "error": "payload_too_large" }));
    assert_eq!(get(&h, KEY_A).await.json(), first);
    assert_eq!(row_bytes(&h), size);
}

#[tokio::test]
async fn the_invite_is_checked_before_the_caps() {
    let h = harness_with(|cfg| cfg.max_keys = 0);
    assert_invite_required(&put_invite(&h, KEY_A, Some("wrong")).await);
    assert_capacity_reached(&put_invite(&h, KEY_A, Some(TEST_INVITE_CODE)).await);
    assert_eq!(row_count(&h), 0);
}
