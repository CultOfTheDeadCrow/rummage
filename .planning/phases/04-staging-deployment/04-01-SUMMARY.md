---
phase: 04-staging-deployment
plan: 01
subsystem: infra
tags: [nginx, docker, ci, github-actions, proxy-cache, repository-dispatch]

requires:
  - phase: 03-pipeline
    provides: golden fixture server/pipeline/tests/fixtures/expected and the /img/ rewrite in imgurl.rs
provides:
  - deploy/web image (static export, cache rules, /data/ guard, /img/ caching proxy to the Rebrickable CDN)
  - deploy/data image (/data/v1/ cache rules, gzip, JSON 404s, build tag)
  - deploy/check.sh (container and live checks, --wait polling, Authorization canary)
  - deploy/smoke.sh (build, run and check both images from the golden fixture)
  - deploy/dispatch.sh and its test (allow-listed repository_dispatch to hetzner-deployment)
  - CI Format and Production export steps and an images job
affects: [04-02, 04-03, 04-04, 04-05, 04-06]

actuals:
  tokens: 8350
  tasks: 3
  commits: 3
plan_head_before: dcaba24cdd0cfc82ac25a2238ea891fefe592ddd
plan_head_after: c7d3ddfaf6cdae924204fbb795a9b6240c7b7d28

tech-stack:
  added: []
  patterns:
    - "One check script for container mode (CI, smoke) and live mode (--live, later plans)"
    - "Authorization canary: send a bearer token, then grep the container log for it"
    - "Cache-Control with no `always` on long-lived rules so a 404 is never cached long"

key-files:
  created:
    - deploy/web/Dockerfile
    - deploy/web/nginx.conf
    - deploy/data/Dockerfile
    - deploy/data/nginx.conf
    - deploy/check.sh
    - deploy/smoke.sh
    - deploy/dispatch.sh
    - deploy/dispatch.test.sh
  modified:
    - app/package.json
    - .github/workflows/ci.yml

key-decisions:
  - "check.sh honours WAIT_INTERVAL (default 10 s) so smoke.sh can poll every 2 s against a local container"
  - "check.sh skips the web /data/ guard and the data / 404 checks with --live: through Traefik those paths route to the other container"
  - "ci.yml trigger left unchanged (push main + pull_request); plan 04-03 switches it"

requirements-completed: [DEPL-02, DEPL-03, DEPL-05]

status: complete
---

# Phase 4 Plan 1: Web and data images, check/smoke scripts, CI additions Summary

**Two nginx images (web with SPA fallback, cache rules and a guarded /img/ caching proxy to the Rebrickable CDN; data with /data/v1/ cache rules), one check.sh that proves both locally and later live, and CI that runs Prettier, the production export and the image smoke on every pull request.**

## Accomplishments

- Web image: plain production `expo export` (no spike flag), `EXPO_PUBLIC_BUILD_ID` from the `BUILD_ID` build arg, `/build.txt`, GHCR source label, `rummage-web` title, writable `/var/cache/nginx/img` for a named volume. Verified: `/`, deep link and `/databases` 200 html no-cache, manifest `application/manifest+json`, hashed bundle immutable and gzip, missing hashed bundle 404 with no Cache-Control, icons 86400, `/data/` JSON 404, `/img/` POST 403, `.html` 404, bare `/img/` 404.
- Data image: meta.json 300 s, other `/data/v1/` files 7 days, gzip, JSON 404 with no-cache for a missing set, `/data/build.txt` from `DATA_TAG`, `/` JSON 404, title label `rummage-data`.
- `deploy/check.sh`: 12 `PASS web`, 8 `PASS data`, 2 `PASS canary`, then `rummage checks ok`. Both nginx logs hold the request lines and zero canary matches (Phase 6 depends on this).
- `deploy/smoke.sh` builds both images (data from the golden fixture, `--data-dir` override), runs them, calls check.sh once, ends with `smoke ok` (about 20 s warm).
- `deploy/dispatch.sh`: body built with `jq -nc`, service allow-list `rummage-(web|data)-(staging|production)`, infra tag grammar, token only through a mode-600 header file; `dispatch.test.sh` covers the payloads, the rejections and the missing-token case without network.
- `ci.yml`: Format step after Lint, Production export after Playwright, new `images` job (script tests, image smoke). No path filters, trigger unchanged.

## Task Commits

1. Task 1 (tracer): web image, check.sh web half, smoke.sh - `1d17908`
2. Task 2: data image, check.sh data half, smoke.sh data - `c0ec0ce`
3. Task 3: format:check, ci.yml, dispatch.sh and test - `c7d3ddf`

## Deviations from Plan

None - plan executed as written. Small additions inside the plan's scope: `WAIT_INTERVAL` env override in check.sh, and the `--live` skip of the two container-mode-only data/web path checks (the plan already restricted the web one to container mode; the data `/` 404 was restricted the same way).

## Verification

- `sh deploy/smoke.sh`: all PASS, ends `smoke ok` (run three times, including after the last commit).
- `npm --prefix app run format:check` and `lint`: clean (after `npm ci` from the lockfile in the worktree; no new dependency).
- `bash deploy/dispatch.test.sh`: `dispatch tests ok`.
- Both workflow python checks from the plan: `ci ok`, `workflows ok 4 jobs`.
- All plan grep acceptance criteria hold with the expected counts.
- Not run locally: the live `--live` path (needs the deployed hosts, plan 04-05) and the real `/img/` upstream fetch (container mode never touches the CDN, by design). The 1.1.1.1 / 9.9.9.9 resolver assumption (A3) stays open until the live check.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model; T-04-01 to T-04-05 mitigations are implemented and covered by check.sh or dispatch.test.sh.

## Self-Check: PASSED

- deploy/web/Dockerfile, deploy/web/nginx.conf, deploy/data/Dockerfile, deploy/data/nginx.conf, deploy/check.sh, deploy/smoke.sh, deploy/dispatch.sh, deploy/dispatch.test.sh: present.
- Commits 1d17908, c0ec0ce, c7d3ddf: present on the branch.
