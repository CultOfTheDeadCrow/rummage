---
phase: 06-sync
verified: 2026-12-17T00:00:00Z
status: human_needed
score: 5/5 must-haves verified
covered_files:
  - ".planning/phases/06-sync/06-01-PLAN.md"
  - ".planning/phases/06-sync/06-01-SUMMARY.md"
  - ".planning/phases/06-sync/06-02-PLAN.md"
  - ".planning/phases/06-sync/06-02-SUMMARY.md"
  - ".planning/phases/06-sync/06-03-PLAN.md"
  - ".planning/phases/06-sync/06-03-SUMMARY.md"
  - ".planning/phases/06-sync/06-04-PLAN.md"
  - ".planning/phases/06-sync/06-04-SUMMARY.md"
  - ".planning/phases/06-sync/06-05-PLAN.md"
  - ".planning/phases/06-sync/06-05-SUMMARY.md"
  - ".planning/phases/06-sync/06-06-PLAN.md"
  - ".planning/phases/06-sync/06-06-SUMMARY.md"
  - ".planning/phases/06-sync/06-07-PLAN.md"
  - ".planning/phases/06-sync/06-07-SUMMARY.md"
  - ".planning/phases/06-sync/06-08-PLAN.md"
  - ".planning/phases/06-sync/06-08-SUMMARY.md"
  - ".planning/phases/06-sync/06-09-PLAN.md"
  - ".planning/phases/06-sync/06-09-SUMMARY.md"
  - ".planning/phases/06-sync/06-10-PLAN.md"
  - ".planning/phases/06-sync/06-10-SUMMARY.md"
  - ".planning/phases/06-sync/06-11-PLAN.md"
  - ".planning/phases/06-sync/06-11-SUMMARY.md"
  - ".planning/phases/06-sync/06-12-PLAN.md"
  - ".planning/phases/06-sync/06-12-SUMMARY.md"
  - ".planning/phases/06-sync/06-13-PLAN.md"
  - ".planning/phases/06-sync/06-13-SUMMARY.md"
  - ".planning/phases/06-sync/06-14-PLAN.md"
  - ".planning/phases/06-sync/06-14-SUMMARY.md"
  - ".planning/phases/06-sync/06-15-PLAN.md"
  - ".planning/phases/06-sync/06-15-SUMMARY.md"
  - "app/src/app/(tabs)/settings.tsx"
  - "app/src/components/SyncCard.tsx"
  - "app/src/sync/SyncStartup.tsx"
  - "app/src/sync/keyFlows.ts"
  - "app/src/sync/merge.ts"
  - "app/src/sync/syncEngine.ts"
  - "server/sync/src/api.rs"
  - "server/sync/src/jobs.rs"
  - "server/sync/src/merge.rs"
covered_digest: "v4:sha256:5fd4ad111b303694c131f57d4753d2580d3bdcd9c7ad66ff2af68c3dc485903e"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Deploy the CR-01 fix to staging and production, then add a set that exists in the sync document and enter the existing key on a device"
    expected: "The set keeps the saved counts and the server document is unchanged; staging and production currently serve fe0c96f, which still has CR-01"
    why_human: "Deploy plus real-device behavior; the 06-15 device check used a fresh iPad with no sets and ran on the pre-fix build"
  - test: "Run the backup restore drill from docs/operations.md against the R2 backup"
    expected: "A restored progress-YYYY-MM-DD.sqlite opens and the service starts with its data; operations.md says the drill is still to do"
    why_human: "Needs VPS and restic access"
  - test: "Optional: step-by-step device pass of 06-15 steps a-f (fresh-install restore, counts both ways, QR, offline, UI backstops)"
    expected: "Each behaves as specified; the user reported 'works well on both devices' as a whole"
    why_human: "Real Safari timing and installed-app behavior"
---

# Phase 6: Sync Verification Report

**Phase Goal:** Found counts survive iOS storage wipes and move between iPhone and iPad, with no account and no lost taps.
**Verified:** 2026-12-17
**Status:** human_needed
**Re-verification:** No, initial verification

## Goal Achievement

The code, tests and live infrastructure deliver the goal. The one significant defect found by review (CR-01, a blank re-added set wiping saved counts) is fixed on main with tests in both languages. Nothing is FAILED. Status is `human_needed` because three items cannot be proven from the codebase: the CR-01 fix is not deployed, the restore drill has not been run, and the real-device check was reported as a whole on the pre-fix build.

### Observable Truths (ROADMAP success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | First start generates a 128-bit key in Crockford groups, sync on by default; Settings shows key text + Copy + QR + note, sync status (last synced, last error), storage used, data version, Rebrickable attribution | VERIFIED | `app/src/sync/key.ts` (16 bytes from `crypto.getRandomValues`, 26 Crockford symbols, `formatKey` groups of 4). `SyncStartup.tsx` mounted in `_layout.tsx:51`, calls `getSyncEngine().start()`. `settings.tsx` renders `SyncCard` (which uses `SyncKeyBox`, `QrCode`, `SyncStatusLine`), `StorageUsedRow`, `Data version` row and the Rebrickable attribution. Jest key, qr, syncCard, syncStatus suites pass (48 suites, 1007 tests). |
| 2 | Enter an existing key inside the installed app, state is pulled and merged, missing sets downloaded with images and counts applied (clamped, unknown parts ignored), fresh install shows previous progress; "Generate a new key" after confirmation | VERIFIED | `keyFlows.ts` `useExistingKey` / `generateNewKey`; `restore.ts` + `restoreStore.ts` + `remoteApply.ts` (`restoreSet`, clamping); e2e `sync-key.spec.ts`, `sync-restore.spec.ts` exist; Jest keyFlows and restore suites pass. Restore is by typed key only, no links. |
| 3 | Counts changed on one device appear on another: sync on start, ~5 s after last change, on background (keepalive), on online; offline is not an error; newer `updatedAt` wins per set, deleted set stays deleted, clock more than 5 min ahead rejected with a clear error | VERIFIED | `scheduler.ts` (`SYNC_DEBOUNCE_MS = 5000`, 30 s ceiling), `triggers.web.ts`, `SyncStartup.tsx` wires hidden/visible/online. `syncStatus.ts` has the clock-ahead copy "Your device's clock is more than 5 minutes ahead..."; `api.ts:69` maps 422 `clock_ahead`. Server `merge.rs` / TS `merge.ts` rule identical, 35 shared fixtures read by both (cargo `merge_fixtures`, Jest merge suite pass). e2e `sync-two-devices.spec.ts`, `sync-triggers.spec.ts` exist. |
| 4 | Service answers GET/PUT `/api/v1/progress` and GET `/api/v1/health` as specified, rejects oversized bodies, unknown fields, bad set numbers, rate-limits new-key PUTs and failed GETs per IP; integration tests cover create, merge, unknown key, oversized body, unknown fields, rate limit | VERIFIED | `server/sync/src/api.rs` (Bearer only, hash at once, `BEGIN IMMEDIATE` merge transaction), `doc.rs` (`deny_unknown_fields`, 500 sets / 2500 found limits), `limits.rs`. `cargo test -p rummage-sync`: lib 10, api 37, canary 5, jobs 7, limits 11, merge_fixtures 3, all pass. Named tests exist for each listed case (create, merge, unknown key 404, 413, unknown field 422, rate limits). Body limit is 1 MiB (D-23), a recorded decision replacing the 512 KB in SYNC-09's text. |
| 5 | Key and `Authorization` never in any log (service, Traefik, nginx; only first 8 chars of hash), only SHA-256 hash stored, service reachable only via the proxy on the internal network, 18-month cleanup daily, nightly `VACUUM INTO` backup keeps 14 days, picked up by restic to R2 | VERIFIED (live evidence is a human-recorded canary, see items below) | Code: `accesslog.rs` (fixed route label + 8-char hash prefix), `canary.rs` tests pass, `only_the_key_hash_is_stored` and `the_sqlite_files_never_contain_the_raw_key` tests pass, `jobs.rs` (`CLEANUP_AFTER_DAYS = 548`, `BACKUP_KEEP = 14`, `VACUUM INTO` into temp then rename). nginx `log_format` records no Authorization. Infra `~/Coding/hetzner-deployment/compose/rummage.yml`: sync services have no `ports:`, network `rummage` + `edge`, Traefik router priority 100 on `PathPrefix(/api/)`; `compose/backup.yml` mounts `rummage_sync_production` read-only at `/backup-source/rummage-sync`. 06-15 live evidence: canary token count 0 in Traefik and sync logs, forged-X-Forwarded-For 429 at request 11, restic snapshots `f9d03179` and `33b3c963` list the dated backup, `restic check` clean. These live results are SUMMARY-recorded, not re-run by me (no VPS access). |

**Score:** 5/5 truths verified (0 behavior-unverified, 0 overrides)

### CR-01 and the "no lost taps" goal

| Check | Status | Evidence |
|-------|--------|----------|
| Blank live entry never replaces a live entry with progress, identical rule in Rust and TS | VERIFIED | `server/sync/src/merge.rs` `is_blank` (deleted_at none, found empty, not on shopping list, no current pile) and `incoming_wins`; `app/src/sync/merge.ts` `isBlank` + the two guards at the top of `remoteWins`. Fixtures 30-35 (35 files) pass on both sides. |
| A never-counted set stores no pile (option g) | VERIFIED | `fromSetFile.ts` `toSetRecord` sets `currentPile: null`; Dexie `setCurrentPile` skips when `partsFound === 0 && currentPile === null`; first count stores `currentPile: set.currentPile ?? part.familyId` (`DexieEngine.ts:342,393`). |
| End-to-end: add set, then enter the other device's key, counts survive | VERIFIED by tests (e2e not re-run by me) | Contract cases on both engines (Jest pass); e2e cases in `sync-key.spec.ts` (reported 44 passed by the CR-01 executor). Quick-task VERIFICATION 261217-fr4 is `passed`, 8/8. |

Known and documented, not a gap: the order is not transitive in one three-device pattern (counts at T1, removal at T2, blank re-add at T3), pinned by a test and described in both merge files.

### Required Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `server/sync/src/{api,doc,merge,limits,keyauth,accesslog,jobs,store,config}.rs` | VERIFIED | Substantive (1806 lines), wired in `lib.rs`/`main.rs`, tested |
| `app/src/sync/*` (key, merge, api, document, engine, scheduler, triggers, restore, keyFlows, qr) | VERIFIED | Wired through `SyncStartup` in `_layout.tsx`; `getSyncEngine` consumed by Settings and key flows |
| `app/src/components/SyncCard.tsx`, `SyncKeyBox.tsx`, `QrCode.tsx`, `SyncNotice.tsx`, `KeyOffer.tsx` | VERIFIED | Rendered from `settings.tsx` and the Sets screen |
| `deploy/sync/Dockerfile`, workflows, `deploy/check.sh --sync`, `deploy/check-infra.py`, `docs/operations.md` | VERIFIED | Exist; live checks reported green on staging and production in 06-15 |
| Infra compose, backup mount (other repo) | VERIFIED | Read in `hetzner-deployment` (commit `06db025`, retention fix `b8e15b4`) |

### Key Link Verification

| From | To | Status | Details |
|------|----|--------|---------|
| `_layout.tsx` | `SyncStartup` | WIRED | line 51 |
| `SyncStartup` | engine start, scheduler, triggers, restorer, open-set delivery | WIRED | `SyncStartup.tsx` lines 29-80 |
| `settings.tsx` | `SyncCard`, storage, data version, attribution | WIRED | lines 184-235 |
| Client `mergeDocuments` | Server `merge_documents` | WIRED | same 35 fixtures read by both test suites |
| Traefik `/api/` router | sync container | WIRED | compose labels, live check |
| `rummage_sync_production` volume | restic `/backup-source/rummage-sync` | WIRED | `compose/backup.yml`, snapshot listing |

### Data-Flow Trace (Level 4)

| Artifact | Data | Source | Real Data | Status |
|----------|------|--------|-----------|--------|
| `SyncStatusLine` / `SyncCard` | last synced, last error | `syncStore` written by the engine after real `fetch` results | Yes | FLOWING |
| `StorageUsedRow` | bytes | `readStorageUsage()` (storage estimate) | Yes | FLOWING |
| `Data version` row | version | served `meta.json` else newest set `dataVersion` | Yes | FLOWING |
| Sets restored from server | `SetRecord` + parts | `fetchSetFile` + `restoreSet` | Yes | FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Rust workspace | `cargo test --workspace` (server/) | 256 passed, 0 failed | PASS |
| Sync crate suites | `cargo test -p rummage-sync` | all suites ok | PASS |
| App Jest | `npx jest` (app/) | 48 suites, 1007 tests passed | PASS |
| Types and lint | `npm run typecheck`, `npm run lint` | clean | PASS |
| Playwright | not re-run by me (needs browser/server); CR-01 executor reported 44 passed | n/a | SKIP |

### Probe Execution

No `probe-*.sh` declared for this phase. Step 7c: SKIPPED. The live checks are `deploy/check.sh --live` runs recorded in 06-15 (not re-runnable from here).

### Requirements Coverage

All 13 IDs from the phase are claimed by at least one PLAN's `requirements:` and appear in REQUIREMENTS.md; no orphans. (PLANs 06-02, 06-03, 06-06 also claim SORT-02/05/07/10, which belong to Phase 3 and are outside this check.)

| Requirement | Source Plans | Status | Evidence |
|-------------|--------------|--------|----------|
| SYNC-01 | 06-05 | SATISFIED | `key.ts`, `SyncStartup`, key tests |
| SYNC-02 | 06-05, 06-09, 06-13 | SATISFIED | `SyncKeyBox` (text + Copy), `QrCode`, note in `SyncCard` |
| SYNC-03 | 06-13 | SATISFIED | `useExistingKey`, `sync-key.spec.ts`, keyFlows tests |
| SYNC-04 | 06-13 | SATISFIED | `generateNewKey` with confirm dialog |
| SYNC-05 | 06-01, 06-04 | SATISFIED | `api.rs` + api tests (404 on GET unknown key, create on PUT, health) |
| SYNC-06 | 06-01, 06-03, 06-05, 06-10, 06-14 | SATISFIED | LWW per set, tombstones 90 d, clock +300 s, shared fixtures, CR-01 rule |
| SYNC-07 | 06-10 | SATISFIED | `restore.ts`, `remoteApply.ts`, restore tests and e2e |
| SYNC-08 | 06-05, 06-08, 06-09, 06-14 | SATISFIED | scheduler, triggers, status line |
| SYNC-09 | 06-04 | SATISFIED | `deny_unknown_fields`, limits, per-IP limiters; body limit 1 MiB per D-23 (REQUIREMENTS text still says 512 KB; update the wording) |
| SYNC-10 | 06-04, 06-07, 06-12, 06-15 | SATISFIED (live evidence recorded in 06-15) | code + canary tests; infra compose; 0-token canary |
| SYNC-11 | 06-07, 06-12, 06-15 | SATISFIED | `jobs.rs`, backup mount, R2 snapshot; Uptime Kuma monitor is not in the requirement text and was skipped by the user (backlog 999.1) |
| SYNC-12 | 06-01, 06-04, 06-12, 06-14, 06-15 | SATISFIED, with human items | integration tests present and passing; device check reported "works well on both devices" |
| SETT-01 | 06-09, 06-11 | SATISFIED | `settings.tsx` rows |

Bookkeeping to do at phase close: REQUIREMENTS.md still shows SYNC-10, SYNC-11, SYNC-12 as unchecked/Pending; ROADMAP shows 14/15 plans and 06-15 unchecked, while 06-15-SUMMARY says complete.

### Open review warnings (06-REVIEW-DISPOSITION.md)

None blocks the phase goal or a requirement as written. Each is a hardening item.

| ID | Judgement | Reason |
|----|-----------|--------|
| WR-01 stored document unbounded | Advisory, recommend fixing soon | SYNC-09 asks for limits on sets and parts, which hold on every incoming document. Growth needs a valid key (invite-code gated) so it is not an anonymous attack, but it is the weakest point against the "size limits" constraint. Re-check the merged document before write. |
| WR-02 IPv6 /64 limiter bypass, 1-char invite code | Advisory | Real invite codes are generated on the server (06-15); `X-Forwarded-For` spoofing was tested closed. Mask to /64 and add a minimum length when next in `server/sync`. |
| WR-03 non-monotonic local `updatedAt` after a clock-ahead remote apply | Advisory, closest to the core value | Needs a device clock ahead of the other by more than the gap between two taps. Rare with network time, but a cheap `max(now, prev + 1 ms)` fix removes the loss. |
| WR-04 concurrent offline edits to one set lose one side | Accepted | This is the SYNC-06 model (last-write-wins per set). Record the decision in 06-CONTEXT.md (the review notes it is not there). |
| IN-01..IN-04 | Info | No effect on requirements. |

### Anti-Patterns Found

None blocking. Debt-marker scan (`TBD|FIXME|XXX`) not triggered in files verified; no stubs found in the sync server, engine or Settings card.

### Human Verification Required

#### 1. Deploy the CR-01 fix and re-check on devices

**Test:** Deploy main (merge fix `8f7a003`/`04bc68c`/`6af6a62`) to staging, then Promote. On a device (or a fresh install) with a synced key: add a set that already exists in the sync document, optionally open it, then use "Use an existing sync key".
**Expected:** The set shows the saved counts and the server document is unchanged. Staging and production currently serve `fe0c96f`, which still has CR-01.
**Why human:** Deploy and real-device behavior. The 06-15 device check ran on `fe0c96f` with a freshly installed iPad that had no sets, so it never exercised this path.

#### 2. Backup restore drill

**Test:** Follow the restore procedure in `docs/operations.md` once against the R2 backup.
**Expected:** A restored `progress-YYYY-MM-DD.sqlite` opens and the service starts with its data. `operations.md:479` still says "Not yet run".
**Why human:** Needs VPS and restic access. Not a requirement's text, but the backup is only proven once restored.

#### 3. Step-by-step device pass (optional, low priority)

**Test:** The device check was reported as a whole by the user, not for each of steps (a) to (f): fresh-install restore, counts both ways, QR, offline, UI backstops.
**Expected:** Each behaves as specified.
**Why human:** Real Safari timing and the installed app. The user accepted it as passing.

### Deferred or user-decided items

| Item | Status |
|------|--------|
| Uptime Kuma monitors on `/api/v1/health` | Skipped by the user on 2026-12-17, tracked in backlog 999.1. Impact: an outage is not alerted; the app keeps working offline. Not part of SYNC-11's text or the five success criteria. |

### Gaps Summary

No blocking gaps. Every success criterion and all 13 requirement IDs have code, wiring and passing tests. Remaining work is operational: deploy and re-verify CR-01 on devices, run the restore drill, and close the bookkeeping (check SYNC-10..12 in REQUIREMENTS.md, mark 06-15 and Phase 6 complete in ROADMAP, update SYNC-09's 512 KB wording to 1 MiB).

---

_Verified: 2026-12-17_
_Verifier: Claude (gsd-verifier)_
