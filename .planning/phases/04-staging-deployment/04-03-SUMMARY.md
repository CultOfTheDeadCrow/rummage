---
phase: 04-staging-deployment
plan: 03
subsystem: infra
tags: [github-actions, ghcr, deploy, promote, workflow_call, repository_dispatch]

requires:
  - phase: 04-staging-deployment
    provides: "deploy/check.sh (--live, --wait, --build-id, --data-tag), deploy/dispatch.sh, ci.yml images job (plan 04-01)"
provides:
  - "Deploy workflow: push to main runs CI once, builds and dispatches the web image to rummage-web-staging, then verifies staging serves the commit"
  - "Promote workflow: manual re-deploy of staging-tested web and data tags to production with no rebuild"
  - "ci.yml as pull_request + workflow_call"
affects: [04-05 first push and go-live, 04-04 retention (reads the rummage-data:production alias), docs/operations.md]


actuals:
  tokens: 2600
  tasks: 2
  commits: 3
plan_head_before: 52dbee66f23c14c4382c6a66ad1052d00b9f6f81
plan_head_after: eef77af9b0352a5235c347944a6f56d4a93476ac

tech-stack:
  added: []
  patterns:
    - "workflow_call CI gate so the tested commit is the deployed commit"
    - "workflow_dispatch inputs reach the shell only through env, validated by strict regex, never echoed"
    - "dispatch returns before the VPS deploys, so a verify job polls the live host"

key-files:
  created:
    - .github/workflows/deploy.yml
    - .github/workflows/promote.yml
  modified:
    - .github/workflows/ci.yml

key-decisions:
  - "Environment is part of the service name (rummage-{web,data}-{staging,production}); neither workflow takes an environment parameter"
  - "Reusable workflow pinned at ef24b69456a80d2a8d7ec1657da3fd4ec64f64cd, same as the spike"
  - "Promote moves the GHCR alias rummage-data:production with imagetools create --prefer-index=false before dispatching"

patterns-established:
  - "Concurrency groups deploy-staging and deploy-production, never cancelling a started run"

requirements-completed: [DEPL-05, DEPL-07]

duration: 15min
completed: 2026-11-30
status: complete
---

# Phase 4 Plan 03: Deploy and Promote Workflows Summary

**Push to main runs CI once, deploys the web image to staging through the infra reusable workflow and waits until staging serves that exact commit; production changes only through a manual Promote of tags staging already serves.**

## Accomplishments

- `.github/workflows/deploy.yml`: jobs `ci` (workflow_call of ci.yml), `staging-web` (infra build-and-deploy pinned by SHA, service `rummage-web-staging`, `BUILD_ID=${{ github.sha }}`, reused `INFRA_DISPATCH_TOKEN`), `verify-staging` (`deploy/check.sh --live ... --build-id "$GITHUB_SHA" --wait 900`). Concurrency `deploy-staging`, no cancel. No remote-shell or file-copy tooling.
- `.github/workflows/ci.yml`: trigger now `pull_request` + `workflow_call`; concurrency comment explains why there is no deadlock with `deploy-staging` and why runs on main are never cancelled.
- `.github/workflows/promote.yml`: validates tags (inputs via env only, regexes, rejected values not echoed), re-checks staging serves them, moves the `rummage-data:production` alias, dispatches data then web to production, waiting for each. No build step and no reusable-workflow call. Concurrency `deploy-production`.
- Action pins `docker/login-action` v4.8.0 and `docker/setup-buildx-action` v4.4.1 re-checked with `git ls-remote --tags` on 2026-11-30; SHAs matched the plan.

## Verification

- Workflow hygiene check (bash -n on every run block, 40-hex pins, no expressions in run:) passed for deploy.yml, ci.yml and promote.yml.
- Structural checks printed `deploy ok` and `promote ok`; all acceptance greps match their expected counts.
- `sh deploy/smoke.sh` still ends with `smoke ok`.
- Nothing was pushed or dispatched; verification is offline and structural.

## Deviations from Plan

None - plan executed exactly as written. (ci.yml comments were reworded so the token `workflow_call` appears exactly once, as the acceptance grep requires.)

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model (T-04-10 to T-04-13, T-04-SC are all mitigated as specified). The residual race between a nightly data dispatch and a push-to-main dispatch is intentionally unprevented and is to be documented in docs/operations.md by plan 04-05.

## Self-Check: PASSED

Files deploy.yml, promote.yml, ci.yml exist; commits fd76762 and eef77af are in HEAD's history.
