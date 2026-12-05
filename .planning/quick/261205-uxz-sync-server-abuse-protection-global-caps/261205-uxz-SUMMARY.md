---
phase: quick-261205-uxz
plan: 01
subsystem: sync
tags: [sync, security, invite-code, rate-limit, caps]
requires: []
provides:
  - "Sync server invite code for new keys (403 invite_required, fail closed)"
  - "Global key and byte caps (507 capacity_reached)"
  - "App Invite code field, X-Invite-Code header, invite-required and capacity-reached classification"
affects: [server/sync, deploy, app/sync, app/components/SyncCard]
tech-stack:
  added: []
  patterns:
    - "Config holds only a SHA-256 digest of the invite code; constant-time XOR-fold compare"
key-files:
  created:
    - app/src/components/InviteCodeField.tsx
    - app/e2e/sync-invite.spec.ts
  modified:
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
    - app/src/sync/syncStore.ts
    - app/src/sync/syncEngine.ts
    - app/src/sync/syncStatus.ts
    - app/src/components/SyncCard.tsx
    - app/e2e/syncFake.ts
    - docs/operations.md
    - PROJECT.md
decisions:
  - "Invite compared as SHA-256 digests with an XOR fold and black_box; no new crate"
  - "Set-but-invalid SYNC_INVITE_CODE stops the server at start; unset only warns and refuses new keys"
  - "Automatic syncs stop while lastError is invite-required or capacity-reached; user-started syncs still run"
  - "Caps mean full when reached (keys >= max or bytes >= max); the new document's own size is not added"
metrics:
  duration: "about 1 hour"
  completed: 2026-12-05
status: complete
actuals:
  tokens: 60000
  tasks: 3
  commits: 3
plan_head_before: a34f6e4bb38406d1e1ec97365e7decf7433ffb4e
plan_head_after: 53d17c7ea11abf6e7966e28540eeafe70a7a3e76
---

# Phase quick-261205-uxz Plan 01: Sync server abuse protection Summary

A new sync key now needs the family invite code and fits under global key and byte caps; existing keys are unaffected, and the app asks for the code in Settings when the server wants it.

## What was built

- **Server (Task 1, 8ed922e):** `InviteCode` (digest only, redacted Debug) and `invite_ok` in keyauth.rs; `SYNC_INVITE_CODE`, `SYNC_MAX_KEYS` (100), `SYNC_MAX_TOTAL_BYTES` (100 MiB) in config.rs; `ApiError::InviteRequired` (403) and `CapacityReached` (507); `Store::usage`; `put_blocking` runs new-key rate limit, invite (spending the failed-lookup budget), caps, then insert inside the immediate transaction. Startup logs one warning when no invite is set. smoke.sh and check.sh test 403 without and 200 with the invite.
- **App logic (Task 2, 2648b44):** `SyncState.inviteCode` in both engines (old Dexie rows read as null, no version bump), `X-Invite-Code` on PUT only, `cleanInviteCode`, `invite-required` and `capacity-reached` codes with plain-text copy, a waiting rule that stops automatic syncs while the server refuses, `setInviteCode`.
- **App UI, fake, docs (Task 3, 53d17c7):** `InviteCodeField` (label, explanation, rejected and malformed messages in words, Save invite code) shown from SyncCard only on invite-required; syncFake `inviteCode` option; `sync-invite.spec.ts`; docs/operations.md Configuration list; PROJECT.md notes.

## Verification

- `cargo test -p rummage-sync --locked`: all pass (37 api tests, 5 canary, 11 limits and the rest)
- `cargo clippy --workspace --all-targets --locked -- -D warnings`: clean; `cargo fmt --check`: clean
- `npm test` (full app Jest): 46 suites, 927 tests pass; `tsc --noEmit` and `eslint .` clean
- Playwright: `sync-invite.spec.ts` (2), `sync-settings.spec.ts` (7), `a11y.spec.ts` (4): 13 passed
- `sh deploy/smoke.sh`: ended `smoke ok`, including "PASS sync create without invite", "PASS sync create" and "rummage checks ok"
- Acceptance greps: Cargo.toml dependency lines 22 (unchanged); `SYNC_INVITE_CODE=` in Dockerfile 0

## Deviations from Plan

None in behaviour. Process notes:

- Tests and implementation were written together per task rather than strict red-then-green commits (the plan's tasks are single commits).
- The worktree had no `app/node_modules`, so `npm ci` was run in `app/` from the existing lockfile (no dependency added).

## User setup required

Set `SYNC_INVITE_CODE` (random, at least 12 visible ASCII characters, no spaces, different per environment) in the infra repo's environment for rummage-sync-staging and rummage-sync-production before the next sync deploy. Until then the service refuses all new keys. `SYNC_MAX_KEYS` and `SYNC_MAX_TOTAL_BYTES` are optional.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model.

## Self-Check: PASSED

- Files: InviteCodeField.tsx, sync-invite.spec.ts present; commits 8ed922e, 2648b44, 53d17c7 are ancestors of HEAD.
