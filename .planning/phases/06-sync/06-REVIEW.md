---
phase: 06-sync
reviewed: 2026-12-17T00:00:00Z
depth: standard
files_reviewed: 169
files_reviewed_list:
  - .github/workflows/ci.yml
  - .github/workflows/deploy.yml
  - .github/workflows/promote.yml
  - app/e2e/history.spec.ts
  - app/e2e/part-detail.spec.ts
  - app/e2e/piles.spec.ts
  - app/e2e/pwa/sw-build.spec.ts
  - app/e2e/shell.spec.ts
  - app/e2e/storage-row.spec.ts
  - app/e2e/sync-key.spec.ts
  - app/e2e/sync-restore.spec.ts
  - app/e2e/sync-settings.spec.ts
  - app/e2e/sync-triggers.spec.ts
  - app/e2e/sync-two-devices.spec.ts
  - app/e2e/syncFake.ts
  - app/package-lock.json
  - app/package.json
  - app/scripts/build-sw.mjs
  - app/scripts/serve-export.mjs
  - app/src/app/(tabs)/index.tsx
  - app/src/app/(tabs)/settings.tsx
  - app/src/app/_layout.tsx
  - app/src/app/set/[setNum].tsx
  - app/src/app/sync-key.tsx
  - app/src/catalog/__tests__/catalog.test.ts
  - app/src/catalog/fetchMeta.ts
  - app/src/catalog/guards.ts
  - app/src/components/ConfirmDialog.tsx
  - app/src/components/Icon.tsx
  - app/src/components/KeyOffer.tsx
  - app/src/components/OverflowMenu.tsx
  - app/src/components/PartDetailModal.tsx
  - app/src/components/PartImage.tsx
  - app/src/components/PartTile.tsx
  - app/src/components/PileHeader.tsx
  - app/src/components/PileRail.tsx
  - app/src/components/PrimaryButton.tsx
  - app/src/components/ProgressRing.tsx
  - app/src/components/QrCode.tsx
  - app/src/components/RecentChangesSheet.tsx
  - app/src/components/SetCard.tsx
  - app/src/components/SetsList.tsx
  - app/src/components/SortingHeader.tsx
  - app/src/components/SwitchRow.tsx
  - app/src/components/SyncCard.tsx
  - app/src/components/SyncKeyBox.tsx
  - app/src/components/SyncNotice.tsx
  - app/src/components/SyncStatusLine.tsx
  - app/src/components/__tests__/components.test.tsx
  - app/src/components/__tests__/partDetail.test.tsx
  - app/src/components/__tests__/recentChanges.test.tsx
  - app/src/components/__tests__/removeSet.test.tsx
  - app/src/components/__tests__/syncCard.test.tsx
  - app/src/data/RepositoriesProvider.tsx
  - app/src/data/changes.ts
  - app/src/data/contract/cases.ts
  - app/src/data/engines/dexie/DexieEngine.ts
  - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
  - app/src/data/memory/MemoryRepositories.ts
  - app/src/data/remoteApply.ts
  - app/src/data/repositories.ts
  - app/src/data/types.ts
  - app/src/offline/__tests__/storageStatus.test.ts
  - app/src/offline/persistence.d.ts
  - app/src/offline/persistence.native.ts
  - app/src/offline/persistence.web.ts
  - app/src/offline/releaseRemovedSet.ts
  - app/src/offline/storageStatus.ts
  - app/src/sorting/__tests__/history.test.ts
  - app/src/sorting/__tests__/piles.test.ts
  - app/src/sorting/__tests__/store.test.ts
  - app/src/sorting/__tests__/useSortingSet.test.tsx
  - app/src/sorting/createSorting.ts
  - app/src/sorting/history.ts
  - app/src/sorting/partDetail.ts
  - app/src/sorting/piles.ts
  - app/src/sorting/store.ts
  - app/src/sorting/useSortingSet.ts
  - app/src/sync/SyncStartup.tsx
  - app/src/sync/__tests__/api.test.ts
  - app/src/sync/__tests__/changeNotifier.test.ts
  - app/src/sync/__tests__/document.test.ts
  - app/src/sync/__tests__/key.test.ts
  - app/src/sync/__tests__/keyFlows.test.ts
  - app/src/sync/__tests__/merge.test.ts
  - app/src/sync/__tests__/qr.test.ts
  - app/src/sync/__tests__/restore.test.ts
  - app/src/sync/__tests__/scheduler.test.ts
  - app/src/sync/__tests__/syncEngine.test.ts
  - app/src/sync/__tests__/syncStatus.test.ts
  - app/src/sync/api.ts
  - app/src/sync/changeNotifier.ts
  - app/src/sync/clipboard.d.ts
  - app/src/sync/clipboard.native.ts
  - app/src/sync/clipboard.web.ts
  - app/src/sync/document.ts
  - app/src/sync/key.ts
  - app/src/sync/keyFlows.ts
  - app/src/sync/merge.ts
  - app/src/sync/qr.ts
  - app/src/sync/restore.ts
  - app/src/sync/restoreStore.ts
  - app/src/sync/scheduler.ts
  - app/src/sync/syncBridge.ts
  - app/src/sync/syncEngine.ts
  - app/src/sync/syncStatus.ts
  - app/src/sync/syncStore.ts
  - app/src/sync/triggers.d.ts
  - app/src/sync/triggers.native.ts
  - app/src/sync/triggers.web.ts
  - app/src/theme/fonts.ts
  - app/src/theme/tokens.ts
  - deploy/check-infra.py
  - deploy/check.sh
  - deploy/dispatch.sh
  - deploy/dispatch.test.sh
  - deploy/smoke.sh
  - deploy/sync/Dockerfile
  - deploy/web/nginx.conf
  - docs/operations.md
  - server/Cargo.lock
  - server/Cargo.toml
  - server/sync/Cargo.toml
  - server/sync/src/accesslog.rs
  - server/sync/src/api.rs
  - server/sync/src/config.rs
  - server/sync/src/doc.rs
  - server/sync/src/error.rs
  - server/sync/src/jobs.rs
  - server/sync/src/keyauth.rs
  - server/sync/src/lib.rs
  - server/sync/src/limits.rs
  - server/sync/src/main.rs
  - server/sync/src/merge.rs
  - server/sync/src/store.rs
  - server/sync/tests/api.rs
  - server/sync/tests/canary.rs
  - server/sync/tests/fixtures/merge/01-newer-incoming-replaces-stored.json
  - server/sync/tests/fixtures/merge/02-newer-stored-is-kept.json
  - server/sync/tests/fixtures/merge/03-equal-time-tombstone-beats-live.json
  - server/sync/tests/fixtures/merge/04-equal-time-stored-tombstone-beats-live.json
  - server/sync/tests/fixtures/merge/05-equal-time-larger-count-wins.json
  - server/sync/tests/fixtures/merge/06-equal-time-larger-count-wins-stored.json
  - server/sync/tests/fixtures/merge/07-equal-time-longer-list-wins.json
  - server/sync/tests/fixtures/merge/08-equal-time-part-number-before-count.json
  - server/sync/tests/fixtures/merge/09-equal-time-shopping-list-true-wins.json
  - server/sync/tests/fixtures/merge/10-equal-time-pile-null-is-smallest.json
  - server/sync/tests/fixtures/merge/11-equal-time-pile-string-order.json
  - server/sync/tests/fixtures/merge/12-full-tie-keeps-stored.json
  - server/sync/tests/fixtures/merge/13-tombstone-newer-than-live-wins.json
  - server/sync/tests/fixtures/merge/14-live-newer-than-tombstone-readded.json
  - server/sync/tests/fixtures/merge/15-set-only-in-stored.json
  - server/sync/tests/fixtures/merge/16-set-only-in-incoming.json
  - server/sync/tests/fixtures/merge/17-union-of-different-sets.json
  - server/sync/tests/fixtures/merge/18-tombstone-older-than-90-days-dropped.json
  - server/sync/tests/fixtures/merge/19-tombstone-exactly-90-days-kept.json
  - server/sync/tests/fixtures/merge/20-stored-old-tombstone-dropped.json
  - server/sync/tests/fixtures/merge/21-clock-exactly-300s-ahead-accepted.json
  - server/sync/tests/fixtures/merge/22-clock-301s-ahead-rejected.json
  - server/sync/tests/fixtures/merge/23-clock-deleted-at-301s-ahead-rejected.json
  - server/sync/tests/fixtures/merge/24-both-empty.json
  - server/sync/tests/fixtures/merge/25-stored-empty-incoming-non-empty.json
  - server/sync/tests/fixtures/merge/26-incoming-empty-stored-non-empty.json
  - server/sync/tests/fixtures/merge/27-found-order-independent.json
  - server/sync/tests/fixtures/merge/28-found-sorted-for-one-sided-set.json
  - server/sync/tests/fixtures/merge/29-equal-time-found-compared-after-sorting.json
  - server/sync/tests/jobs.rs
  - server/sync/tests/limits.rs
  - server/sync/tests/merge_fixtures.rs
findings:
  critical: 1
  warning: 4
  info: 4
  total: 9
  necessity: 0
status: issues_found
---

# Phase 6: Code Review Report

**Reviewed:** 2026-12-17
**Depth:** standard
**Files Reviewed:** 169
**Status:** issues_found

## Summary

The sync server (`server/sync/src`), the app sync engine and merge (`app/src/sync`, `app/src/data/remoteApply.ts`, the Dexie and memory `sync` repositories) and the deploy scripts and workflows were read in full. The test files, the 29 merge fixtures and the lockfiles were not reviewed line by line.

Security hygiene on the server is good. The key is read only from `Authorization: Bearer`, is hashed straight away and is never held in a struct or logged. The access log writes a fixed route label and an 8-character hash prefix and never touches headers or the URI. The body limit gives a JSON 413. The invite code is compared by digest and is not stored as text. All SQL uses bound parameters. The Rust and TypeScript merges implement the same total order. I found no injection, path-traversal or secret-handling defects. A scan of the real `out/v1` set files found no part number, set number or count that the server validators would reject, so a valid set cannot block a whole document.

The main concern is the phase goal, "no lost taps". The per-set last-write-wins model has one case where a never-counted set silently overwrites the saved counts. The `updatedAt` stamping can go backwards, and concurrent offline edits are discarded wholesale. The server also has no cap on how large one stored document can grow, and its rate limiting is weak for IPv6 clients.

No necessity findings. `necessity-review.md` was read and nothing met its evidence rule.

## Critical Issues

### CR-01: A freshly added set with zero counts overwrites saved counts on the server (key adoption, or the same set added on two devices)

**File:** `app/src/data/fromSetFile.ts:37` (also `app/src/data/engines/dexie/DexieEngine.ts` `addSet`, `app/src/sync/keyFlows.ts:73`, `server/sync/src/merge.rs:46`)
**Issue:** `toSetRecord` stamps a new set with `updatedAt = now` and `found = []`. The merge treats `updatedAt` as the only first-order criterion, so that empty entry beats any older entry that holds real counts. Two reachable paths:
1. After an iOS wipe the user enters their old key with "Use an existing sync key". If they added the set on the new device first, which is the natural thing to do, the empty local entry is newer than the old document's entry. `useExistingKey` PUTs it, the server keeps it, and the reply applies zero counts everywhere. The saved counts are now gone from the server and from the device. This is the exact scenario Phase 6 exists to protect. The key-entry screen text says "The sets on this device are kept and joined with the saved progress", which is untrue for any set both sides have.
2. The same set added on the iPad before the iPhone's counts have synced does the same thing.

The only recovery is the 14-day server backup. The guard in `KeyOffer` only shows the key offer while there are zero sets, so it does not stop this.
**Fix:** A set that has never had a count change must not outrank a set that has. Options:
- Stamp an add that creates a new row (no tombstone being replaced) with a minimum `updatedAt`, for example `1970-01-01T00:00:00.000Z`. Keep `now` only when the add replaces a local tombstone, so a re-add still beats that tombstone. The first tap then sets a real timestamp. Apply the same rule in `restoredRows`, which already uses the remote stamp, so it needs no change.
- Or, on key adoption, hold back local sets whose `found` is empty and which the server document lists with counts.

Add a contract test: device B adds X with no taps, adopts the key of device A that has counts for X, and X must keep A's counts.

## Warnings

### WR-01: A stored document has no size cap; only the incoming request is limited

**File:** `server/sync/src/api.rs:253-285`, `server/sync/src/doc.rs:107-118`
**Issue:** `validate` enforces `max_sets` and `max_found` on the incoming document only. The merge result is the union of stored and incoming sets, and it is written without a re-check. `max_total_bytes` and `max_keys` are checked only inside `if is_new_key`. Anyone holding one valid key (it is a family-shared secret, and the invite code is the only gate to creating one) can PUT up to 1 MiB of previously unseen set numbers repeatedly. The general limit allows 5 per second. One key's document grows without bound until the disk is full. Tombstones stay for 90 days, so they do not shrink it either. This contradicts the project constraint of "body and size limits" on an unauthenticated endpoint. A later GET of an oversized document would also exceed what the client expects.
**Fix:** After `merge_documents`, re-check the merged document before writing (`merged.sets.len() <= max_sets`, per-set `found.len() <= max_found`) and return `ApiError::InvalidDocument` or `CapacityReached`. Also reject an update that pushes `Store::usage().bytes` over `max_total_bytes` for an existing key, not only for a new one.

### WR-02: Per-IP limits can be bypassed from IPv6, and the invite code has no strength floor

**File:** `server/sync/src/limits.rs:39-111`, `server/sync/src/keyauth.rs:58-69`
**Issue:** All three limiters key on the full `IpAddr`. An IPv6 client normally controls a whole /64 (2^64 addresses) and can send each attempt from a new address if it can influence `X-Forwarded-For`/the peer address. The `failed_get` and `new_key` budgets that are meant to make invite-code guessing slow then never run out. The invite code is the only barrier to creating keys, and `InviteCode::parse` accepts a 1-character code. A short or dictionary code is guessable far faster than the "slow" claim in the module docs.
**Fix:** Key IPv6 addresses on their /64 prefix (mask the low 64 bits before `check_key`). Reject invite codes shorter than a minimum, for example 12 characters, in `InviteCode::parse` or `Config::from_env`, with a clear startup error.

### WR-03: A local edit can move a set's `updatedAt` backwards, so the edit loses on the next sync

**File:** `app/src/data/engines/dexie/DexieEngine.ts:332,381`, `app/src/data/memory/MemoryRepositories.ts:211,245`
**Issue:** `setFound` and `applyChange` write `updatedAt: nowIso` from the device clock, even when the row's current `updatedAt` is already later. After `applyRemoteSet` the row carries the other device's stamp verbatim. When that device's clock runs ahead (the server tolerates up to 300 s, and the upload clamp only handles stamps later than this device's `now`), a tap shorter than the skew after the remote change gets an `updatedAt` below the remote's. The next PUT loses to the server's copy and the reply overwrites the tap. Count loss under ordinary clock skew is in direct conflict with the "never loses a count" core value.
**Fix:** Make the stamp monotonic per set: `updatedAt = max(nowIso, previousUpdatedAt + 1 ms)` in both engines, in the same transaction. A shared helper in `data/changes.ts` keeps the two engines identical.

### WR-04: Edits made on two devices before they sync are not merged; one side's counts are discarded

**File:** `app/src/data/remoteApply.ts:98-123`, `server/sync/src/merge.rs:46-58`
**Issue:** Rule 1 replaces the whole set entry, so when two devices both tapped within the same sync window, `planRemote` sets every part to the winner's count and treats a part missing from the winner as 0. All taps from the older side vanish. The only trace is a "Synced from another device" history line. The phase goal states "no lost taps". This is the accepted per-set last-write-wins model, but it is the main way the stated goal can fail, for example both phones used offline at a family sort-out, and nothing warns the user. It is listed here so the trade-off is a recorded decision rather than an unnoticed one.
**Fix:** Either record the decision in `06-CONTEXT.md` and show a clear notice when a merge replaced local counts that were newer than the last sync (`partsFoundBefore` is already returned in `ApplyRemoteResult`), or merge per part. A per-part merge could use a per-part `updatedAt` or a max-count rule for parts with no decrement. A per-part merge needs a schema change and a server change.

## Info

### IN-01: The "hidden" push silently drops `keepalive` for a document over 60 KB

**File:** `app/src/sync/api.ts:20,87-95`
**Issue:** `keepalive` is only requested when the body is at most 60,000 bytes. The `scheduler.flush('hidden')` push is the one that has to survive the PWA going to the background. A family with three or four large sets passes 60 KB (a fully found 1,500-part set is 17 to 27 KB). The request then runs without `keepalive` and iOS may cancel it on suspend. The data stays safe locally and syncs on the next open, so this only delays sync.
**Fix:** Send a smaller "hidden" payload (only the set(s) changed since the last sync), or note the limit in `docs/operations.md`.

### IN-02: The access log tags requests for unknown keys, which its own comment says it does not

**File:** `server/sync/src/api.rs:151-159,196-205`, `server/sync/src/accesslog.rs:5-6`
**Issue:** The module comment says `key=` appears "only when authentication succeeded". `KeyTag` is attached for any well-formed key, including one that gets 404 or 403. An observer reading logs can see the first 8 hex characters of the hash of every guessed key. This is harmless for a SHA-256 prefix, but the comment and the behaviour disagree.
**Fix:** Either insert the tag only on a 200 response or reword the comment to "a well-formed key".

### IN-03: Clamping on upload makes a merged reply re-apply every sync while a remote clock is ahead

**File:** `app/src/data/engines/dexie/DexieEngine.ts:340-352`, `app/src/data/remoteApply.ts:75-101`
**Issue:** `readForSync` lowers a row's `updatedAt` to `now` when it is later. Then the server's reply still carries the later stamp, so `planRemote` returns `apply` with `changed: []`, rewrites `updatedAt`, and the next `readForSync` clamps it again. Each sync bumps `revision` and reloads the Sets list. It stops once real time passes the remote stamp, at most about 5 minutes. No data is lost.
**Fix:** When the only difference is a future `updatedAt` and nothing else changed, return `unchanged`. Or do not store the clamp locally and clamp only in the document built for upload.

### IN-04: Base images are pinned by tag, not by digest

**File:** `deploy/sync/Dockerfile:12,17`
**Issue:** `rust:1.100-bookworm` and `distroless/cc-debian12:nonroot` float. The commit pins every other third-party reference (actions and the infra workflow) by SHA, so the image bases are the exception. A rebuild can pick up a different base with no change to the repository.
**Fix:** Pin with `@sha256:` digests and update them deliberately, as the workflows already do.

---

_Reviewed: 2026-12-17_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
