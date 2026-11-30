---
phase: 04-staging-deployment
plan: 02
subsystem: infra
tags: [docker-compose, traefik, hetzner-deployment, dns, deploy-sh, image-prune]

requires:
  - phase: 04-staging-deployment
    provides: plan 04-01 web and data images that the new stacks reference
provides:
  - compose/rummage.yml in hetzner-deployment (four services, staging and production, signed commit 5a36733 on origin/main)
  - scripts/deploy.sh, Makefile, .env.example and deploy workflow wired for the four Rummage tag variables
  - scripts/prune-images.sh and docs/MONITORING.md updated for Rummage
  - DNS A records for rummage and rummage-staging pointing at 195.201.3.128
  - deploy/check-infra.py, an offline verifier for the server wiring (prints `infra ok`)
affects: [04-03, 04-04, 04-05, 04-06]

actuals:
  tokens: 5100
  tasks: 3
  commits: 1
plan_head_before: dcaba24cdd0cfc82ac25a2238ea891fefe592ddd
plan_head_after: a23e977

tech-stack:
  added: []
  patterns:
    - "Offline infra verifier: parse the whole compose stack and resolve every tag variable deploy.sh needs, without a server"

key-files:
  created:
    - deploy/check-infra.py
  modified: []

key-decisions:
  - "The infra work lives in the separate hetzner-deployment repo as one signed commit (5a36733), made and pushed by the user; nothing in it deploys until the next dispatch (plan 04-05)"
  - "Uptime Kuma monitors are not created now: production does not answer until the first Promote, so they move to plan 04-06"
  - "compose/rummage.yml uses no YAML anchors or merge keys, so deploy.sh find_tag_var reads literal image lines; check-infra.py asserts this"

patterns-established:
  - "Tag variables per service (four Rummage services) resolved by deploy.sh from the image line of the compose file"

requirements-completed: [DEPL-01]
requirements-partial: [DEPL-04]

coverage:
  - id: D1
    description: "Four Rummage services parse with the whole stack and deploy.sh resolves each tag variable"
    requirement: DEPL-01
    verification:
      - kind: automated
        ref: "python3 -I deploy/check-infra.py (prints `infra ok`)"
        status: pass
  - id: D2
    description: "Prune line and monitoring rows staged and committed in the infra repo"
    requirement: DEPL-04
    verification:
      - kind: manual_procedural
        ref: "git -C ~/Coding/hetzner-deployment log origin/main -1 --name-only lists scripts/prune-images.sh and docs/MONITORING.md"
        status: pass
  - id: D3
    description: "Both DNS A records resolve to 195.201.3.128 and the infra commit is signed and on origin/main"
    requirement: DEPL-01
    verification:
      - kind: manual_procedural
        ref: "dig +short for both hosts; git log -1 --format=%G? prints G; status -sb shows main...origin/main"
        status: pass

duration: n/a (spanned a human-action checkpoint)
completed: 2026-11-30
status: complete
---

# Phase 4 Plan 02: Server wiring for staging and production Summary

**Rummage's four services (web, data, and their staging twins) are wired into the hetzner-deployment stack as one signed commit on origin/main, both DNS records resolve, and an offline verifier proves the compose file and deploy.sh agree.**

## Accomplishments

- Task 1 (tracer): `deploy/check-infra.py` parses the whole hetzner-deployment compose stack with the new `compose/rummage.yml` and confirms `deploy.sh` resolves each of the four tag variables, with routers, headers middlewares, volumes, STACK lists, env example and deploy options checked too.
- Task 2: prune line for Rummage images and Rummage rows in `docs/MONITORING.md`; everything staged for one commit.
- Task 3 (human-action, resolved): user signed and pushed the infra commit and created both DNS records.

## Task Commits

| Task | Name | Commit | Repo |
| ---- | ---- | ------ | ---- |
| 1 | Offline verifier for the server wiring (tracer) | a23e977 | rummage |
| 2 | Prune line, monitor rows, staged | none in rummage | hetzner-deployment (staged) |
| 3 | Signed infra commit pushed, DNS created | none in rummage | hetzner-deployment |

External-repo commit (not counted in `commits:`): `5a36733` "feat(rummage): staging and production stacks for Rummage phase 4" in `~/Coding/hetzner-deployment`, seven files (`compose/rummage.yml`, `scripts/deploy.sh`, `Makefile`, `.env.example`, `.github/workflows/deploy.yml`, `scripts/prune-images.sh`, `docs/MONITORING.md`), +131/-2. It is signed (`%G?` = `G`) and on origin/main.

`commits:` counts only this plan's own rummage commit (a23e977). The ledger base dcaba24 sits before 04-01's commits and a merge commit that landed on main in between; those belong to plan 04-01.

## Task 3 Verification (re-run)

- `dig +short rummage.infinite-sidequests.dev` -> `195.201.3.128`
- `dig +short rummage-staging.infinite-sidequests.dev` -> `195.201.3.128`
- `git -C ~/Coding/hetzner-deployment status -sb` -> `## main...origin/main` (not ahead)
- `git -C ~/Coding/hetzner-deployment log -1 --format='%h %G? %s'` -> `5a36733 G feat(rummage): staging and production stacks for Rummage phase 4`
- `git -C ~/Coding/hetzner-deployment log origin/main -1 --name-only` -> lists `compose/rummage.yml` and the six other files
- `python3 -I deploy/check-infra.py` -> `infra ok`

Acceptance criteria met: both hosts resolve to 195.201.3.128; the infra commit is on origin/main with a good signature and the local branch is not ahead.

## Requirements

- DEPL-01: complete for this plan (stacks and DNS exist; first real deploy happens in 04-05).
- DEPL-04: partial. Prune line and monitoring rows are in place, but the Uptime Kuma monitors are not created yet. They are deferred to plan 04-06 because production does not answer until the first Promote.

## Decisions Made

- Infra changes stay in the hetzner-deployment repo as one signed commit; Claude never commits or pushes there.
- Kuma monitors deferred to 04-06.
- Known assumption: `compose/rummage.yml` has no YAML anchors or merge keys, so `find_tag_var` in `deploy.sh` reads literal `image:` lines. If anchors are ever introduced, `find_tag_var` will not resolve them; `check-infra.py` guards this.

## Deviations from Plan

### Process

**1. Run without worktree isolation**
- **Reason:** orchestrator decision, because the plan writes to a second repo (`~/Coding/hetzner-deployment`) that a worktree cannot isolate.
- **Effect:** commits went straight to the main working tree as a sequential executor; the ledger base predates 04-01's merge, so `commits:` was counted by hand to this plan's own commit.

No auto-fixed code deviations (Rules 1-3). Task 3's checkpoint was an expected human-action gate (GPG signing, DNS account), not a deviation.

## Known Stubs

None.

## Threat Flags

None. No new network surface in the rummage repo; the new routers and headers middlewares live in the infra repo and are checked by `check-infra.py`.

## Issues Encountered

None.

## Next Phase Readiness

Plan 04-05 can dispatch the first deploy: DNS exists (certificates are requested when the labelled containers start) and the VPS will pick up 5a36733 at the next dispatch through the signed-commit gate and `git merge --ff-only`. Monitors remain to do in 04-06.

## Self-Check: PASSED

- FOUND: deploy/check-infra.py
- FOUND: a23e977 is an ancestor of HEAD
- FOUND: 5a36733 on origin/main of hetzner-deployment, signature G
