---
phase: 06-sync
fixed_at: 2026-12-17T12:00:00Z
review_path: /home/reset/Coding/rummage/.planning/phases/06-sync/06-REVIEW.md
iteration: 1
findings_in_scope: 9
fixed: 7
skipped: 2
status: partial
---

# Phase 6: Code Review Fix Report

**Fixed at:** 2026-12-17
**Source review:** `.planning/phases/06-sync/06-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 9 (fix_scope `all`)
- Fixed: 7 (WR-01, WR-02, WR-03, IN-01, IN-02, IN-04 as code or docs changes, WR-04 as documentation only)
- Skipped: 2 (CR-01 already fixed before this run, IN-03 left for a decision)

CR-01 is counted as skipped because this run did not touch it. It is not an open finding.

**Where the work ran:** the edits, commits and all gates ran in the main checkout (`/home/reset/Coding/rummage`, branch `main`), not in a throwaway git worktree. The foreground session was waiting on this agent, so nothing raced it, and a fresh worktree has no `node_modules`, so the app gates and the Playwright export could not run there. Every fix is one commit directly on `main`.

## Fixed Issues

### WR-01: A stored document has no size cap; only the incoming request is limited

**Files modified:** `server/sync/src/api.rs`, `server/sync/src/doc.rs`, `server/sync/tests/api.rs`
**Commit:** c475782
**Applied fix:** After `merge_documents`, `put_blocking` checks the merged document against the per-document limits (`max_sets`, per-set `max_found`) with the new `doc::within_size_limits`. For an existing key it also compares the store's byte usage before and after the write, and refuses a write that pushes the total past `max_total_bytes` while growing it. A write that does not grow the document always goes through, even when the store is full (the existing byte-cap test still holds). Both refusals answer 413 `payload_too_large`, which the app already maps to its `refused` status ("The server refused this progress because it is too large", `app/src/sync/api.ts:70` and `syncStatus.ts`). I chose 413 over 507 on purpose: the 507 copy says the server "can't take new sync keys", which would be wrong for an existing key. Nothing is stored on refusal, because the transaction is dropped. New tests: a merge over `max_sets` is 413 and leaves the stored document unchanged, an update at the limit still works, and an existing key cannot grow past the byte cap but can resync without growing. No app change was needed. The per-set found list is replaced whole by a merge, never unioned, so only the set count and the total bytes can grow; the found-list check is a guard and has no test of its own.

### WR-02: Per-IP limits can be bypassed from IPv6, and the invite code has no strength floor

**Files modified:** `server/sync/src/limits.rs`, `server/sync/src/keyauth.rs`, `server/sync/src/config.rs`, `server/sync/tests/limits.rs`, `docs/operations.md`
**Commit:** be27151
**Applied fix:** All three limiters now key on `bucket_key(ip)`: an IPv4 address is unchanged, an IPv4-mapped IPv6 address counts as its IPv4 address, and any other IPv6 address is cut to its /64 prefix. `InviteCode::parse` now requires 12 to 128 visible ASCII characters (`INVITE_MIN_LEN = 12`). `Config::from_env` already turned a parse failure into a startup error, so a short code fails closed at start with a message naming the range, as a malformed code did before. An unset code keeps its current behaviour (the service starts, warns and refuses new keys). The test code (16 characters) and the smoke code (17) are above the floor. Added unit tests for `bucket_key` and `parse`, and an integration test that rotating the low 64 bits does not refill the new-key or failed-lookup budget while the next /64 is separate. `docs/operations.md` now states the 12-character floor, and (together with WR-01) the 413 cases for an existing key. That doc edit was committed in this commit rather than in the WR-01 commit.

### WR-03: A local edit can move a set's `updatedAt` backwards, so the edit loses on the next sync

**Files modified:** `app/src/data/changes.ts`, `app/src/data/engines/dexie/DexieEngine.ts`, `app/src/data/memory/MemoryRepositories.ts`, `app/src/data/contract/cases.ts`
**Commit:** 9ac1e4c
**Applied fix:** New shared helper `nextUpdatedAt(nowIso, currentIso)` in `data/changes.ts` returns `nowIso` when it is later, else the current stamp plus 1 ms. Both engines use it in `setFound` and `applyChange`, from the row each transaction already reads, so the tap path has no new read (a string compare only; `perf-guard.spec.ts` passes). I applied it to the two other local writes that stamp `updatedAt` as well, `removeSet` (tombstone `updatedAt`; `deletedAt` stays the real time) and the re-add in `addSet` over a tombstone, so a re-add still beats the tombstone under skew. The history entry keeps the real tap time. Four contract cases cover both engines (Dexie and memory run them in Jest): setFound and applyChange after a remote stamp ahead of now, a tap at exactly the stored stamp, and removeSet plus re-add. The blank-set merge rule and the first-count pile storage were not touched.

**Residual, needs a decision (not changed here):** D-21 clamps an upload's `updatedAt` to the device's `now` (`clampTimestamps`, applied in `readForSync`). If the other device's stamp is ahead of this device's clock, the new stamp (remote + 1 ms) is also ahead of `now`, so the upload clamp lowers it back to `now`, which is below the remote's stamp. Locally the tap now keeps a proper stamp, but on the wire it can still lose in that exact skew window until the clock catches up, which is at most about 5 minutes. A full fix means letting the clamp pass stamps up to about `now + 4 min` (inside the server's 300 s tolerance) instead of `now`. That changes the recorded D-21 decision, so I left it. It is the same mechanism as IN-03.

### WR-04: Edits made on two devices before they sync are not merged; one side's counts are discarded

**Files modified:** `.planning/phases/06-sync/06-CONTEXT.md`
**Commit:** fdbff8d
**Applied fix:** Documented, not changed. Added decision D-24 to the post-research decisions: SYNC-06 is per-set last write wins, the consequence is that concurrent offline edits to the same set keep one side whole, the practical rule for the family (do not count one set on two devices before they sync), and that a per-part merge or a "your newer counts were replaced" notice is a later option (`partsFoundBefore` in `ApplyRemoteResult` already has the data). No code, merge rule or fixture changed, and no per-part merge was implemented.

### IN-01: The "hidden" push silently drops `keepalive` for a document over 60 KB

**Files modified:** `docs/operations.md`
**Commit:** c4ead05
**Applied fix:** Took the reviewer's "note the limit" option. Added a known-limits bullet saying the hidden push only asks for `keepalive` up to 60,000 bytes, what happens above that, and that nothing is lost (counts are on the device and sync at the next trigger). Sending a smaller payload was not done: it needs a design for "changed since last sync", which is out of scope.

### IN-02: The access log tags requests for unknown keys, which its own comment says it does not

**Files modified:** `server/sync/src/accesslog.rs`
**Commit:** 780710d
**Applied fix:** Took the reviewer's "reword the comment" option. The module comment and the `KeyTag` doc now say the tag appears for any well-formed key, known or not. Behaviour is unchanged (the canary tests still pass).

### IN-04: Base images are pinned by tag, not by digest

**Files modified:** `deploy/sync/Dockerfile`
**Commit:** c7a8da2
**Applied fix:** Both `FROM` lines are now `image:tag@sha256:<index digest>`, so the tag stays readable. Digests are the multi-arch index digests read from the registries (rust `sha256:e8e9a265...86b85`, distroless `sha256:9dac0a79...182f`); the rust one was cross-checked with `docker buildx imagetools inspect`. A header comment explains how to update them. The image was not rebuilt here (no Docker build in the gate); `docker build` of a `FROM image:tag@sha256:` line is standard, but the CI deploy workflow is the first real build.

## Skipped Issues

### CR-01: A freshly added set with zero counts overwrites saved counts on the server

**File:** `app/src/data/fromSetFile.ts:37`
**Reason:** already fixed (261217-fr4). Quick task 261217-fr4 (commits 8f7a003, 04bc68c, 6af6a62, a3af213) is merged on main and the disposition marks it fixed. Not touched.
**Original issue:** A new set with `updatedAt = now` and no counts beat an older entry holding real counts in the merge.

### IN-03: Clamping on upload makes a merged reply re-apply every sync while a remote clock is ahead

**File:** `app/src/data/engines/dexie/DexieEngine.ts:340-352`, `app/src/data/remoteApply.ts:75-101`
**Reason:** skipped: the suggested fix is unsafe without changing D-21. Returning `unchanged` when only a future `updatedAt` differs would keep the clamped local stamp below the remote's, so every later local tap would also stamp below the server's copy and lose (the same mechanism as the WR-03 residual). Not storing the clamp locally and clamping only in the upload document has the same cost for the contract case `readForSync clamps ... and stores the clamp`. It needs the clamp decision first. The symptom is cosmetic (an extra revision bump and a Sets list reload for at most about 5 minutes) and no data is lost.
**Original issue:** While a remote clock is ahead, each sync re-applies the same entry and reloads the Sets list.

## Verification

All gates ran in the main checkout, after the last commit (c4ead05). The working tree was clean apart from the untracked `.planning/state.json`, which already existed.

| Gate | Result |
|------|--------|
| `cargo fmt --check` (`--manifest-path server/Cargo.toml`) | pass |
| `cargo clippy --workspace --locked --all-targets -- -D warnings` | pass |
| `cargo test --workspace --locked` | pass (sync lib 132, tests/api 39, canary 5, jobs 7, limits 12, merge fixtures 3, plus pipeline) |
| `npm --prefix app run lint` | pass |
| `npm --prefix app run typecheck` | pass |
| `npm --prefix app run format:check` | pass |
| `npm --prefix app test` | pass (48 suites, 1015 tests) |
| `RUMMAGE_DATA=fixture npm --prefix app run export:test` | pass (sw.js 39 precache entries) |
| `npm --prefix app run e2e -- sync-key sync-restore sync-two-devices sync-triggers sync-settings sync-invite perf-guard` | pass, 34 of 34 (5.7 min) |

Not run: a Docker image build (IN-04), and the Playwright contract page (`/spike`) beyond what the e2e files above cover. Nothing was pushed or deployed.

---

_Fixed: 2026-12-17_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
