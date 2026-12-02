---
phase: 06-sync
plan: 07
subsystem: infra
tags: [rust, docker, distroless, sqlite, backup, smoke, sync]

requires:
  - phase: 06-sync
    provides: plans 06-01 and 06-04 router, Config, Store, access log, rate limits
provides:
  - deploy/sync/Dockerfile (rust bookworm build, distroless cc nonroot runtime, /data owned by uid 65532)
  - GET /api/v1/health with a build field from SYNC_BUILD_ID
  - check.sh --sync, --sync-container, --sync-build-id and the canary sync log check
  - smoke.sh building and running the sync image on a fresh named volume
  - jobs.rs with run_cleanup (548 days), run_backup (VACUUM INTO, keep 14), next_backup_at, spawn_jobs
  - rummage-sync backup and rummage-sync cleanup operator subcommands
affects: [06-12 deploy chain, 06-15 infra repo restic run and live canary]

requirements-completed: [SYNC-10, SYNC-11]

actuals:
  tokens: 12500
  tasks: 2
  commits: 3
plan_head_before: 6de02c683960809c9e235577d409d1a278f3c475
plan_head_after: 5aea4b8316cc79625309e0ae72f8b4ec4033b2ad

key-files:
  created:
    - deploy/sync/Dockerfile
    - server/sync/src/jobs.rs
    - server/sync/tests/jobs.rs
  modified:
    - server/sync/src/api.rs
    - server/sync/src/config.rs
    - server/sync/src/lib.rs
    - server/sync/src/main.rs
    - server/sync/tests/api.rs
    - deploy/check.sh
    - deploy/smoke.sh

key-decisions:
  - "Build image pinned to rust:1.100-bookworm: the local stable toolchain is 1.100.1 and the 1.100 minor tag exists on the registry"
  - "The backup subcommand refuses to run when the database file is missing, so it cannot create an empty one and back that up; cleanup opens through Store::open like the service"
  - "Backup and cleanup each use their own connection (backup: plain Connection with a 5 s busy timeout; WAL readers never block on the API writer)"
  - "smoke.sh also runs `rummage-sync cleanup` in the container (not required by the plan) so the second subcommand is proven in the real image"

duration: about 45 min
completed: 2026-12-02
status: complete
---

# Phase 6 Plan 07: Sync image, smoke checks and housekeeping jobs Summary

The sync service ships as a distroless nonroot image that works on a fresh named volume, `deploy/smoke.sh` proves its API and its clean log (canary), and two jobs keep the database small: an 18-month cleanup and a nightly `VACUUM INTO` backup that keeps 14 days.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 (tracer) | Image, health build id, smoke, check.sh --sync and canary | 1f40b97 |
| 2 RED | Failing jobs tests (7, panic on unimplemented) | 24db91f |
| 2 GREEN | Jobs, subcommands, smoke backup and cleanup | 5aea4b8 |

## Verification (real output)

- `cargo test -p rummage-sync --locked`: unit 5, api 29, canary 4, jobs 7, limits 9, merge_fixtures 3, all passed.
- `cargo clippy --workspace --all-targets --locked -- -D warnings`: clean. `cargo fmt --all -- --check`: clean.
- `sh deploy/smoke.sh` (twice, after each task): exit 0, ends `smoke ok`. Sync lines: `PASS sync health ... build starts with smoke`, `PASS sync PUT without Authorization: 401 bad_key`, `PASS sync PUT with an unknown field: 422`, `PASS sync GET with a fresh key: 404 unknown_key`, `PASS sync create`, `PASS sync read back`, `PASS canary sync`, `PASS sync backup: /data/backups/progress-2026-12-02.sqlite`, `PASS sync cleanup: deleted 0`.
- Tracer gate: the end-to-end smoke passed before Task 2 started. The fresh-volume create succeeding as the nonroot user proves the /data ownership (RESEARCH A5, Docker side; rootful Podman is proven at the first staging deploy).
- Acceptance greps: smoke.sh `rummage-sync` 9 (>=2); check.sh `--sync-container` 3 (>=1); `distroless/cc-debian12:nonroot` 1; `rust:latest|rust:bookworm` 0; `CLEANUP_AFTER_DAYS ... 548` 1; `VACUUM INTO` 4; smoke `rummage-sync backup` 2.

## Boundaries tested

549 days deleted, 548 and 547 kept; backup opens as SQLite with the same rows; 16 dated files plus the new one leave the newest 14 while `notes.txt` and `progress-latest.sqlite` are untouched; a same-day file and a leftover `.tmp` are replaced; a backup taken while another connection holds `BEGIN IMMEDIATE` succeeds and holds only committed rows; only the dated snapshot is in the backup directory (prohibition: no live DB or WAL there); `next_backup_at` strictly after now, across day and year ends.

## Deviations from Plan

None - plan executed as written, with these small additions inside the plan's own files:

- `smoke.sh` also runs `rummage-sync cleanup` (Task 2 only required `backup`).
- `check.sh` got its own `wait_sync` helper: `wait_for` matches the first body line by prefix, which does not fit the JSON health body, so `--wait` with `--sync-build-id` polls health and extracts the `build` field.
- No file outside the plan's `files_modified` was touched (`server/sync/Cargo.toml` and `Cargo.lock` unchanged; `thiserror` and `time` were already dependencies).

## Known Stubs

None.

## Threat Flags

None. The new surface is the health `build` field (a build id, no secret) and the two local subcommands (reachable only with a shell in the container, which the distroless image has none of except via `exec`).

## Notes for later plans

- Docker, not Podman, ran the smoke here; the infra repo's restic run (06-15) should read `/data/backups` only.
- `SYNC_BUILD_ID` is baked from `--build-arg BUILD_ID`; 06-12's deploy wait should pass `--sync-build-id` with the same prefix.

## Self-Check: PASSED

Files found: deploy/sync/Dockerfile, server/sync/src/jobs.rs, server/sync/tests/jobs.rs. Commits 1f40b97, 24db91f, 5aea4b8 are ancestors of HEAD. No docker containers or volumes from the smoke run remain.
