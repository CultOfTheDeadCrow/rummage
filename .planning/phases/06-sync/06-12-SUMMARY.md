---
phase: 06-sync
plan: 12
subsystem: infra
tags: [deploy, github-actions, dispatch, nginx, service-worker, restic, docs, sync]

requires:
  - phase: 06-sync
    provides: plan 06-07 sync image, check.sh --sync, smoke.sh
provides:
  - staging-sync job and the sync live checks in verify-staging (DEPL-07 for the third image)
  - Promote sync_tag (validated, env only, staging and rollback guards, sync deployed before web)
  - dispatch allow-list rummage-(web|data|sync)-(staging|production) with tests
  - nginx /api/ JSON 404 no-store, check.sh web api guard, service worker /api/ navigation denylist
  - check-infra.py sync wiring and backup pickup verifier, proven on a scratch copy of the infra repo
  - docs/operations.md sync routes, image, Promote, Sync section, Backup and restore, canary, device check
affects: [06-15 infra repo change and device UAT]

requirements-completed: [SYNC-10, SYNC-11, SYNC-12]

actuals:
  tokens: 21000
  tasks: 3
  commits: 3
plan_head_before: e87b42e8461c2c0de1c373e554928f15e4a90c6d
plan_head_after: 91b65c68f658cce879cc64f21f96f4bf0b62b7cc

key-files:
  created: []
  modified:
    - .github/workflows/deploy.yml
    - .github/workflows/promote.yml
    - deploy/dispatch.sh
    - deploy/dispatch.test.sh
    - deploy/check.sh
    - deploy/web/nginx.conf
    - deploy/check-infra.py
    - app/scripts/build-sw.mjs
    - app/e2e/pwa/sw-build.spec.ts
    - docs/operations.md

key-decisions:
  - "The web api guard in check.sh runs only in container mode (inside the existing LIVE = 0 block, next to the web data guard). On the live hosts Traefik routes /api/ on the same host to the sync service, which answers 200, so the guard would fail verify-staging and Promote there; the live sync checks cover that route instead. The plan's Task 2 text did not restrict it, this follows the orchestrator's instruction and the existing data-guard pattern."
  - "The sync router needs no Cross-Origin-Opener/Embedder-Policy headers; check-infra.py requires only X-Robots-Tag noindex and nosniff for the sync middleware (as the plan says) and keeps the COOP and COEP requirement for web and data."
  - "Promote deploys sync after the data alias move and before web, so a new web build never meets an older sync service. The existing 'rollback also logs in and sets up Buildx' condition already covers sync_tag with rollback."

duration: about 2 h (most of it the sync image build in smoke.sh and the pwa e2e run)
completed: 2026-12-02
status: complete
---

# Phase 6 Plan 12: Sync in the deploy chain, /api/ guards, infra verifier and operations Summary

A push to main now builds and ships the sync image to staging next to the web image and verifies it there, Promote can move a staging-tested sync tag to production, `/api/` can never be answered by the app shell, and the infra repo change for 06-15 is fully specified and machine-checked.

## Tasks

| Task | Name | Commit |
| ---- | ---- | ------ |
| 1 (tracer) | staging-sync job, verify-staging sync checks, dispatch allow-list | 8ea0a4f |
| 2 | Promote sync_tag, nginx and service worker /api/ guards, web api guard | 212e04f |
| 3 | check-infra.py sync wiring, operations.md | 91b65c6 |

## Verification (real output)

- Task 1: `bash deploy/dispatch.test.sh` printed `ok accepts rummage-sync-staging`, `ok accepts rummage-sync-production`, `ok rejects service rummage-sync`, `... rummage-sync-dev`, `... rummage-syncs-staging` and ended `dispatch tests ok`; `sh -n deploy/check.sh` and the deploy.yml content check passed (`VERIFY_OK`). Tracer gate: the verify passed before Task 2 started.
- Task 2: `npm --prefix app test -- src/offline`: 11 suites, 122 tests passed. `RUMMAGE_DATA=fixture npm --prefix app run export:test` exported and wrote `sw.js: 38 precache entries`. `npm --prefix app run e2e -- e2e/pwa/sw-build.spec.ts` (under `flock /tmp/rummage-e2e.lock`, ports 8100 and 8101 checked free first and free afterwards): 2 passed. `sh deploy/smoke.sh` (run twice, the second after renaming the pass line): exit 0, `PASS web api guard: /api/v1/health on the web container is a JSON 404, no-store`, all sync lines passed, ends `smoke ok`. Prettier and ESLint clean on the two app files. Both workflow files parse as YAML.
- Task 3: `python3 -I deploy/check-infra.py --infra <scratch copy with the wiring applied>` printed `infra ok`. The same run against the real repo printed `check-infra: FAIL: service rummage-sync-staging missing from the composed stack` (expected until 06-15). Three mutations of the scratch copy each failed with the intended message: the bare `/backup-source/rummage-sync` path in the restic list, the backup mount without `:ro`, and a published port on `rummage-sync-staging`. The scratch copy was deleted.
- Acceptance greps: `rummage-(web|data|sync)-(staging|production)` in dispatch.sh 3; `staging-sync` in deploy.yml 3; `dockerfile: deploy/sync/Dockerfile` 1; `sync_tag` in promote.yml 5; `rummage-sync-production` in promote.yml 2; `location ^~ /api/` 1; `/^\/api\//` in build-sw.mjs 1; `rummage-sync` in check-infra.py 7; `/backup-source/rummage-sync/backups` in check-infra.py 3; `VACUUM INTO` in operations.md 1; `arrive with the sync service in` 0.
- Not run (needs the real hosts or GitHub): the Deploy and Promote workflows themselves, and `check.sh --live` against staging or production. No push, dispatch or live request was made.

## Reference patch for plan 06-15

`/tmp/rummage-06-12-sync-infra-wiring.patch` (123 lines, `git diff` of the scratch copy). `patch -p1 --dry-run -d ~/Coding/hetzner-deployment < /tmp/rummage-06-12-sync-infra-wiring.patch` reports all five files as applying cleanly to the current infra repo (nothing was written). It changes `compose/rummage.yml` (two sync services, two volumes), `compose/backup.yml` (read-only production mount and volume), `scripts/restic-backup.sh` (the `/backups` path), `.env.example` (four lines) and `.github/workflows/deploy.yml` (two service options). It does not add Uptime Kuma monitors; operations.md notes them. The OS temp directory may be cleared by a reboot; the generator is `apply-sync-wiring-0612.py` in the scratchpad, and the content is fully described by the check in `deploy/check-infra.py`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] web api guard limited to container mode**
- **Found during:** Task 2 (flagged by the orchestrator before starting)
- **Issue:** Under `--live` on staging and production, Traefik routes `/api/` to the sync service, which answers `/api/v1/health` with 200. A guard expecting 404 would make verify-staging and Promote fail on the live hosts.
- **Fix:** the guard sits inside the existing `if [ "$LIVE" = 0 ]` block beside the web data guard. It asserts 404, `application/json`, `Cache-Control: no-store` and no `<html`. A comment in check.sh and a paragraph in operations.md say why.
- **Files modified:** deploy/check.sh, docs/operations.md
- **Commit:** 212e04f, 91b65c6

**2. [Rule 2 - Missing critical] guard assertions beyond the plan's list**
- **Issue:** the plan names status, content-type and no HTML for `web api guard`; the plan's own nginx truth also promises `no-store`.
- **Fix:** the guard also asserts `cache-control: no-store`.
- **Commit:** 212e04f

No file outside the plan's `files_modified` was edited. `package-lock` and `app/dist` changes from `npm ci` and the export are untracked or ignored and were not committed.

## Decisions Made

- check.sh `web api guard` is container-mode only (above).
- check-infra.py also requires the top-level volume `rummage_sync_<env>` in the composed config, a non-read-only `/data` mount of type volume, and that the backup.yml volume is not external (the backup runner must resolve the same compose-managed volume).
- operations.md describes the restore with `scripts/restic-restore.sh` to a scratch directory (the infra repo's existing conservative procedure, which runs `restic restore <snapshot> --target`), then a stopped-container copy into the volume with `chown 65532:65532` and the `-wal` and `-shm` files removed. The drill restores into staging's disposable volume, not production. The result line in the doc says the drill is not yet run (06-15).

## Known Stubs

None. The "Not yet run" line in the operations.md restore drill is an intentional placeholder that plan 06-15 fills in after the first production backup.

## Threat Flags

None. The new surface is the `/api/` JSON 404 in nginx and the `sync_tag` input; the mitigations of T-06-29 to T-06-32 are in place: the allow-list test rejects `rummage-sync`, `rummage-sync-dev` and `rummage-syncs-staging` without echoing them; `sync_tag` is regex-validated and used only through `SYNC_TAG` in the environment (no `${{ inputs.* }}` inside a `run:` block); `/api/` has the no-store JSON 404 and the worker denylist; check-infra.py fails on published ports, a missing priority-100 router or any backup of the live directory.

## Self-Check: PASSED

Modified files exist and carry the changes (greps above). Commits 8ea0a4f, 212e04f and 91b65c6 are ancestors of HEAD. No docker containers or volumes from the smoke runs remain, ports 8100 and 8101 are free, and no background job is running.
