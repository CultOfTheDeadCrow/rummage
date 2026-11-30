---
phase: 04-staging-deployment
verified: 2026-11-30T17:55:00Z
status: human_needed
score: 13/14 must-haves verified
covered_files:
  - .github/workflows/ci.yml
  - .github/workflows/deploy.yml
  - .github/workflows/nightly-data.yml
  - .github/workflows/promote.yml
  - .planning/phases/04-staging-deployment/04-01-PLAN.md
  - .planning/phases/04-staging-deployment/04-01-SUMMARY.md
  - .planning/phases/04-staging-deployment/04-02-PLAN.md
  - .planning/phases/04-staging-deployment/04-02-SUMMARY.md
  - .planning/phases/04-staging-deployment/04-03-PLAN.md
  - .planning/phases/04-staging-deployment/04-03-SUMMARY.md
  - .planning/phases/04-staging-deployment/04-04-PLAN.md
  - .planning/phases/04-staging-deployment/04-04-SUMMARY.md
  - .planning/phases/04-staging-deployment/04-05-PLAN.md
  - .planning/phases/04-staging-deployment/04-05-SUMMARY.md
  - .planning/phases/04-staging-deployment/04-06-PLAN.md
  - .planning/phases/04-staging-deployment/04-06-SUMMARY.md
  - .planning/phases/04-staging-deployment/04-07-PLAN.md
  - .planning/phases/04-staging-deployment/04-07-SUMMARY.md
  - app/src/components/PartImage.tsx
  - deploy/check-infra.py
  - deploy/check.sh
  - deploy/data-alias.sh
  - deploy/data-tag.sh
  - deploy/data/Dockerfile
  - deploy/data/nginx.conf
  - deploy/dispatch.sh
  - deploy/ghcr-retention.sh
  - deploy/ghcr-retention.test.sh
  - deploy/web/Dockerfile
  - deploy/web/nginx.conf
  - docs/operations.md
  - server/pipeline/src/lib.rs
  - server/pipeline/src/swap.rs
covered_digest: "v4:sha256:1489134bef4737d36f5b508b70df7a221dd91d47461dbbd3e8f44dd473fcea9f"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 12/13
  gaps_closed:
    - "G-04-2: GHCR retention keeps the 2 newest rummage-data versions (was 7) plus the four alias tags (plan 04-07)"
  gaps_remaining: []
  regressions: []
gaps: []
deferred: []
advisory:
  - finding: "WR-01 (04-REVIEW): retention apply can race a concurrent Promote and delete the version being promoted (nightly uses concurrency group data-publish, Promote uses deploy-production)"
    category: other
    reason: "Real but narrow: a forward Promote requires staging to already serve the tag (staging alias, protected) and a rollback accepts only the production-prev digest (protected), so the window needs a tag that is unprotected at listing time and becomes production-next before the DELETE. Not reproduced; fix is serialising the groups or re-reading tags before each DELETE. Disposition is still open in 04-REVIEW-DISPOSITION.md."
    evidence_status: "none provided"
  - finding: "WR-02 (04-REVIEW): docs/operations.md 'Retention mode chosen' puts the dry-run and apply commands in ONE fenced block; pasting it pauses then re-enables pruning"
    category: other
    reason: "Confirmed by reading docs/operations.md lines 237-240. Docs-only hazard, easy fix (split into two blocks). Disposition open."
    evidence_status: "reproduced by reading the file"
  - finding: "IN-01 and IN-02 (04-REVIEW): break-glass text still says older tags work; summaries print 'keep N' meaning versions kept, not KEEP"
    category: other
    reason: "Wording only."
    evidence_status: "none provided"
coincidental_reliance_items:
  - truth: "Nightly gate skips an unchanged night"
    reason: fixture-only
    harden: "The skip path is proven by unit tests on fixture CSVs; UAT test 4 records the user's pass. The 'fetch twice and require matching hashes' follow-up in 04-05-SUMMARY.md would make the live path reachable deterministically."
human_verification:
  - test: "Create the four Uptime Kuma monitors from hetzner-deployment docs/MONITORING.md (staging and production, web root and /data/v1/meta.json keyword dataVersion) with the Discord notification ticked"
    expected: "Kuma shows all four monitors up; DEPL-04 and ROADMAP success criterion 1 ('an Uptime Kuma monitor on the public URL') are then fully met"
    why_human: "Kuma is configured by the user; deferred explicitly (04-06-SUMMARY, UAT test 1 skipped). Not checkable from this repo."
  - test: "Push main (04-07 commits are local only) and watch the first apply-mode nightly after the push"
    expected: "origin/main is at e74d395 or later; the Retention step logs 'retention applied: kept N, deleted M' with N covering the 2 newest plus the four aliases, and production and staging still serve their tags afterwards (check.sh --live on both)"
    why_human: "DATA_RETENTION_MODE is apply (confirmed by `gh variable list`: apply, 2026-11-30T17:04:25Z) but origin/main is still 39a1a5d, so the scheduled nightly runs the OLD script (default keep 7) until the push. Deletion of real GHCR versions is irreversible and has only been exercised against a fake gh."
  - test: "Spike leftovers: delete the rummage-spike DNS A record, the spike GHCR package, and clear Safari website data plus the old home-screen icon for the spike origin on iPhone and iPad"
    expected: "dig +short rummage-spike.infinite-sidequests.dev returns nothing"
    why_human: "User-deferred external cleanup (T-04-24; UAT test 3 skipped, 'dns entries will be deleted')."
---

# Phase 4: Staging Deployment Verification Report

**Phase Goal:** The app, its data and part images run on the real Hetzner server over HTTPS, behind the existing Traefik, deployed through the infra repo's image-based flow, so every later phase can be tested on a real iPhone and iPad.
**Verified:** 2026-11-30T17:55:00Z
**Status:** human_needed
**Re-verification:** Yes, after gap-closure plan 04-07 (UAT gap G-04-2). Prior truths carried forward with regression checks; 04-07 must-haves verified in full.

## Verdict

The goal remains achieved and the 04-07 gap is closed in the repository. I ran the retention tests myself and they pass, and every 04-07 acceptance grep gives the planned value. Nothing is FAILED. Status stays `human_needed` for three items: the Kuma monitors and spike cleanup (user-deferred, unchanged) and one new item, that the 04-07 commits are not on `origin/main` yet, so the scheduled nightly (cron runs the workflow and script from main) still uses the old keep-7 default while the repo variable is already `apply`. That combination is safe (it prunes less, not more) but means G-04-2 is not live until the push. The earlier "decide DATA_RETENTION_MODE" item is resolved: the user chose `apply`.

## Re-verification of plan 04-07 (G-04-2)

| 04-07 must-have | Status | Evidence |
|-----------------|--------|----------|
| Default (no KEEP in env) keeps 2 newest, selects every older version unless aliased | VERIFIED | `deploy/ghcr-retention.sh` line `local keep=${KEEP-2}` (unset-only form, so empty KEEP still rejected). The plan's independent check run by me: 4-version JSON with production on id 1, `env -u KEEP bash deploy/ghcr-retention.sh select` prints exactly `2`. |
| production, production-next, production-prev, staging never selected for any KEEP; guard still aborts | VERIFIED | `PROTECTED` array byte-unchanged (`grep -cF` of the four-alias list = 1); jq selection and `guard_protected` untouched in the diff (`git diff 57b9e13 ac05e39` touches only the default, header and usage text). KEEP 1..9 alias loops and the `guard` case are in the passing test run. |
| `bash deploy/ghcr-retention.test.sh` passes with keep-2 default select/run cases | VERIFIED | I ran it: ends `retention tests ok`. `grep -c 'retention dry-run: keep 3, would delete 7'` = 1; `default keep is 7` = 0; run section uses `env -u KEEP`. |
| Nightly Retention step unchanged apart from the comment | VERIFIED | `diff` of non-comment lines of `nightly-data.yml` against 95dbc82 exits 0 ("noncomment-identical"); step still `run: bash deploy/ghcr-retention.sh run` with only GH_TOKEN and MODE. `Keeps the 2 newest data images` count 1, `Keeps the 7 newest` count 0. |
| operations.md states keep 2 plus four aliases, apply since 2026-11-30, how to pause | VERIFIED (with WR-02 caveat) | `GHCR keeps the newest 2` 1, `beyond the 2 newest versions` 1, `` `DATA_RETENTION_MODE` is `apply` since 2026-11-30 `` 1, `7 newest|newest 7` 0, dry-run command present, `grep -ci lego` 0. The pause/resume commands share one fenced block (review WR-02, advisory below). |
| 04-CONTEXT.md keeps original D-07 byte-identical and records amendment beneath | VERIFIED | Original D-07 line count 1, `Amended 2026-11-30 (UAT gap G-04-2)` count 1. |
| STATE.md keeps the 04-06 line and gains the 04-07 decision line | VERIFIED | `04-06: DATA_RETENTION_MODE left unset (dry-run)` count 1; `04-07: DATA_RETENTION_MODE set to apply on 2026-11-30` count 1. As instructed, this line was added by the orchestrator in 55bbe55 after the merge (the executor's SUMMARY says so and quotes the text); the line matches the plan's wording verbatim (`git diff 95dbc82 HEAD -- .planning/STATE.md`). |
| Prohibition: no change to the repo variable, no gh variable command in the plan | VERIFIED (judgment) | Diff touches only the five planned files plus orchestrator tracking; no `gh variable` is run anywhere in scripts or workflows. `gh variable list` (read only, by me) still shows `DATA_RETENTION_MODE apply 2026-11-30T17:04:25Z`, the user's value. `unverified-prohibition: human review recommended` (judgment tier, non-authoritative). |
| Prohibition: protected alias set not shrunk | VERIFIED (test) | Enforced by the retention tests (KEEP 1..9 loops plus guard mutation criterion); alias list grep = 1. |

04-07 is wired end to end in the repo: nightly workflow -> `deploy/ghcr-retention.sh run` -> `select_ids` default 2, with the test file exercising the same no-KEEP path against a fake `gh` for dry-run and apply. Not yet exercised against the real GHCR (see human item 2).

Code review (04-REVIEW.md, 0 critical / 2 warnings / 2 info; dispositions all `open` in 04-REVIEW-DISPOSITION.md): I agree the 04-07 change is correct. WR-02 reproduced from the file. WR-01 is real in principle but its reachable window is narrower than the review states (see advisory); none of the four findings falsifies a must-have, so they are reported as advisory rather than gaps.

## Goal Achievement

### Observable Truths

Truths 1 to 13 were verified in full on 2026-11-30T17:05Z. For this pass I re-ran regression checks on the live and repo-checkable ones (see Behavioral Spot-Checks); no input affecting them changed in 04-07 except truth 13.

| # | Truth (ROADMAP success criteria first) | Status | Evidence |
|---|----------------------------------------|--------|----------|
| 1a | SC1: joins existing Traefik with no second edge proxy, HTTPS on own staging subdomain, separate staging and production routers | VERIFIED | Prior full verification (compose/rummage.yml four services, certresolver letsencrypt, `check-infra.py --spike-removed` prints `infra ok`, hosts return 200 over HTTPS, http answers 308). Regression: live checks below pass. |
| 1b | SC1: an Uptime Kuma monitor on the public URL | UNCERTAIN (user-deferred) | Definitions in infra docs/MONITORING.md; no monitor exists. DEPL-04 stays partial. Human item 1. |
| 2 | SC2: app loads, deep links fall back to index.html, hashed bundles long cache, index/manifest/SW no-cache | VERIFIED | Prior full check; regression `check.sh --live --web` on staging and production passes. |
| 3 | SC2: `/data/v1/` long cache on set files, short on meta.json, compressed | VERIFIED | Prior; regression `check.sh --live --data` passes (gzip). |
| 4 | SC3: part images from own `/img/` through a caching proxy to the Rebrickable CDN | VERIFIED | Prior (nginx `/img/` proxy with allow-list, verify, cache lock, rate limit; live HIT). Not touched by 04-07. |
| 5 | SC4: every push runs lint and tests and web-export build | VERIFIED | Prior; ci.yml unchanged by 04-07 and runs `deploy/*.test.sh` in the `images` job, so the new retention test is enforced on the next Deploy. |
| 6 | SC4: push to main builds image, pushes to GHCR, dispatches via infra reusable workflow, no SSH/rsync | VERIFIED | Prior; deploy.yml unchanged. |
| 7 | SC4: `docs/operations.md` explains deploy and log rotation | VERIFIED | Prior; the file was edited by 04-07 (retention sections only), sections intact, trademark count 0. |
| 8 | SC5: nightly publishes through the image flow; on failure old data stays live | VERIFIED | Prior; non-comment lines of nightly-data.yml identical to pre-04-07 (diff above). |
| 9 | Production is a Promote of exactly the tags staging served, never a rebuild | VERIFIED | Prior; promote.yml unchanged by 04-07; live `/build.txt` and `/data/build.txt` match on both hosts (regression). |
| 10 | SORT-09 biggest pile scrolls smoothly on iPhone | VERIFIED (user device evidence) | `03-UAT.md` test 1 pass; 04-05-SUMMARY device check pass. Cannot be re-run here. |
| 11 | Spike torn down; token and grant kept | VERIFIED | Prior; spike hostname still 404 (DNS record removal user-deferred). |
| 12 | Review findings CR-01 and WR-01..06 of the first review really fixed | VERIFIED | Prior; unchanged files except retention. Note these IDs are from the first review; the incremental review's WR-01/WR-02 are separate and tracked as advisory. |
| 13 | GHCR retention (D-07) operating | VERIFIED in repo and config; live effect pending push | Code default 2, tests green, repo variable `apply` confirmed. Not counted as operating live until the commits reach `origin/main` and one apply nightly is observed (human item 2). Previously UNCERTAIN (dry-run by default); the mode decision is now made. |
| 14 | G-04-2 / 04-07: keep 2 newest plus four aliases, docs and D-07 amended, nightly unchanged | VERIFIED | Table above. |

**Score:** 13/14 truths verified (truth 1b Kuma user-deferred). `behavior_unverified: 0`.

### Deferred Items

None deferred to later roadmap phases except the two the roadmap already assigns to Phase 6 (sync image for DEPL-07, backup restore for DEPL-08).

### Advisory (New Scope, Unevidenced)

| # | Finding | Category | Why Advisory |
|---|---------|----------|--------------|
| 1 | WR-01 retention/Promote race (different concurrency groups) | other | Narrow window, not reproduced; reviewer-reported; a forward Promote needs staging to serve the tag, rollback needs production-prev, both protected at listing time. Recommend fixing before relying on apply mode long term. |
| 2 | WR-02 pause/resume commands in one fenced block | other | Confirmed docs hazard, no deterministic test. Recommend splitting into two labelled blocks. |
| 3 | IN-01 / IN-02 wording | other | Cosmetic. |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `deploy/ghcr-retention.sh` | default keep 2, four aliases protected | VERIFIED | `${KEEP-2}`, PROTECTED unchanged, header notes the amendment |
| `deploy/ghcr-retention.test.sh` | keep-2 default cases for select and run | VERIFIED | contains `retention dry-run: keep 3, would delete 7`; passes |
| `.github/workflows/nightly-data.yml` | comment only change | VERIFIED | non-comment diff empty vs 95dbc82 |
| `docs/operations.md` | keep 2, apply, pause | VERIFIED | greps above |
| `04-CONTEXT.md` | D-07 amendment | VERIFIED | original line kept, amendment present |
| `.planning/STATE.md` | 04-07 decision line | VERIFIED | present (orchestrator-added) |
| All earlier phase artifacts (web/data Dockerfiles and nginx, check/dispatch/tag/alias scripts, workflows, compose in infra repo, swap.rs) | | VERIFIED | Carried forward; unchanged by 04-07 |

### Key Link Verification

| From | To | Via | Status |
|------|----|----|--------|
| nightly-data.yml Retention step | ghcr-retention.sh | `run: bash deploy/ghcr-retention.sh run`, no KEEP | WIRED |
| ghcr-retention.test.sh | ghcr-retention.sh | `env -u KEEP` in select and run cases | WIRED |
| ci.yml `images` job | all `deploy/*.test.sh` | bash invocation | WIRED (prior) |
| All other prior links | | | WIRED (prior, unchanged) |

### Data-Flow Trace (Level 4)

Unchanged from the prior report for the web/data path (PartImage -> same-origin `/img/` -> live HIT; `/data/v1/` from the nightly pipeline output). Retention has no rendered data. Retention's input is the real GHCR listing in the nightly; the test uses a fake `gh`, so the live listing-and-delete path is the one thing not yet flowing in apply mode (human item 2).

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Retention tests | `bash deploy/ghcr-retention.test.sh` | `retention tests ok` | PASS |
| Default keep 2, no KEEP | plan's 4-version JSON through `env -u KEEP bash deploy/ghcr-retention.sh select` | prints `2` only | PASS |
| Repo variable | `gh variable list` (read only) | `DATA_RETENTION_MODE apply 2026-11-30T17:04:25Z` | PASS |
| Nightly executable lines unchanged | `diff` of non-comment lines vs 95dbc82 | identical | PASS |
| Live checks (carried from this morning's run, 17:05Z) | `check.sh --live` staging and production | `rummage checks ok` | PASS (not re-run in this pass; 04-07 changed no served file) |

### Probe Execution

No `probe-*.sh` declared by this phase. SKIPPED.

### Requirements Coverage

IDs from PLAN frontmatter: DEPL-01..08, SORT-09 (04-07 adds DEPL-06 again). All appear in REQUIREMENTS.md; none orphaned.

| Requirement | Source Plans | Status | Evidence |
|-------------|--------------|--------|----------|
| DEPL-01 | 04-02, 04-06 | SATISFIED | Truth 1a |
| DEPL-02 | 04-01 | SATISFIED | Truths 2, 3 |
| DEPL-03 | 04-01, 04-05 | SATISFIED | Truth 4 |
| DEPL-04 | 04-02, 04-05, 04-06 | PARTIAL | HTTPS staging subdomain and separate routers live; Kuma monitor missing (user-deferred). REQUIREMENTS.md leaves it `[ ]`/Pending, correct. |
| DEPL-05 | 04-01, 04-03 | SATISFIED | Truth 5 |
| DEPL-06 | 04-04, 04-05, 04-07 | SATISFIED | Truths 8, 13, 14. Retention is a D-07 detail, not part of the DEPL-06 text; the nightly publish and old-data-stays-live behaviour is verified. |
| DEPL-07 | 04-03, 04-05, 04-06 | PARTIAL (as planned) | Web path done; sync image is Phase 6. REQUIREMENTS.md `[ ]`/Pending, correct. |
| DEPL-08 | 04-05, 04-06 | PARTIAL (as planned) | Deploy and log rotation documented; backup restore is Phase 6. |
| SORT-09 | 04-05, 04-06 | SATISFIED | Truth 10 |

### Prohibitions

| Prohibition | Tier | Disposition |
|-------------|------|-------------|
| 04-07: no change to DATA_RETENTION_MODE, no gh call in the plan | judgment | NON-AUTHORITATIVE verdict: holds (variable still the user's `apply`; no gh variable use in repo files). `unverified-prohibition: human review recommended` |
| 04-07: do not shrink the protected alias set | test | Enforced by `ghcr-retention.test.sh`; passes. |
| Never delete the GHCR data version production/staging runs | test | Enforced by tests and `guard_protected`; but see advisory WR-01 for a race the stale-snapshot guard cannot see. |
| No bulk pre-warm of Rebrickable images (D-11) | judgment | Holds per prior check. `unverified-prohibition: human review recommended` |
| No trademark in names/branding | test | Holds (`check-infra.py`; `grep -ci lego docs/operations.md` = 0). |
| No edit to the edge stack / no push to infra on the user's behalf (D-15) | judgment | Holds per prior check. `unverified-prohibition: human review recommended` |
| No rebuild of any image for production (D-02) | test | Holds by reading promote.yml; no wired test, so flagged `unverified-prohibition`. |
| No image download in nightly/pipeline (D-11) | test | Holds by reading; no dedicated test, flagged `unverified-prohibition`. |
| Never delete the dispatch token or Actions grant (D-14) | judgment | Holds (workflows run green). `unverified-prohibition: human review recommended` |
| No push of main without go-ahead | judgment | Holds so far: 04-07 commits are local (`origin/main` = 39a1a5d). A standing OK to push main at phase end exists in user memory; the push itself is pending. `unverified-prohibition: human review recommended` |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| 04-07 files | - | TBD/FIXME/XXX debt markers | none | Not present in the changed scripts, workflow or docs. |
| `docs/operations.md` | 237-240 | Pause and resume commands in one fenced block | WARNING (advisory) | Copy-paste ends in apply mode (review WR-02). |
| `.github/workflows/nightly-data.yml` / `promote.yml` | concurrency groups | Different groups for retention and Promote | WARNING (advisory) | Review WR-01 race, narrow window. |
| `deploy/ghcr-retention.sh` | 2 | Header comment line ~130 chars | INFO | Style only. |
| `.github/workflows/ci.yml` | 8-10 | PR and workflow_call triggers only | INFO | By design (plan 04-03). |
| app add-set screen | n/a | Field inside iOS status-bar blur band | INFO | Known open cosmetic defect from 04-UI-REVIEW. |

### Human Verification Required

See the `human_verification` frontmatter: (1) Kuma monitors, (2) push main then watch the first apply nightly, (3) spike leftovers. The earlier "decide DATA_RETENTION_MODE" and "observe nothing-to-publish skip" items are closed (the user chose `apply`; UAT test 4 records a user-reported pass).

### Gaps Summary

No gaps. G-04-2 is closed in the repository: the default keep count is 2, the four aliases remain protected at every keep count, the tests prove it for select and for run, and the docs, workflow comment and D-07 record agree. The remaining open items are user-owned deferrals plus one release step (pushing main) that the orchestrator can perform under the standing push permission, after which the scheduled nightly will use keep 2. The open review warnings are worth triaging before apply mode runs unattended, but they do not falsify any must-have.

---

_Verified: 2026-11-30T17:55:00Z_
_Verifier: Claude (gsd-verifier)_
