---
phase: 04-staging-deployment
plan: 06
subsystem: infra
tags: [production, promote, spike-teardown, runbook, retention, device-check]
requires:
  - phase: 04-staging-deployment (plan 04-05)
    provides: staging tags that passed the SORT-09 device check, docs/operations.md
provides:
  - Production live at https://rummage.infinite-sidequests.dev from a Promote of the exact staging tags (no rebuild)
  - Phase 2 storage spike removed from this repo and from hetzner-deployment
  - Observed VPS facts and the chosen retention mode recorded in docs/operations.md
  - SORT-09 closed in the Phase 3 UAT record and in REQUIREMENTS.md
affects: [Phase 5, Phase 6]
tech-stack:
  added: []
  patterns:
    - "Production is created only by Promote of the tags staging already served"
    - "RUMMAGE_DATA accepts fixture and real only"
key-files:
  created: []
  modified:
    - docs/operations.md
    - .planning/phases/03-sorting-screen/03-UAT.md
    - .planning/REQUIREMENTS.md
    - app/scripts/data-dir.js
    - app/scripts/__tests__/data-middleware.test.js
    - app/src/spike/syntheticSet.ts
  removed:
    - deploy/spike/ (Dockerfile, README, nginx and header config, check-headers.sh, spike data)
    - .github/workflows/spike-deploy.yml
    - app/scripts/build-spike-data.mjs
key-decisions:
  - "Production sends X-Robots-Tag: noindex (user decision Q4)"
  - "DATA_RETENTION_MODE stays unset, so the nightly retention is a dry run; switching to apply is left to the user"
  - "Uptime Kuma monitors deferred by the user; DEPL-04 stays partial"
  - "INFRA_DISPATCH_TOKEN and the hetzner-deployment Actions grant are kept as production dependencies (D-14)"
requirements-completed: [DEPL-01, SORT-09]
requirements-partial:
  - "DEPL-04: HTTPS staging subdomain and separate staging/production routers are live; only the Uptime Kuma monitor is missing (user-deferred)"
  - "DEPL-07, DEPL-08: stay partial until Phase 6 adds the sync image"
duration: live session (one day, mostly waiting on CI and the user)
completed: 2026-11-30
status: complete
commits: 2
plan_head_before: 89a8f20e9b216bdab4f880aa07875e5c145b0dc6
plan_head_after: 3571b68
actuals:
  tokens: 25000
  tasks: 3
  commits: 2
---

# Phase 4 Plan 06: Production go-live and spike teardown Summary

Production now serves the same web and data images staging passed the iPhone check with, the Phase 2 spike is gone from both repos and the VPS, and the runbook records what the VPS actually does.

## What was done

**Task 1: spike teardown in this repo (64dcbcb).** Removed `deploy/spike/`, `.github/workflows/spike-deploy.yml` and `app/scripts/build-spike-data.mjs`; `RUMMAGE_DATA` accepts `fixture` and `real` only; the app's spike page still uses routed synthetic data, so its e2e test is unaffected. docs/operations.md records the kept shared credentials (D-14).

**Task 2: user session (live).**
- Infra teardown: the user signed and pushed `d0b1c1a chore(rummage-spike): remove the Phase 2 storage-spike stack` in hetzner-deployment (signature `G`). `python3 -I deploy/check-infra.py --spike-removed` prints `infra ok`. This commit is in the infra repo, not counted in `commits:` above.
- Promote run 46450267618 succeeded. Production serves web `cb8dc7d841fa8d024c10bc41eb2c5f39da45c1f7` and data `2026-11-30-13e82830bbb6`, the tags staging served; nothing was rebuilt.
- `sh deploy/check.sh --live --web https://rummage.infinite-sidequests.dev --data https://rummage.infinite-sidequests.dev --build-id cb8dc7d841fa8d024c10bc41eb2c5f39da45c1f7 --data-tag 2026-11-30-13e82830bbb6 --wait 120` gave 21 PASS, `rummage checks ok`.
- The VPS runs four Rummage containers (data and web, staging and production). The spike container is removed and its host answers 404.

**Task 3: observed facts and SORT-09 (3571b68).**
- docs/operations.md: `### Observed on the VPS (2026-11-30)` holds the journald log driver with systemd default caps, a 2.7 GB journal, `/` at 61% (15 GB free) and the Traefik canary result (0 matches while staging requests were logged). `### Retention mode chosen` records dry-run (unset) and the one-line command to switch to `apply`.
- 03-UAT.md test 1 is now `pass` (staging device check, plan 04-05), summary 3 passed and 0 skipped, no deferred follow-ups.
- REQUIREMENTS.md: SORT-09 checked and its traceability row set to Complete.

## Deviations from Plan

None. The plan executed as written. The user deferred two items inside the user session, which the plan allowed as follow-ups (Uptime Kuma, retention `apply`).

## Requirements

- DEPL-01 complete (already marked).
- SORT-09 complete.
- DEPL-04 partial: the Uptime Kuma monitor is the only open item and the user deferred it ("kuma deferred for now"). The four monitor definitions are in hetzner-deployment `docs/MONITORING.md`. This is a user-deferred follow-up, not a failure.
- DEPL-07, DEPL-08 partial until Phase 6 (sync image).

## Follow-ups (none block the phase)

1. Uptime Kuma: create the four Rummage monitors from `docs/MONITORING.md` at https://status.infinite-sidequests.dev with the Discord notification ticked (closes DEPL-04).
2. Set `DATA_RETENTION_MODE=apply` once a dry run has been read (`gh variable set DATA_RETENTION_MODE --body apply`). Last dry run: keep 2, would delete 0, listing allowed.
3. Spike leftovers not confirmed by the user: delete the `rummage-spike` DNS A record (still resolves to 195.201.3.128), delete the spike GHCR package, clear Safari website data for the spike origin on iPhone and iPad, remove the old home-screen icon (threat T-04-24).
4. From 04-05: the add-set field sits under the iOS status-bar blur.
5. From 04-05: idea to gate the data dump with a double fetch.

## Threat model

- T-04-21: token and grant kept, recorded in operations.md.
- T-04-22: live canary count 0 on the real host while the request was logged.
- T-04-23: infra change staged and signed by the user; `check-infra.py --spike-removed` passes.
- T-04-24: partly open until follow-up 3 is done (low severity).

## Known Stubs

None.

## Self-Check: PASSED

Commits 64dcbcb and 3571b68 are on main; docs/operations.md, 03-UAT.md and REQUIREMENTS.md hold the Task 3 edits; the Task 3 automated verify passed and `grep -ci lego docs/operations.md` is 0.
