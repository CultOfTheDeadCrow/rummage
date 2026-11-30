---
phase: 04-staging-deployment
plan: 04
subsystem: infra
tags: [github-actions, ghcr, rebrickable-dumps, retention, pipeline, rust]
requires:
  - phase: 04-staging-deployment (plan 04-01)
    provides: deploy/data/Dockerfile, deploy/check.sh, deploy/dispatch.sh, deploy/smoke.sh
provides:
  - deploy/data-tag.sh data tag and gate hash for a dumps folder
  - Nightly data workflow (fetch, gate, build, smoke, push, dispatch, verify, staging alias, retention)
  - deploy/ghcr-retention.sh tested selection plus dry-run/apply/off runner
  - ensure_disjoint refusing the output's .old and .tmp- siblings as input
affects: [04-05 go-live, docs/operations.md]
tech-stack:
  added: []
  patterns:
    - "gate hash = dump CSVs + committed pipeline/data-image trees, compared with /data/build.txt on staging"
    - "retention script is sourceable for tests; fake gh on PATH exercises run without network"
key-files:
  created:
    - deploy/data-tag.sh
    - deploy/data-tag.test.sh
    - deploy/ghcr-retention.sh
    - deploy/ghcr-retention.test.sh
    - .github/workflows/nightly-data.yml
  modified:
    - server/pipeline/src/swap.rs
    - server/pipeline/tests/build_cli.rs
key-decisions:
  - "Gate hash excludes DATA_VERSION so a date change alone is not new data; includes git tree hashes of pipeline src/data, Cargo.lock and deploy/data"
  - "Retention step runs every night (not gated on publish) as dry-run unless DATA_RETENTION_MODE=apply, off skips the step"
  - "inside_swap_sibling compares against the resolved output's parent, so symlinked spellings are covered"
requirements-completed: [DEPL-06]
duration: 40min
completed: 2026-11-30
status: complete
commits: 6
plan_head_before: 52dbee66f23c14c4382c6a66ad1052d00b9f6f81
plan_head_after: 8f6388256e64c40c6139b1ca42da78e280a70989
actuals:
  tokens: 30000
  tasks: 3
  commits: 6
---

# Phase 4 Plan 04: Nightly data publish Summary

Nightly workflow that fetches Rebrickable's dumps, gates on a dumps-plus-pipeline hash against what staging serves, builds and smoke-tests a single-manifest data image, pushes, dispatches and verifies staging, then moves the `:staging` alias; plus a unit-tested GHCR retention script and the CR-01 swap-sibling fix.

## What was built

- **Task 1 (tracer)**: `deploy/data-tag.sh` prints `data_version`, `dumps_sha256`, `hash12` and `tag`; `deploy/data-tag.test.sh` covers stability, tag shape (infra grammar), CSV sensitivity, DATA_VERSION-only change and the failure cases. `.github/workflows/nightly-data.yml` (cron `23 8 * * *`, manual `force` input, main only, concurrency `data-publish`) in the specified step order, actions pinned by SHA (re-verified with `git ls-remote`), provenance and SBOM off on both builds, single-manifest assertion, no image fetching, no Kuma. The pipeline-to-image half was rehearsed locally on the fixture: tag script, pipeline build, `smoke.sh --data-dir` ended with `smoke ok`.
- **Task 2 (TDD)**: `deploy/ghcr-retention.sh` with `select` (jq, KEEP default 7, positive integer or exit 2; keeps production/staging plus newest KEEP by `created_at`) and `run` (owner type lookup, paginated listing, dry-run/apply/off, listing-refused warning in dry-run, defence-in-depth `guard_protected`). Tests include every behaviour case, production/staging never selected for KEEP 1..9, and `run` against a fake `gh`. The workflow gained the Retention step and a retention line in the summary.
- **Task 3 (TDD)**: `ensure_disjoint` now also refuses an input that is, or lies inside, the output's `.{name}.old` or `.{name}.tmp-*` sibling. New unit test and CLI test (`input_inside_the_outputs_old_sibling_is_refused_and_nothing_is_deleted`).

## TDD Gate Compliance

- Task 2: RED `8904dc0` (test, failing: script absent) then GREEN `baf46ff`.
- Task 3: RED `9f06b05` (both new tests failing) then GREEN `7b678d6`, plus `8f63882` rustfmt of the CLI test.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Staging alias step uses the literal GHCR path**
- **Found during:** Task 1 verification
- **Issue:** the plan's structure check looks for the literal `rummage-data:staging`; building the reference from `$IMAGE` hid it.
- **Fix:** the alias step spells `ghcr.io/cultofthedeadcrow/rummage-data:staging` out.
- **Files modified:** .github/workflows/nightly-data.yml

**2. [Rule 1 - Bug] rustfmt on the RED CLI test**
- **Found during:** Task 3 GREEN
- **Fix:** `cargo fmt` reformatted one assert; committed separately as `8f63882`.

Otherwise: plan executed as written.

## Verification

- `bash deploy/*.test.sh` (data-tag, dispatch, ghcr-retention) pass.
- Workflow hygiene command and nightly structure check: `workflows ok 1 jobs`, `nightly ok`.
- `cargo fmt --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test --workspace --locked` pass (131 unit tests among others).
- Acceptance greps: cron count 1, kuma 0, image URLs 0, `actions/delete-package-versions` 0, `ghcr-retention.sh run` 1, `tmp-` count in swap.rs 9. `sh deploy/data-tag.sh` on the fixture prints `tag=2026-11-28-6682561042f3`.
- Not run (by instruction): any push to GHCR, any real dispatch, any GHCR deletion; the real `out/v1` was absent so the optional 21,391-file smoke was skipped.

## Known Stubs

None.

## Threat Flags

None beyond the plan's threat model.

## Open items for 04-05

- Live behaviour is unobserved: gate skip/republish, whether GITHUB_TOKEN may list/delete package versions (dry-run on the go-live night settles it), and `INFRA_DISPATCH_TOKEN` as a repository secret.
- The user sets `DATA_RETENTION_MODE` (`apply` to enable deletion, `off` if GitHub refuses the listing).
- The 04-03 workflow files were not touched.

## Self-Check: PASSED

Files exist: deploy/data-tag.sh, deploy/data-tag.test.sh, deploy/ghcr-retention.sh, deploy/ghcr-retention.test.sh, .github/workflows/nightly-data.yml. Commits d9cb297, 8904dc0, baf46ff, 9f06b05, 7b678d6, 8f63882 are ancestors of HEAD.
