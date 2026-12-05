---
phase: quick-261205-uxz
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - server/sync/src/keyauth.rs
  - server/sync/src/config.rs
  - server/sync/src/error.rs
  - server/sync/src/store.rs
  - server/sync/src/api.rs
  - server/sync/src/limits.rs
  - server/sync/src/main.rs
  - server/sync/tests/api.rs
  - server/sync/tests/limits.rs
  - server/sync/tests/canary.rs
  - deploy/sync/Dockerfile
  - deploy/smoke.sh
  - deploy/check.sh
  - app/src/data/types.ts
  - app/src/data/engines/dexie/DexieEngine.ts
  - app/src/data/memory/MemoryRepositories.ts
  - app/src/data/contract/cases.ts
  - app/src/sync/api.ts
  - app/src/sync/__tests__/api.test.ts
  - app/src/sync/syncStore.ts
  - app/src/sync/syncEngine.ts
  - app/src/sync/__tests__/syncEngine.test.ts
  - app/src/sync/syncStatus.ts
  - app/src/sync/__tests__/syncStatus.test.ts
  - app/src/components/InviteCodeField.tsx
  - app/src/components/SyncCard.tsx
  - app/src/components/__tests__/syncCard.test.tsx
  - app/e2e/syncFake.ts
  - app/e2e/sync-invite.spec.ts
  - docs/operations.md
  - PROJECT.md
autonomous: true
requirements: [SYNC-09]
user_setup:
  - service: hetzner-deployment (infra repo, ~/Coding/hetzner-deployment)
    why: "The sync server refuses every new sync key until it has an invite code (fail closed). Existing keys keep syncing without it."
    env_vars:
      - name: SYNC_INVITE_CODE
        source: "Choose a random code of at least 12 visible ASCII characters, no spaces (different for staging and production). Set it in the infra repo's environment for rummage-sync-staging and rummage-sync-production before the next sync deploy; never commit it to this repo."
      - name: SYNC_MAX_KEYS
        source: "Optional. Defaults to 100 in code; set only to raise or lower the global key cap."
      - name: SYNC_MAX_TOTAL_BYTES
        source: "Optional. Defaults to 104857600 (100 MiB) in code; set only to change the global storage cap."

estimate:
  tokens: 190000
  raw_tokens: 190000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "A PUT for a key the server has never stored is refused with 403 `invite_required` and stores nothing unless its `X-Invite-Code` header matches `SYNC_INVITE_CODE` (compared in constant time over SHA-256 digests, header capped at 128 bytes) (locked decision 1)"
    - "With `SYNC_INVITE_CODE` unset or empty the server still starts, logs one warning that does not contain any code, and refuses every new key with 403 `invite_required` (fail closed) (locked decision 1)"
    - "A PUT or GET for a key that is already stored never needs the invite code and is never refused by the caps, even when the code is unset or the caps are reached (locked decisions 1 and 2)"
    - "A new key is refused with 507 `capacity_reached` when the store already holds `SYNC_MAX_KEYS` keys (default 100) or `SYNC_MAX_TOTAL_BYTES` document bytes (default 104857600); the new-key checks run in the order new-key rate limit, invite, caps, create (locked decision 2)"
    - "A missing or wrong invite on a new-key PUT spends the per-IP failed-lookup budget; once that is spent the answer is 429 with Retry-After (locked decision 1)"
    - "The invite code never appears in a log line, a response body or header, the Docker image, or a `Debug` print of the config (locked decision 1)"
    - "The app sends `X-Invite-Code` on every PUT when it has a stored code, never on GET; on 403 `invite_required` Settings shows a labelled Invite code field with an explanation, saving stores the code with the sync state and syncs again, and automatic syncs do not retry while the server waits for a code (locked decision 3)"
    - "On 507 `capacity_reached` Settings says in text that the sync server is full (locked decision 3)"
    - "CI's deploy/smoke.sh proves a fresh key without an invite gets 403 `invite_required` and one with the invite is created (locked decision 5)"
  artifacts:
    - path: server/sync/src/keyauth.rs
      provides: "InviteCode (digest only, redacted Debug), invite_ok() constant-time header check, INVITE_HEADER, INVITE_MAX_LEN"
      contains: "invite_ok"
    - path: server/sync/src/config.rs
      provides: "SYNC_INVITE_CODE, SYNC_MAX_KEYS, SYNC_MAX_TOTAL_BYTES parsing; TEST_INVITE_CODE for tests"
      contains: "SYNC_MAX_TOTAL_BYTES"
    - path: server/sync/src/error.rs
      provides: "ApiError::InviteRequired (403 invite_required), ApiError::CapacityReached (507 capacity_reached)"
      contains: "capacity_reached"
    - path: server/sync/src/store.rs
      provides: "Store::usage() returning key count and total document bytes"
      contains: "fn usage"
    - path: server/sync/tests/api.rs
      provides: "integration tests: invite right/missing/wrong/unset, existing key without invite, key cap, byte cap"
      contains: "capacity_reached"
    - path: app/src/sync/api.ts
      provides: "X-Invite-Code on PUT, invite-required and capacity-reached classification, cleanInviteCode"
      contains: "X-Invite-Code"
    - path: app/src/components/InviteCodeField.tsx
      provides: "the labelled Invite code field with explanation and Save invite code"
      contains: "Invite code"
    - path: app/e2e/sync-invite.spec.ts
      provides: "e2e of the invite prompt and the full-server message"
      contains: "invite"
  key_links:
    - from: server/sync/src/api.rs
      to: server/sync/src/keyauth.rs
      via: "put_progress calls invite_ok(&headers, cfg.invite_code) and passes the bool into put_blocking"
      pattern: "invite_ok\\("
    - from: server/sync/src/api.rs
      to: server/sync/src/store.rs
      via: "put_blocking calls Store::usage(&tx) in the new-key branch before Store::put"
      pattern: "Store::usage"
    - from: app/src/sync/syncEngine.ts
      to: app/src/sync/api.ts
      via: "runOnce passes inviteCode: state.inviteCode in the api.put options"
      pattern: "inviteCode: state.inviteCode"
    - from: app/src/components/SyncCard.tsx
      to: app/src/sync/syncEngine.ts
      via: "InviteCodeField onSave calls getSyncEngine().setInviteCode(code)"
      pattern: "setInviteCode"
    - from: deploy/smoke.sh
      to: deploy/check.sh
      via: "--sync-invite-code smoke-invite-code, matching the container's SYNC_INVITE_CODE"
      pattern: "sync-invite-code"
---

<objective>
Protect the unauthenticated sync endpoint against strangers creating keys and filling the disk: a family invite code is required to create a new sync key (locked decision 1), global caps limit the number of keys and the total stored bytes (locked decision 2), the app asks for the invite code when the server needs it and explains a full server (locked decision 3), with Rust and app tests (locked decision 4) and deploy scripts and docs updated (locked decision 5).

Purpose: the endpoint creates a key for any unknown key hash, so anyone who finds the URL can create unlimited documents. Per-IP rate limits only slow that down. The invite code stops strangers. The caps put a hard limit on what a leaked invite code can cost. Existing families never notice either control.
Output: invite and cap checks in the Rust service with integration tests; smoke and check scripts that exercise them; the app's invite header, error classification, stored invite code, Invite code field and e2e spec; ops docs and PROJECT.md security notes.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.claude/CLAUDE.md
@PROJECT.md

# Server (read in full before Task 1)
@server/sync/src/api.rs
@server/sync/src/config.rs
@server/sync/src/keyauth.rs
@server/sync/src/error.rs
@server/sync/src/store.rs
@server/sync/src/limits.rs
@server/sync/src/main.rs

# App (read before Task 2 / Task 3)
@app/src/sync/api.ts
@app/src/sync/syncEngine.ts
@app/src/sync/syncStatus.ts
@app/src/sync/syncStore.ts
@app/src/components/SyncCard.tsx
@app/e2e/syncFake.ts

Locked decisions (from the orchestrator, user-approved "global caps + invite code"). Plan text cites them as "locked decision N":
1. Invite code: env `SYNC_INVITE_CODE`; a PUT whose key hash is not stored yet must carry a matching `X-Invite-Code` header, compared in constant time; missing or wrong means 403 `invite_required`; wrong attempts count against the per-IP `failed_get` limiter; existing keys never need it; unset or empty means new keys are refused and a startup warning is logged; the code is never logged; the header has a maximum length.
2. Caps: `SYNC_MAX_KEYS` (default 100) and `SYNC_MAX_TOTAL_BYTES` (default 104857600), read in config.rs; checked before a new key is created; over the cap means 507 `capacity_reached`; existing keys keep working; order for a new key: rate limit, invite, caps, create.
3. App: sends `X-Invite-Code` on PUT when it has a stored code; on 403 `invite_required` sync settings show an accessible "Invite code" text field with a short explanation; saving stores it with the sync state and retries; 507 `capacity_reached` shows plain text "The sync server is full…"; extend the existing error classification pattern.
4. Tests: Rust integration tests in server/sync/tests/api.rs (create with correct invite, missing, wrong, unset env fail closed, existing key without invite, key cap, byte cap); app unit tests where the classification lives; extend app/e2e/syncFake.ts and add an e2e for the invite prompt.
5. Update the deploy config and docs that list server env vars, and briefly the PROJECT.md security section.

Choices made in this plan (my call where the decisions left room):
- Constant-time compare: no new crate. Hash both the configured code and the presented header with the existing `sha2` crate, then XOR-fold the two 32-byte digests. The config keeps only the digest, never the text.
- Valid invite code: 1 to 128 bytes, every byte visible ASCII `!`..`~`, no spaces. The server refuses to start with a set-but-invalid `SYNC_INVITE_CODE` (a loud deploy failure, like a bad `SYNC_BIND`). The app trims what the user types and applies the same rule, so `fetch` never throws on a non-Latin-1 header value (`request()` would report that as offline).
- Caps mean "full when reached": a new key is refused when `keys >= SYNC_MAX_KEYS` or `bytes >= SYNC_MAX_TOTAL_BYTES` (bytes = `SUM(length(CAST(doc AS BLOB)))`). The new document's own size is not added, so the overshoot is at most one body limit (1 MiB).
- A missing invite also spends `failed_get`, the same as a wrong one. The hard limit on guessing is the new-key limiter, which is checked first and spent on every new-key attempt (5 at once, then 1 every 12 minutes per IP). A correct invite never consults `failed_get`.
- The app stops automatic syncs while the stored error is `invite-required` or `capacity-reached`. Each refused new-key PUT spends server rate budget, and automatic retries would replace the message with "Too many sync requests" and hide the field. Syncs the user starts ('manual', 'enabled', 'key', and the new 'invite') still run.
- deploy/check.sh tests the invite only in container mode. A live run still never creates a document and never tries to, so it spends no new-key budget on staging or production.

Coupling: phase 06 plans 06-13 (edits app/src/components/SyncCard.tsx) and 06-14 (edits app/src/data/types.ts, DexieEngine.ts, MemoryRepositories.ts, contract/cases.ts) are still to run. Keep the edits to those files small and additive (new field, new rendered block) so those plans merge cleanly. Put the field UI in the new InviteCodeField.tsx, not inline in SyncCard.
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Server: invite code and global caps for new keys, with integration tests and smoke checks</name>
  <files>server/sync/src/keyauth.rs, server/sync/src/config.rs, server/sync/src/error.rs, server/sync/src/store.rs, server/sync/src/api.rs, server/sync/src/limits.rs, server/sync/src/main.rs, server/sync/tests/api.rs, server/sync/tests/limits.rs, server/sync/tests/canary.rs, deploy/sync/Dockerfile, deploy/smoke.sh, deploy/check.sh</files>
  <read_first>server/sync/src/api.rs, server/sync/src/config.rs, server/sync/src/keyauth.rs, server/sync/src/error.rs, server/sync/src/store.rs, server/sync/src/limits.rs (module doc), server/sync/src/main.rs (run), server/sync/tests/api.rs (lines 1-140 helpers, 450-480 row_count and assert helpers), server/sync/tests/limits.rs (lines 1-135 harness and helpers), server/sync/tests/canary.rs (lines 1-150 capture, app, send, assert_clean), deploy/check.sh (lines 1-80 options, 425-480 sync block), deploy/smoke.sh (lines 60-85)</read_first>
  <behavior>
    tests/api.rs (the default helpers send TEST_INVITE_CODE, so every existing test passes unchanged):
    - Right invite: a PUT of a fresh key with `x-invite-code: TEST_INVITE_CODE` gives 200 with the document, and row_count is 1
    - Missing invite: a fresh-key PUT with no invite header gives 403 `{"error":"invite_required"}` with the API headers (no-store, nosniff, application/json), and row_count stays 0
    - Wrong invite: a fresh-key PUT gives 403 invite_required with nothing stored for each of: a different code, TEST_INVITE_CODE in upper case, an empty header value, and a 129-byte header value
    - Unset invite (fail closed): with `cfg.invite_code = None`, a fresh-key PUT carrying TEST_INVITE_CODE still gives 403 invite_required and stores nothing. A row seeded through `Store::put` on a second `Store::open(&h.db_path)` connection still gets 200 on PUT and on GET.
    - Existing key: after creating KEY_A with the invite, a PUT of KEY_A with no invite header and one with a wrong invite both give 200, and GET KEY_A gives 200
    - Key cap: with `max_keys = 1`, KEY_A is created (200), a fresh KEY_B gives 507 `{"error":"capacity_reached"}` with row_count 1, a PUT of KEY_A still gives 200, and GET KEY_B gives 404
    - Byte cap: with `max_total_bytes = 1`, KEY_A is created (200), KEY_B gives 507 capacity_reached, KEY_A still syncs
    - Order: with `max_keys = 0`, a wrong invite gives 403 (the invite is checked before the caps) and the right invite gives 507
    - No reply body or header contains the presented invite value (checked inside the send helper)
    tests/limits.rs:
    - Wrong invites spend failed-lookup: with `failed_get_burst = 1`, a wrong invite from IP_A gives 403, a second wrong invite (another fresh key) from IP_A gives 429 with Retry-After, a wrong invite from IP_B gives 403, and a right invite from IP_A gives 200
    - The new-key budget is spent before the invite is checked: with `new_key_burst = 1`, a wrong invite from IP_A gives 403, then a right invite for another fresh key from IP_A gives 429
    tests/canary.rs:
    - the_invite_code_never_reaches_the_log: a fresh-key PUT whose invite header is a canary string gives 403, a PUT with TEST_INVITE_CODE gives 200, and the captured log contains neither value
  </behavior>
  <action>
Write the tests in <behavior> first and see them fail. Then implement:

1. keyauth.rs (locked decision 1), next to the key handling. Add `pub const INVITE_HEADER: &str = "x-invite-code"` and `pub const INVITE_MAX_LEN: usize = 128`. Add `pub struct InviteCode` that holds only the SHA-256 digest of the configured code, never its text. Derive Clone and write `Debug` by hand so it prints `InviteCode(..)`; then no `{:?}` of `Config` can show the code. `InviteCode::parse(raw: &str) -> Option<InviteCode>` returns Some only when raw is 1..=INVITE_MAX_LEN bytes and every byte is in `b'!'..=b'~'`. Add `pub fn invite_ok(headers: &HeaderMap, expected: Option<&InviteCode>) -> bool`. It returns false when `expected` is None (fail closed) or the header is missing, empty or longer than INVITE_MAX_LEN bytes. Otherwise it hashes the header's raw bytes (`HeaderValue::as_bytes`) with Sha256 and compares the two 32-byte digests in constant time: `|=` the XOR of every byte pair into one u8 accumulator (no early exit, no slice `==`), pass the accumulator through `std::hint::black_box`, and return whether it is zero. Add no crate to Cargo.toml. Extend the module doc: the invite value, like the key, is never stored as text, logged or echoed.

2. config.rs (locked decision 2). Add the fields `invite_code: Option<InviteCode>`, `max_keys: u64` and `max_total_bytes: u64`. Add the constants `DEFAULT_MAX_KEYS: u64 = 100` and `DEFAULT_MAX_TOTAL_BYTES: u64 = 104_857_600` (100 MiB), and `pub const TEST_INVITE_CODE: &str = "test-invite-code"`, with a doc comment saying it is the code `for_tests` configures. In `from_env`, read SYNC_INVITE_CODE: unset or empty gives None; a set value goes through `InviteCode::parse`, and if that fails return `Err` with the text "SYNC_INVITE_CODE must be 1 to 128 visible ASCII characters without spaces". The error never contains the value. For SYNC_MAX_KEYS and SYNC_MAX_TOTAL_BYTES: unset or empty gives the default, otherwise parse as u64 and on failure return an `Err` that names the variable and the bad value (neither is secret), in the style of the SYNC_BIND error. Add a small `env_u64(name, default) -> Result<u64, String>` helper beside `env_or`. Update the from_env doc comment to list the three new variables. In `for_tests`, set the invite to `InviteCode::parse(TEST_INVITE_CODE)` and both caps to `u64::MAX` (off, like the rate limits there); tests that need a cap set the field.

3. error.rs. Add `InviteRequired` (StatusCode::FORBIDDEN, code "invite_required") and `CapacityReached` (StatusCode::INSUFFICIENT_STORAGE, code "capacity_reached"). Their doc comments say what each means: no valid invite for a new key, and a global key or byte cap reached.

4. store.rs. Add `pub struct Usage { pub keys: u64, pub bytes: u64 }` and `Store::usage(conn: &Connection) -> Result<Usage, StoreError>`. It runs one statement: `SELECT COUNT(*), COALESCE(SUM(length(CAST(doc AS BLOB))), 0) FROM progress`. The CAST makes length count bytes rather than characters. Convert each i64 with `u64::try_from(..).unwrap_or(0)`.

5. api.rs. In `put_progress`, right after `key_hash` succeeds, compute `invite_ok(&headers, app.cfg.invite_code.as_ref())` and pass the bool through `put_authenticated` into `put_blocking`. The header bytes never leave `put_progress`. In `put_blocking`, inside the `is_new_key` branch, apply locked decision 2's order:
   (a) the existing `check_new_key`, which answers 429;
   (b) if the invite is not ok, spend `check_failed_get(ip)`: Ok gives `Err(ApiError::InviteRequired)` and a refusal gives `Err(rate_limited(refused))`, the same shape as the miss in `get_blocking`;
   (c) `Store::usage(&tx)`: if `keys >= cfg.max_keys` or `bytes >= cfg.max_total_bytes`, return `Err(ApiError::CapacityReached)`;
   (d) the existing `Store::put` and commit.
   Every early return drops the transaction, so nothing is stored. Existing keys skip the whole branch. Rewrite the put_blocking doc comment to describe the four steps. GET is unchanged.

6. limits.rs: change only the module doc. `failed_get` now also counts missing or wrong invite codes on a new-key PUT, so guessing the invite code is as slow as guessing a key, and the new-key budget is spent on every new-key attempt first.

7. main.rs `run()`: after `Config::from_env`, when `cfg.invite_code` is None, log one `tracing::warn!` line saying SYNC_INVITE_CODE is not set, so new sync keys are refused while existing keys keep syncing. Never log the code or the config.

8. Test plumbing (locked decision 4). In tests/api.rs, split `harness` into `harness_with(edit: impl FnOnce(&mut Config))`, with `harness()` passing no edit. Add a send variant that takes `invite: Option<&str>` and sets the `x-invite-code` header. `send`, `put` and `get` delegate to it with `Some(TEST_INVITE_CODE)`. In the existing echo assertion, also check that neither the body nor any header contains the presented invite value. tests/limits.rs gets the same default invite header and invite-taking variant in its `send`. In tests/canary.rs, its `send` sends TEST_INVITE_CODE, and the new test uses its own app with `RateLimits::unlimited()` (the existing all-paths test spends its one failed-lookup token on the 404 step). Import TEST_INVITE_CODE from `rummage_sync::config`.

9. Deploy (locked decision 5).
   - deploy/sync/Dockerfile: only extend the header comment. The invite code is a run-time secret from the infra repo's environment and is never set in the image. The two caps have defaults in code. Add no ENV entry for the invite.
   - deploy/smoke.sh: the `rummage-sync-smoke` run gets an `-e` flag that sets the env var SYNC_INVITE_CODE to the throwaway value smoke-invite-code, and the check.sh call gets `--sync-invite-code smoke-invite-code`.
   - deploy/check.sh: add the option `--sync-invite-code CODE`. Parse it into `SYNC_INVITE` like the other options, initialise it to empty, and add it to both usage lines and the header comment. In the container-mode block (`SYNC_CONTAINER` set and `LIVE` = 0), fail at once with a clear message if `SYNC_INVITE` is empty. Before "sync create", add a check named "sync create without invite": a fresh-key PUT of EMPTY_DOC with no invite header must answer 403 with `invite_required` in the body. Then "sync create" adds `-H "X-Invite-Code: $SYNC_INVITE"`. Live runs send no new request.
  </action>
  <verify>
    <automated>cargo test --manifest-path server/Cargo.toml -p rummage-sync --locked && cargo clippy --manifest-path server/Cargo.toml --workspace --all-targets --locked -- -D warnings && cargo fmt --manifest-path server/Cargo.toml --all -- --check && sh -n deploy/check.sh && sh -n deploy/smoke.sh && sh deploy/smoke.sh</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c 'invite_required' server/sync/src/error.rs` [HEAD=0 EXPECT>=1]
    - `grep -c 'INSUFFICIENT_STORAGE' server/sync/src/error.rs` [HEAD=0 EXPECT>=1]
    - `grep -c 'SYNC_INVITE_CODE' server/sync/src/config.rs` [HEAD=0 EXPECT>=1]
    - `grep -c 'SYNC_MAX_KEYS' server/sync/src/config.rs` [HEAD=0 EXPECT>=1]
    - `grep -cE '^[a-z0-9_-]+ = ' server/sync/Cargo.toml` [HEAD=22 EXPECT==22 @54da447 GUARD MUTATION: adding any crate line under [dependencies] makes it 23] (no new dependency)
    - `grep -c 'SYNC_INVITE_CODE=' deploy/sync/Dockerfile` [HEAD=0 EXPECT==0 @54da447 GUARD MUTATION: an ENV entry that assigns the invite variable in the image makes it 1] (no secret in the image)
    - `grep -c 'sync-invite-code' deploy/check.sh` [HEAD=0 EXPECT>=1]
    - All tests in <behavior> exist and pass; every pre-existing rummage-sync test still passes
    - deploy/smoke.sh prints "PASS sync create without invite" and "PASS sync create" and ends with "rummage checks ok"
  </acceptance_criteria>
  <done>A new key needs the right invite (403 invite_required otherwise, fail closed when unset), is refused with 507 capacity_reached at either global cap, and wrong invites spend the failed-lookup budget. Existing keys are unaffected. The invite never reaches a log, a reply or the image. Clippy, fmt, tests and the container smoke run are green.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: App: stored invite code, X-Invite-Code on PUT, error classification and the engine's waiting rule</name>
  <files>app/src/data/types.ts, app/src/data/engines/dexie/DexieEngine.ts, app/src/data/memory/MemoryRepositories.ts, app/src/data/contract/cases.ts, app/src/sync/api.ts, app/src/sync/__tests__/api.test.ts, app/src/sync/syncStore.ts, app/src/sync/syncEngine.ts, app/src/sync/__tests__/syncEngine.test.ts, app/src/sync/syncStatus.ts, app/src/sync/__tests__/syncStatus.test.ts</files>
  <read_first>app/src/sync/api.ts, app/src/sync/__tests__/api.test.ts, app/src/sync/syncEngine.ts, app/src/sync/__tests__/syncEngine.test.ts (lines 1-120 harness), app/src/sync/syncStatus.ts, app/src/sync/__tests__/syncStatus.test.ts, app/src/sync/syncStore.ts, app/src/data/types.ts (SyncState, around line 121), app/src/data/engines/dexie/DexieEngine.ts (lines 36-90 and 368-405), app/src/data/memory/MemoryRepositories.ts (lines 45-56), app/src/data/contract/cases.ts (lines 920-945 and 1145-1185)</read_first>
  <behavior>
    api.test.ts:
    - 403 `{"error":"invite_required"}` on PUT gives `{kind:'error', code:'invite-required'}`; any other 403 gives code 'server'; 507 gives 'capacity-reached'; the existing mappings (401, 413, 422, 429) are unchanged
    - A PUT with inviteCode 'family-code' sends the header `X-Invite-Code: family-code`; a PUT with null or no inviteCode sends no such header; a GET never sends it; the URL never contains the code
    - cleanInviteCode: '  family-code ' gives 'family-code'; '' and '   ' give null; 'two words' gives null; 'é-code' gives null; 128 '!' characters are kept and 129 give null
    syncEngine.test.ts (the harness records `inviteCode: options?.inviteCode`):
    - With no stored code, put gets inviteCode null; after `syncState.update({inviteCode:'family-code'})` it gets 'family-code'
    - An 'invite-required' answer stores and publishes lastError 'invite-required'; then sync('debounce'), sync('resume'), sync('online'), sync('hidden') and sync('start') make no put call; sync('manual') makes one
    - The same waiting rule holds for 'capacity-reached'
    - setInviteCode('family-code') stores the code, publishes inviteCode, and makes one put with inviteCode 'family-code'; an ok answer clears lastError to null
    - reload() publishes the stored inviteCode
    syncStatus.test.ts:
    - errorCopy('invite-required') and errorCopy('capacity-reached') return the copy in the action; statusLine with those lastErrors is kind 'error' with that text
    - noticeCopy('invite-required') is 'Sync needs an invite code.' and noticeCopy('capacity-reached') is null
    contract (both engines):
    - empty syncState and update results include inviteCode null
    - a stored invite code survives later updates of other fields
  </behavior>
  <action>
Write the tests first, then implement (locked decisions 3 and 4):

1. Storage. In types.ts, `SyncState` gains `inviteCode: string | null`, with a doc comment: the family invite code the sync server asks for before it saves a new key; null until the user enters one. In DexieEngine.ts, `EMPTY_SYNC` gets inviteCode null. `SyncRow` makes inviteCode optional, the same way it handles syncEnabled (omit it from SyncState and add `inviteCode?: string | null`), and `toSyncState` maps `row.inviteCode ?? null`, so rows stored before this change read as null. Do not bump the Dexie version: sync_state indexes only `id`. MemoryRepositories.ts starts with inviteCode null. In contract/cases.ts, add `inviteCode: null` to the two expected objects (the empty store and the update result), and add the case "syncState keeps a stored invite code through later updates": update `{inviteCode:'family-code'}`, then `{lastError:'server'}`, then check `get().inviteCode`.

2. api.ts (the existing classification lives here, so extend `errorCode`).
   - Export `INVITE_MAX_LENGTH = 128` and `cleanInviteCode(text: string): string | null`. It trims, then returns null when the result is empty, longer than 128, or has any character outside U+0021..U+007E. That is the server's rule, and it keeps `fetch` from throwing on a non-Latin-1 header value, which `request()` would report as offline.
   - `SyncErrorCode` adds 'invite-required' and 'capacity-reached'. `errorCode` maps status 403 with body error 'invite_required' to 'invite-required' (any other 403 stays 'server') and status 507 to 'capacity-reached'.
   - The `SyncApi.put` options type and the `putProgress` options gain `inviteCode?: string | null`. `request()` sets the header `X-Invite-Code` only for a PUT with a non-empty code, never on GET, never in the URL or body.
   - Extend the top-of-file comment: the invite code is handled like the key.

3. syncStore.ts: `SyncStatus` gains `inviteCode: string | null` (null in INITIAL).

4. syncEngine.ts.
   - `SyncReason` adds 'invite'. `reload()` also publishes inviteCode. `runOnce` passes `inviteCode: state.inviteCode` next to keepalive in the `api.put` options.
   - The waiting rule: right after `runOnce` reads the state, before `running` is published and before drainAll, if `state.lastError` is 'invite-required' or 'capacity-reached' and the reason is not one the user started ('manual', 'enabled', 'key', 'invite'), return without a request. Put a comment by it explaining why: every refused new-key PUT spends the server's per-IP new-key budget, and automatic retries would turn the message into "Too many sync requests" and hide the Invite code field.
   - Add `setInviteCode(code: string): Promise<void>` to the SyncEngine interface and implementation: `syncState.update({ inviteCode: code })`, then `store.publish({ inviteCode: code })`, then `await sync('invite')`.
   - Nothing logs the code.

5. syncStatus.ts.
   - ERROR_COPY 'invite-required': "This sync server needs an invite code before it saves a new sync key. Enter the code below. Your counts are safe on this device."
   - ERROR_COPY 'capacity-reached': "The sync server is full and can't take new sync keys right now. Your counts are safe on this device. Tap Sync now to try again."
   - NOTICE_COPY 'invite-required': "Sync needs an invite code." (the Sets notice then reads "Sync needs an invite code. Open Settings."). Capacity gets no notice, because the user cannot fix it.
   - Change the noticeCopy doc comment from "the two errors" to "the errors the user must act on".
   - All status stays in text, never colour alone (CLAUDE.md accessibility).

6. Update the engine test harness's `puts` record to include inviteCode. Adjust any existing assertion that compares the whole put options or sync-state objects.
  </action>
  <verify>
    <automated>npm --prefix app test -- src/data src/sync && npm --prefix app run typecheck && npm --prefix app run lint</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c 'X-Invite-Code' app/src/sync/api.ts` [HEAD=0 EXPECT>=1]
    - `grep -c 'invite-required' app/src/sync/syncStatus.ts` [HEAD=0 EXPECT>=1]
    - `grep -c 'capacity-reached' app/src/sync/syncStatus.ts` [HEAD=0 EXPECT>=1]
    - `grep -c 'inviteCode' app/src/data/types.ts` [HEAD=0 EXPECT>=1]
    - `grep -c 'inviteCode: state.inviteCode' app/src/sync/syncEngine.ts` [HEAD=0 EXPECT>=1]
    - All <behavior> cases pass under the src/data and src/sync Jest runs; typecheck and lint are clean
  </acceptance_criteria>
  <done>The app stores an invite code with its sync state and sends it on every PUT. It classifies 403 invite_required and 507 capacity_reached into their own codes with plain-text copy. Automatic syncs stop retrying a new key the server has refused, and the engine's setInviteCode saves the code and syncs again.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: App: Invite code field in Settings, fake-server support and e2e, ops docs and PROJECT.md</name>
  <files>app/src/components/InviteCodeField.tsx, app/src/components/SyncCard.tsx, app/src/components/__tests__/syncCard.test.tsx, app/e2e/syncFake.ts, app/e2e/sync-invite.spec.ts, docs/operations.md, PROJECT.md</files>
  <read_first>app/src/components/SyncCard.tsx, app/src/components/__tests__/syncCard.test.tsx, app/src/app/add.tsx (lines 20-30 and 140-160 and 255-295 for the input styling and focus border), app/src/components/PrimaryButton.tsx (props), app/e2e/syncFake.ts, app/e2e/sync-settings.spec.ts (lines 1-30 and 184-206 for the notice pattern), docs/operations.md (lines 336-360), PROJECT.md (lines 334-410, Part 3 API and Security)</read_first>
  <behavior>
    syncCard.test.tsx (the getSyncEngine mock adds a hoisted `setInviteCode` jest.fn resolving to undefined):
    - lastError null or 'capacity-reached': no element labelled "Invite code"
    - lastError 'invite-required': the "Invite code" label, the explanation and the input (accessibility label "Invite code") are shown
    - Typing "  family-code " and pressing "Save invite code" calls setInviteCode('family-code') once
    - Typing "two words" shows "Invite codes use letters, numbers and symbols, with no spaces." and the Save button is disabled
    - With inviteCode 'old-code' stored and lastError 'invite-required', "The server didn't accept this invite code. Check it and save it again." is shown
    e2e/sync-invite.spec.ts (chromium project, fake server):
    - Invite prompt: with `createFakeSyncServer({ inviteCode: 'family-code-42' })`, a fresh app shows the Sets notice "Sync needs an invite code. Open Settings."; clicking it opens /settings, the status shows the invite-required copy and the "Invite code" textbox is visible. A reload then makes no further PUT within 1.5 s (waiting rule). Saving "wrong-code" keeps the invite copy and shows the not-accepted line. Saving "family-code-42" leads to "Synced just now", the textbox disappears and `server.doc(key)` is defined. Every PUT has an empty search string and a body without the invite text, the PUTs after the save carry the inviteCode header 'family-code-42', and no GET carries one.
    - Full server: `failNext(507, {error:'capacity_reached'})` on the first PUT gives a status that starts with "The sync server is full" and no "Invite code" textbox
  </behavior>
  <action>
Write the component tests and the e2e spec first, then implement (locked decisions 3, 4 and 5):

1. app/src/components/InviteCodeField.tsx (new). Props: `{ initial: string | null; rejected: boolean; onSave(code: string): Promise<void> }`. Local state: `text` (starts as `initial ?? ''`), `focused` and `saving`. Render a View with `gap: space.s` containing, in order:
   - a visible label "Invite code" (AppText variant meta, colour textMuted, like "Your sync key" in SyncCard);
   - an explanation (AppText body): "This sync server only saves new sync keys for people who have its invite code. Ask whoever runs it, then enter the code here.";
   - when `rejected`, AppText variant meta, colour danger, `role="alert"`, the text "The server didn't accept this invite code. Check it and save it again." The words carry the meaning and the colour only adds to it;
   - a TextInput with `accessibilityLabel="Invite code"`, `testID="invite-code-input"`, `autoCapitalize="none"`, `autoCorrect={false}`, `autoComplete="off"`, `maxLength={INVITE_MAX_LENGTH}`, `returnKeyType="done"` and `onSubmitEditing` doing the save. Style it with theme tokens only, matching add.tsx's search field: `color.text`, the same fontFamily and input type tokens, a `color.borderStrong` border that turns `color.accent` on focus, the WEB_NO_OUTLINE cast, and card-consistent radius and padding. Hard-code no colours, so dark mode first and light mode both work;
   - when the trimmed text is non-empty but `cleanInviteCode` returns null, AppText meta: "Invite codes use letters, numbers and symbols, with no spaces.";
   - a PrimaryButton "Save invite code", disabled when `cleanInviteCode(text)` is null or a save is running, and busy while saving. Its press calls `onSave(cleaned)`, and `saving` is cleared in `finally`. On a rejected promise, `console.warn` with only `e.name`, the same pattern as SyncCard's onChange. Never log the code.

2. SyncCard.tsx. Right after the status and Sync now row (before the divider), render `<InviteCodeField>` only when `enabled && sync.lastError === 'invite-required'`, with `initial={sync.inviteCode}`, `rejected={sync.inviteCode !== null}` and `onSave={(code) => getSyncEngine().setInviteCode(code)}`. Make no other change to SyncCard; plan 06-13 edits this file next. The full-server case needs nothing here, because the status line copy from Task 2 covers it.

3. app/e2e/syncFake.ts.
   - `createFakeSyncServer` options gain `inviteCode?: string`, documented as making the fake answer like a server with SYNC_INVITE_CODE set.
   - `RecordedRequest` gains `inviteCode: string | null`, read from the `x-invite-code` header.
   - In the PUT branch, after the key match and before the merge: when `options.inviteCode` is set, no document is stored for `slot(key)` and the header is not equal to it, answer `json(403, { error: 'invite_required' })`.
   - Without the option, nothing changes, so every existing spec runs as before.

4. app/e2e/sync-invite.spec.ts (new). Write the two tests in <behavior>, reusing helpers from e2e/helpers and the `progressRequests` filter pattern from sync-settings.spec.ts. Read the key from the `sync-key` testID as openSettings does there. Take the status copy strings from the Task 2 copy verbatim.

5. docs/operations.md, "## Sync" section (locked decision 5). Add a short "Configuration" list of the service's env vars: SYNC_DB_PATH, SYNC_BACKUP_DIR, SYNC_BIND and SYNC_BUILD_ID (set in the image), plus the three new ones.
   - SYNC_INVITE_CODE: a secret set in the infra repo's environment for rummage-sync-staging and rummage-sync-production, with a different value for each. It must be 1 to 128 visible ASCII characters with no spaces, or the service will not start; at least 12 random characters are recommended. When it is unset the service starts, logs a warning and refuses every new key with 403 invite_required, while existing keys keep syncing. Changing it never affects existing keys. Give it to family members setting up a first device or generating a new key; the app asks for it in Settings.
   - SYNC_MAX_KEYS (default 100) and SYNC_MAX_TOTAL_BYTES (default 104857600, 100 MiB): when either is reached, new keys get 507 capacity_reached and existing keys keep working. To raise a cap, set the variable and redeploy. The 18-month cleanup frees room.
   - Change the "rate-limits and size-limits requests itself" bullet to mention the invite code and the global caps too.

6. PROJECT.md, Part 3 (brief, locked decision 5). In the API list, after "If the key is unknown, the server creates it", add: only with a valid `X-Invite-Code` and while below the global caps. In the Security list, add one bullet: the invite code (`SYNC_INVITE_CODE`, constant-time compare, 403 invite_required, fail closed when unset, never logged) and the global caps (`SYNC_MAX_KEYS`, `SYNC_MAX_TOTAL_BYTES`, 507 capacity_reached) on new keys only.
  </action>
  <verify>
    <automated>npm --prefix app test -- src/components src/sync && npm --prefix app run typecheck && npm --prefix app run lint && RUMMAGE_DATA=fixture npm --prefix app run export:test && npm --prefix app run e2e -- e2e/sync-invite.spec.ts e2e/sync-settings.spec.ts e2e/a11y.spec.ts</automated>
  </verify>
  <acceptance_criteria>
    - `test -f app/e2e/sync-invite.spec.ts` (absent at HEAD)
    - `grep -c 'inviteCode' app/e2e/syncFake.ts` [HEAD=0 EXPECT>=1]
    - `grep -c 'setInviteCode' app/src/components/SyncCard.tsx` [HEAD=0 EXPECT>=1]
    - `grep -c 'SYNC_INVITE_CODE' docs/operations.md` [HEAD=0 EXPECT>=1]
    - `grep -c 'SYNC_MAX_TOTAL_BYTES' docs/operations.md` [HEAD=0 EXPECT>=1]
    - `grep -ci 'invite code' PROJECT.md` [HEAD=0 EXPECT>=1]
    - The component tests and both new e2e tests pass; sync-settings.spec.ts and a11y.spec.ts still pass
  </acceptance_criteria>
  <done>When the server needs an invite, Settings shows a labelled Invite code field with an explanation. Saving a code stores it and syncs, and a rejected code is explained in words. A full server is explained in text. The fake server and e2e cover the flow, and the ops docs and PROJECT.md describe the invite code and caps.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| internet to sync service | Unauthenticated PUTs with attacker-chosen keys, headers and bodies |
| operator env to sync service | SYNC_INVITE_CODE secret and cap values enter through the container environment |
| user input to app storage | The typed invite code is stored on the device and sent as a header |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-uxz-01 | Elevation of privilege | put_blocking new-key branch | high | mitigate | A new key requires invite_ok(); fail closed when SYNC_INVITE_CODE is unset (Task 1 steps 1, 5) |
| T-uxz-02 | Denial of service | SQLite store / disk | high | mitigate | Global SYNC_MAX_KEYS and SYNC_MAX_TOTAL_BYTES checked inside the BEGIN IMMEDIATE transaction before insert; 507 capacity_reached (Task 1 steps 4, 5) |
| T-uxz-03 | Information disclosure | config, logs, replies, image | high | mitigate | Only the SHA-256 digest is kept, Debug is redacted, nothing logs it, no Dockerfile ENV; canary test and send-helper echo checks (Task 1 steps 1, 2, 7, 8, 9) |
| T-uxz-04 | Spoofing (guessing) | invite comparison | medium | mitigate | The new-key limiter is spent before the invite check, wrong or missing invites spend failed_get, the comparison is constant time over fixed-length digests, the header is capped at 128 bytes, and the ops doc asks for at least 12 random characters (Task 1 steps 1, 5; Task 3 step 5) |
| T-uxz-05 | Denial of service | global caps | low | accept | Whoever holds the invite could fill the caps and block other new keys; existing keys keep working and the operator raises the caps or changes the invite |
| T-uxz-06 | Information disclosure | app IndexedDB sync_state | low | accept | The invite code sits next to the sync key, a stronger secret, in the same on-device storage; it is sent only in a same-origin header |
| T-uxz-SC | Tampering | npm/pip/cargo installs | low | accept | No package is added (Cargo.toml line-count gate in Task 1) |
</threat_model>

<verification>
- `cargo test --manifest-path server/Cargo.toml -p rummage-sync --locked`, clippy with `-D warnings` and `cargo fmt --check` are green
- `sh deploy/smoke.sh` ends with "rummage checks ok" and includes "PASS sync create without invite"
- `npm --prefix app test -- src/data src/sync src/components`, typecheck and lint are green
- The e2e specs sync-invite, sync-settings and a11y pass after `RUMMAGE_DATA=fixture npm --prefix app run export:test`
</verification>

<success_criteria>
- A stranger without the invite code cannot create a sync key (403 invite_required, nothing stored), and an unconfigured server refuses all new keys
- The total number of keys and the stored bytes are capped (507 capacity_reached), and existing families keep syncing regardless
- A family member on a new device is asked for the invite code in Settings, in accessible text, and syncs once it is entered
- CI smoke, the Rust tests and the app tests prove all of the above, and the ops docs tell the operator how to set the invite code and caps
</success_criteria>

<output>
Create `.planning/quick/261205-uxz-sync-server-abuse-protection-global-caps/261205-uxz-SUMMARY.md` when done
</output>
