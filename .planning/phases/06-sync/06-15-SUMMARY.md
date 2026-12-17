---
phase: 06-sync
plan: 15
subsystem: sync-operations
tags: [sync, deploy, traefik, restic, r2, uptime-kuma, devices]

requires:
  - phase: 06-sync
    provides: "check-infra.py sync checks and the operations runbook (06-12); check.sh --sync (06-07); key moving (06-13); live merge (06-14)"
provides:
  - "rummage-sync-staging and rummage-sync-production live behind Traefik (infra 06db025, signed by the user)"
  - "production and staging serving fe0c96f (web + sync), both passing deploy/check.sh --live with the sync checks"
  - "first production backup in R2 (restic snapshots f9d03179, 33b3c963)"
  - "device check passed on iPhone and iPad (user report)"
affects: [phase-07-shopping-list]

actuals:
  tasks: 3
  commits: 0
plan_head_before: c702f56
plan_head_after: 9c87376

tech-stack:
  added: []
  patterns: []

key-files:
  created: []
  modified: []

key-decisions:
  - "Invite code env uses ${RUMMAGE_SYNC_<ENV>_INVITE_CODE:-}: a missing code fails closed in the server without breaking other stacks' deploys"
  - "Promoted sha-fe0c96f, the tag staging verified (includes the cross-spawn fix)"
  - "restic retention keep-last 2 (user's choice over 7d/4w/3m), applied across the repository"
  - "The 23 moderate npm findings (glob/minimatch, build-time) are accepted for now"
  - "Uptime Kuma monitors skipped by the user on 2026-12-17; they stay in backlog 999.1 with the Phase 4 monitors"
  - "Restore drill not run in this plan (it is not one of 06-15's tasks); operations.md records it as still to do"

requirements-completed: [SYNC-10, SYNC-11, SYNC-12]

coverage:
  - id: D1
    description: "The sync service is reachable only through Traefik, and a key sent to /api/v1/progress appears 0 times in the Traefik and sync container logs."
    requirement: SYNC-10
    verification:
      - kind: manual
        ref: "canary CANARY-0615-1796558733, 2026-12-06 12:05:33Z, production GET /api/v1/progress -> 401; Traefik logged the request; token count 0 in Traefik and sync logs"
        status: pass
    human_judgment: false
  - id: D2
    description: "The per-IP limiter keys on the real client address, not a forged X-Forwarded-For."
    requirement: SYNC-10
    verification:
      - kind: manual
        ref: "staging, 11 GETs with forged X-Forwarded-For: 1-10 -> 404, 11 -> 429"
        status: pass
    human_judgment: false
  - id: D3
    description: "A dated backup is written in the production container and picked up by restic into R2."
    requirement: SYNC-11
    verification:
      - kind: manual
        ref: "rummage-sync backup -> /data/backups/progress-2026-12-06.sqlite; restic snapshot f9d03179 (12:20:50Z) lists it under /backup-source/rummage-sync/backups; 33b3c963 (13:22:31Z); restic check: no errors"
        status: pass
    human_judgment: false
  - id: D4
    description: "On real iPhone and iPad: key restore on a fresh install, counts moving both ways, QR, offline, and the UI backstops (device steps a-f)."
    requirement: SYNC-12
    verification:
      - kind: manual
        ref: "user report 2026-12-17: \"works well on both devices\""
        status: pass
    human_judgment: true
    rationale: "Real devices, Safari timing and the installed app; reported by the user as a whole, not step by step."
  - id: D5
    description: "Uptime Kuma keyword monitors on /api/v1/health for staging and production."
    requirement: SYNC-11
    verification: []
    human_judgment: true
    rationale: "Skipped by the user; tracked in backlog 999.1."

completed: 2026-12-17
status: complete
---

# Phase 6 Plan 15: Sync live in staging and production Summary

**The sync service runs behind Traefik on staging and production (fe0c96f), keeps keys out of every log, limits by the real client address, has its first backup in R2, and works on the family's iPhone and iPad. The Uptime Kuma monitors were skipped and stay in the backlog.**

## Performance

- **Completed:** 2026-12-17 (Tasks 1 and 2 and Claude's part of Task 3 on 2026-12-06; the user's device check reported 2026-12-17)
- **Tasks:** 3
- **Files modified in this repository by the plan:** 0 (results only, as planned)

## Accomplishments

- **Task 1:** the infra wiring patch (with the invite code env) passed `check-infra.py` (`infra ok`) on a scratch copy and applied cleanly to the real infra repo. The full local gate was green.
- **Task 2:** the user signed and pushed infra `06db025`, added the invite codes to the VPS `.env` (generated on the server, different per environment) and granted the `hetzner-deployment` repo Read on the GHCR `rummage-sync` package. Deploy was green, the staging live check passed, Promote ran with `sha-fe0c96f` and the production live check passed (`rummage checks ok` on both, sync health included).
- **Task 3, canary:** `CANARY-0615-1796558733` at 2026-12-06 12:05:33Z, production `GET /api/v1/progress` -> 401. Traefik logged the request, and the token appears 0 times in the Traefik log and 0 times in the sync container log. `compose/edge.yml` was not changed.
- **Task 3, forwarded headers:** 11 staging GETs, each with a fresh key and a forged `X-Forwarded-For`: requests 1-10 -> 404, request 11 -> 429.
- **Task 3, first backup:** `rummage-sync backup` wrote `/data/backups/progress-2026-12-06.sqlite`. restic snapshot `f9d03179` (12:20:50Z) lists it under `/backup-source/rummage-sync/backups`, and the later `33b3c963` (13:22:31Z, host hetzner) does too. `restic check` found no errors.
- **Task 3, devices:** the user reported on 2026-12-17 that sync "works well on both devices" (production, iPhone and iPad). This was reported as a whole, not for each of steps (a) to (f).
- **Task 3, monitors:** skipped by the user (see Deviations).

## Task Commits

The plan changes no files in this repository. Work done alongside it in the same session:

- `1c352db` fix: pin cross-spawn to 7.1.2 (critical npm audit finding)
- `8443173` docs: fix the VPS commands in operations.md (rootful podman socket, prefixed names, sudo for restic)
- infra `b8e15b4`: restic retention fix (first prune removed 39 snapshots, 4.18 GiB left)

## Deviations from Plan

**1. [User decision] Uptime Kuma monitors skipped**
- **Plan:** Task 3 step 2, two HTTPS keyword monitors on `/api/v1/health`.
- **Decision:** the user skipped them on 2026-12-17. They join the Phase 4 monitors in backlog 999.1 (DEPL-04 monitor part).
- **Impact:** an outage of the sync service is not alerted on. The app keeps working offline and retries later, so no counts are lost.

**2. [Scope note] Restore drill not run**
- `docs/operations.md` and 06-12-SUMMARY expected 06-15 to run the restore drill, but it is not one of this plan's tasks or must-haves. It was not run. The line in operations.md now says it is still to do.

## Issues Encountered

- The VPS containers are rootful: plain `podman` as the login user lists nothing, and an unprivileged restic run would back up an empty volume. operations.md was fixed (`8443173`).
- VPS `.env` is mode 664; tightening it is left for the user.

## Verification

- Staging and production: `deploy/check.sh --live` with the sync checks ended in `rummage checks ok`.
- Canary counts 0 in Traefik and the sync container, with the request logged.
- Backup listed in the R2 snapshot, `restic check` clean.
- Forwarded-header check reached 429.
- Device check: passed (user report).
