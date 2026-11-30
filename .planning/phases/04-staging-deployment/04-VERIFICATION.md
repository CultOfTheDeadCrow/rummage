---
phase: 04-staging-deployment
verified: 2026-11-30T17:25:00Z
status: human_needed
score: 12/13 must-haves verified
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
  - app/src/components/PartImage.tsx
  - deploy/check-infra.py
  - deploy/check.sh
  - deploy/data-alias.sh
  - deploy/data-tag.sh
  - deploy/data/Dockerfile
  - deploy/data/nginx.conf
  - deploy/dispatch.sh
  - deploy/ghcr-retention.sh
  - deploy/web/Dockerfile
  - deploy/web/nginx.conf
  - docs/operations.md
  - server/pipeline/src/lib.rs
  - server/pipeline/src/swap.rs
covered_digest: "v4:sha256:50679a593713a5696db71e0b16a065f5042ec8df4a4da5110eb6fc367f40312f"
behavior_unverified: 0
overrides_applied: 0
re_verification: false
gaps: []
deferred: []
coincidental_reliance_items:
  - truth: "Nightly gate skips an unchanged night"
    reason: fixture-only
    harden: "The skip path is only proven by unit tests on fixture CSVs. Live, Rebrickable's CDN served two alternating dump generations, so every unforced run republished. The 'fetch twice and require matching hashes' follow-up in 04-05-SUMMARY.md would make the live path reachable."
human_verification:
  - test: "Create the four Uptime Kuma monitors from hetzner-deployment docs/MONITORING.md (staging and production, web root and /data/v1/meta.json keyword dataVersion) with the Discord notification ticked"
    expected: "Kuma shows all four monitors up; DEPL-04 and ROADMAP success criterion 1 ('an Uptime Kuma monitor on the public URL') are then fully met"
    why_human: "Kuma is configured by the user; the user deferred it explicitly (04-06-SUMMARY: 'kuma deferred for now'). Not checkable from this repo."
  - test: "Decide DATA_RETENTION_MODE (leave unset = dry-run, or run `gh variable set DATA_RETENTION_MODE --body apply`)"
    expected: "Either the dry-run stays by choice, or apply starts pruning GHCR data versions beyond the 7 newest plus the production, production-next, production-prev and staging aliases"
    why_human: "User-deferred. Until set, D-07 (GHCR keeps the last 7 plus production) is implemented and unit-tested but not operating; GHCR will grow nightly."
  - test: "Spike leftovers: delete the rummage-spike DNS A record, the spike GHCR package, and clear Safari website data plus the old home-screen icon for the spike origin on iPhone and iPad"
    expected: "dig +short rummage-spike.infinite-sidequests.dev returns nothing"
    why_human: "User-deferred external cleanup (T-04-24). Verified today: the record still resolves to 195.201.3.128 and the host answers 404."
  - test: "Watch the first nightly runs after DATA_RETENTION_MODE/dump stability: confirm a 'nothing to publish' skip is eventually observed"
    expected: "A run on an unchanged night logs 'staging already serves ... nothing to publish' and builds nothing"
    why_human: "Plan 04-04 and 04-05 name this as a backstop truth observable only over time; it was not observed in the go-live runs (04-05-SUMMARY says so)."
---

# Phase 4: Staging Deployment Verification Report

**Phase Goal:** The app, its data and part images run on the real Hetzner server over HTTPS, behind the existing Traefik, deployed through the infra repo's image-based flow, so every later phase can be tested on a real iPhone and iPad.
**Verified:** 2026-11-30T17:05:00Z
**Status:** human_needed
**Re-verification:** No, initial verification (two bookkeeping warnings re-checked after commits 68d2061 and b76717a; status unchanged)

## Verdict

The goal is achieved. Staging and production both serve the same web build and data tag over HTTPS, I re-ran
the live checks myself and they pass, and the CI, deploy, promote and nightly flows exist, are wired and have
green runs behind them. Nothing is FAILED. The status is `human_needed` only because four user-owned or
time-dependent items remain open (Kuma monitors, retention mode, spike leftovers, a live observation of the
nightly skip path). These are recorded as user deferrals, not gaps.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP success criteria first) | Status | Evidence |
|---|----------------------------------------|--------|----------|
| 1a | SC1: Rummage joins the existing Traefik without a second edge proxy, reachable over HTTPS on its own staging subdomain with separate staging and production routers | VERIFIED | `~/Coding/hetzner-deployment/compose/rummage.yml` defines four services with `certresolver=letsencrypt`, `rummage` + `edge` networks, web router priority 1, data router `Host(..) && PathPrefix(/data/)` priority 100, per-environment hosts and headers middlewares. `compose/edge.yml` untouched by Rummage commits apart from the user-approved provider-network fix `dbe5797`. Infra `main` equals `origin/main` (d0b1c1a), commits GPG-signed (`G`). `python3 -I deploy/check-infra.py --spike-removed` prints `infra ok`. Live: both hosts resolve to 195.201.3.128, `http://` answers 308 to https, `https://rummage-staging...` and `https://rummage...` return 200. |
| 1b | SC1: an Uptime Kuma monitor on the public URL | UNCERTAIN (user-deferred) | Monitor definitions are in infra `docs/MONITORING.md` (four Rummage rows) but no monitor exists. User chose to defer. See human_verification item 1. DEPL-04 stays partial. |
| 2 | SC2: staging URL loads the app, deep links fall back to `index.html`, hashed bundles long cache, `index.html`/manifest/service worker `no-cache` | VERIFIED | Re-ran `sh deploy/check.sh --live --web https://rummage-staging.infinite-sidequests.dev`: PASS for root no-cache, deep link `/sets/deep/link`, `/databases` as app route, manifest `application/manifest+json` no-cache, build.txt no-cache, hashed bundle immutable + gzip, missing hashed bundle 404 with no cache-control, COOP/COEP/noindex/nosniff on pages and 404s. I also curled `/sets/abc/deep` (200 text/html no-cache) and the manifest directly. `deploy/web/nginx.conf` read: matches (service worker regex location `/(sw|service-worker).js` no-cache). |
| 3 | SC2: `/data/v1/` serves set files with long cache and `meta.json` short, compressed | VERIFIED | `check.sh --live --data` on staging and on production: meta.json `max-age=300`, families/categories/sets index/set file `max-age=604800`, `sets/index.json` gzip, missing set JSON 404 no-cache, `/data/build.txt` no-cache. Compression is gzip only (nginx:alpine has no brotli); the roadmap says "compressed" and DEPL-02 says "gzip/brotli", so gzip satisfies it. |
| 4 | SC3: part images load from the app's own `/img/` through a caching proxy to the Rebrickable CDN | VERIFIED | `deploy/web/nginx.conf` nested `/img/` location: extension allow-list, no `..`, GET/HEAD only, `proxy_ssl_verify on`, `proxy_cache_lock on`, 30 d inactive, 2 g cap, nosniff + sandbox CSP, `limit_req` per client via X-Forwarded-For, 403/any negative caching. Live: `/img/parts/elements/6593118.jpg` gives 200 `image/jpeg`, `x-cache-status: HIT`, `cache-control: public, max-age=2592000`, nosniff, CSP sandbox. `app/src/components/PartImage.tsx` uses `imgUrl` in production (dev stand-in only when `devImagesEnabled()`), device report confirms tiles show images after `cb8dc7d`. Cache volume `rummage_img_cache_{env}` is declared in compose. |
| 5 | SC4: every push runs lint (ESLint + Prettier, clippy + rustfmt), tests and web-export build | VERIFIED (with a note) | `.github/workflows/ci.yml` runs cargo fmt, clippy `-D warnings`, cargo test, MSRV check, ESLint, `format:check`, typecheck, Jest, `export:test`, Playwright, production `npm run export`, plus the `images` job (deploy script tests and `smoke.sh`). Latest Deploy run 46461931278 on 39a1a5d: `ci / app, msrv, images, server` all success (orchestrator notes one re-run of a flaky e2e). Locally I ran all `deploy/*.test.sh` (all `ok`; `data-tag` and `ghcr-retention` need bash, and CI invokes them via `bash`) and `cargo test --workspace --locked` (132 + 18 + CLI tests pass). Note: ci.yml triggers on `pull_request` and `workflow_call` only (main gets CI inside Deploy, per plan 04-03). A branch pushed without a PR gets no CI; this is a deliberate, plan-stated design, not a defect against any merge path. |
| 6 | SC4: a push to `main` builds the web image, pushes to GHCR and dispatches through the infra reusable workflow, no SSH/rsync from this repo | VERIFIED | `.github/workflows/deploy.yml`: ci -> `staging-web` calling `CultOfTheDeadCrow/hetzner-deployment/.github/workflows/build-and-deploy.yml@ef24b69...` (pinned) with `service: rummage-web-staging`, `BUILD_ID=${{ github.sha }}` -> `verify-staging` polling `/build.txt` for the sha then `check.sh --live`. All jobs guarded to `refs/heads/main` (WR-03 fix). Grep of `.github/workflows` and `deploy/*.sh` finds no ssh or rsync use. Deploy run 46461931278 all green. Live staging `/build.txt` = 39a1a5d73412ebacefdeddd95c70730df59c31b5 (re-checked by me). |
| 7 | SC4: `/docs/operations.md` explains deploy and log rotation | VERIFIED | `docs/operations.md` has 13 `##` sections including Deploy to staging, Promote, Rollback, Nightly data, Retention and disk, Log rotation with observed VPS facts (journald, 2.7 GB journal, 61% disk, Traefik Authorization canary 0 matches), Secrets, Backup and restore (states Phase 6 owns it), Troubleshooting. `grep -ci lego` is 0. The earlier inaccuracy about the spike DNS record is fixed (68d2061): the sentence now says the record is still to be deleted and answers 404. |
| 8 | SC5: nightly downloads dumps, runs pipeline, publishes through the same image flow; on failure the old data stays live | VERIFIED | `.github/workflows/nightly-data.yml` (cron `23 8 * * *`, main only, force input): fetch, data tag, gate, build, 15,000-set sanity floor, candidate smoke before any push, push, single-manifest assertion, dispatch to `rummage-data-staging`, wait for staging, staging alias, retention. Push and dispatch come strictly after build and smoke, so a failure leaves the old data in place. Evidence: failed runs 46429617011 and 46434264951 (the latter failed at "Staging serves it" during the Traefik provider-network incident) left staging serving the prior tag; run 46432744775 published `2026-11-30-13e82830bbb6`, which staging and production serve now (checked live). `server/pipeline/src/swap.rs` + `lib.rs:159` implement the CR-01 residual (`ensure_disjoint` refuses the `.old` and `.tmp-*` siblings), covered by unit tests. Pipeline skip-on-inconsistency is bounded by `DEFAULT_MAX_SKIPPED = 50` and surfaced in the job summary (WR-05). |
| 9 | Production is live at `rummage.infinite-sidequests.dev` as a Promote of exactly the tags staging served, never a rebuild (D-02, D-04) | VERIFIED | `.github/workflows/promote.yml` has no build step (only `imagetools inspect`/`create`), guards that staging serves the tags, deploys data first then web, moves the `production` alias only after the live check passes (CR-01 fix: `production-next` before, `production` and `production-prev` after), has a guarded rollback input. Promote run 46465713566 succeeded. Live: production serves web 39a1a5d... and data `2026-11-30-13e82830bbb6`, identical to staging, `check.sh --live` passes, `X-Robots-Tag: noindex`. |
| 10 | SORT-09: biggest pile of a 1,500-part set scrolls smoothly in Safari on the iPhone | VERIFIED (user device evidence) | I cannot re-run an iPhone. Evidence on file: `03-UAT.md` test 1 `result: pass` with staging web `cb8dc7d...` / data `2026-11-30-13e82830bbb6`; `04-05-SUMMARY.md` records `Device check: pass (SORT-09)` (iPhone 14 and iPad, installed from Home Screen, light-grays pile of 75419-1, ~285 rows). `REQUIREMENTS.md` marks SORT-09 complete. The 04-05 plan's "largest real pile" is ~285 rows rather than a 1,500-row synthetic pile; the synthetic 1,500-row case was exercised in Phase 3/2 spike work, and the user accepted this pile choice in the plan. |
| 11 | Spike torn down after staging passed the device checks; token and access grant kept (D-13, D-14, D-15) | VERIFIED | `deploy/spike/`, `.github/workflows/spike-deploy.yml`, `app/scripts/build-spike-data.mjs` are gone from this repo. Infra commit d0b1c1a (signed, on origin/main) removes `compose/rummage-spike.yml` and its entries from `.env.example`, `Makefile`, `scripts/deploy.sh`, `deploy.yml`; `check-infra.py --spike-removed` passes. `https://rummage-spike...` answers 404. `INFRA_DISPATCH_TOKEN` is still used by Deploy/Promote/Nightly (they run green) and documented as a production dependency. |
| 12 | Code review findings CR-01 and WR-01..06 are really fixed, not just marked fixed | VERIFIED | CR-01: promote.yml / data-alias.sh logic read above, `data-alias.test.sh` passes, first live Promote (46465713566) green. WR-01: `proxy_ssl_verify on` + CA bundle in nginx.conf; the live image check still passes. WR-02: `limit_req` + `set_real_ip_from`/`real_ip_header` + negative caching present. WR-03: `if: github.ref == 'refs/heads/main'` on deploy and promote jobs. WR-04..06: nightly step guards, bounded curls in `check.sh`, skip bound present in `lib.rs`. |
| 13 | GHCR retention (D-07) operating | UNCERTAIN (user-deferred) | `deploy/ghcr-retention.sh` and its test (`retention tests ok`, production never selected) exist and the nightly runs it, but `DATA_RETENTION_MODE` is unset so it is a dry run (last: keep 2, would delete 0). Counted as present, not operating; routed to human_verification item 2. |

**Score:** 12/13 truths verified in the strict sense that matters for the goal. Truth 1b (Kuma) and truth 13 (retention applying) are user-deferred and are carried as human items; I scored 1b under truth 1 as not met, which is why the count above is 12/13 (truth 13 counted as present, mode choice recorded). `behavior_unverified: 0`.

### Deferred Items

None are deferred to a later roadmap phase except the two the roadmap already assigns to Phase 6 (see Requirements Coverage).

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `deploy/web/Dockerfile`, `deploy/web/nginx.conf` | SPA, cache rules, `/data/` guard, `/img/` proxy | VERIFIED | Present, substantive, serving live (checked) |
| `deploy/data/Dockerfile`, `deploy/data/nginx.conf` | data cache rules, `build.txt` | VERIFIED | Live `/data/build.txt` serves the data tag |
| `deploy/check.sh`, `deploy/smoke.sh`, `deploy/dispatch.sh` (+ test) | live and container checks, dispatch | VERIFIED | `check.sh --live` run by me on both hosts; dispatch test `dispatch tests ok` |
| `deploy/data-tag.sh`, `deploy/data-alias.sh`, `deploy/ghcr-retention.sh` (+ tests) | tag, alias, retention | VERIFIED | All three tests pass under bash |
| `deploy/check-infra.py` | offline infra verifier | VERIFIED | `infra ok` with `--spike-removed` |
| `.github/workflows/{ci,deploy,promote,nightly-data}.yml` | CI, deploy, promote, nightly | VERIFIED | Read in full, all have green runs |
| `~/Coding/hetzner-deployment/compose/rummage.yml` | four services | VERIFIED | Read in full, pushed to origin/main |
| `docs/operations.md` | runbook | VERIFIED | Sections and observed VPS facts present |
| `server/pipeline/src/swap.rs` | `ensure_disjoint` refuses `.old`/`.tmp-` siblings | VERIFIED | Tests at lines ~419-442, wired in `lib.rs:159` |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| `smoke.sh` | `check.sh` | container mode with both container names | WIRED | CI `images` job green |
| `ci.yml` | `smoke.sh` and `deploy/*.test.sh` | images job | WIRED | lines 121-127 |
| `deploy.yml` | `ci.yml` | `jobs.ci.uses` | WIRED | |
| `deploy.yml` | `check.sh --live` | `verify-staging` with `--build-id "$GITHUB_SHA"` | WIRED | |
| `promote.yml` | `dispatch.sh`, `data-alias.sh`, `check.sh` | steps | WIRED | |
| `nightly-data.yml` | `data-tag.sh`, `dispatch.sh`, `ghcr-retention.sh` | steps | WIRED | |
| `lib.rs` | `swap::ensure_disjoint` | `build` | WIRED | line 159 |
| `check-infra.py` | infra `scripts/deploy.sh` `find_tag_var` | extraction | WIRED | `infra ok` |
| `rummage.yml` | `edge.yml` | `edge` network, `letsencrypt` resolver | WIRED | Live certificates issued, HTTPS works |
| `web nginx /img/` | Rebrickable CDN | `proxy_pass https://cdn.rebrickable.com/media/$img_path` | WIRED | Live image 200 HIT |

### Data-Flow Trace (Level 4)

| Artifact | Data | Source | Real data | Status |
|----------|------|--------|-----------|--------|
| `PartImage` | `imgUrl` | catalog JSON from `/data/v1/sets/*.json` -> same-origin `/img/` | Yes, live image fetched and cached | FLOWING |
| Staging/production `/data/v1/` | set files | pipeline output of the nightly, 15,000+ floor | Yes, `check.sh` fetches set `6675226-1` | FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Staging live | `sh deploy/check.sh --live --web https://rummage-staging... --data https://rummage-staging...` | `rummage checks ok` (all PASS) | PASS |
| Production live | same against `https://rummage...` | `rummage checks ok` | PASS |
| Same bytes on both | `curl /build.txt`, `/data/build.txt` on both | both `39a1a5d7...` and `2026-11-30-13e82830bbb6` | PASS |
| Infra wiring | `python3 -I deploy/check-infra.py --spike-removed` | `infra ok` | PASS |
| Deploy script tests | `bash deploy/*.test.sh` | all `ok` | PASS |
| Server tests | `cargo test --workspace --locked` | all passing | PASS |
| HTTP redirects to HTTPS | `curl -sI http://rummage-staging...` | 308 to https | PASS |

### Probe Execution

No `probe-*.sh` scripts are declared by this phase. SKIPPED.

### Requirements Coverage

Requirement IDs declared across the six PLANs: DEPL-01..08 and SORT-09. All are present in `REQUIREMENTS.md`; none is orphaned (the traceability table maps DEPL-01..08 to Phase 4 and SORT-09 to Phase 3, closed here).

| Requirement | Source Plans | Status | Evidence |
|-------------|--------------|--------|----------|
| DEPL-01 | 04-02, 04-06 | SATISFIED | Truth 1a; no second edge proxy; one new stack file |
| DEPL-02 | 04-01 | SATISFIED | Truths 2, 3 |
| DEPL-03 | 04-01, 04-05 | SATISFIED | Truth 4 |
| DEPL-04 | 04-02, 04-05, 04-06 | PARTIAL | HTTPS staging subdomain and separate routers live; Kuma monitor missing (user-deferred). REQUIREMENTS.md correctly leaves it unchecked. |
| DEPL-05 | 04-01, 04-03 | SATISFIED | Truth 5. REQUIREMENTS.md now shows `[x]` and traceability `Complete` (68d2061, re-checked). |
| DEPL-06 | 04-04, 04-05 | SATISFIED | Truth 8 |
| DEPL-07 | 04-03, 04-05, 04-06 | PARTIAL (as planned) | Push to main builds the web image, pushes to GHCR, dispatches via the reusable workflow, no SSH/rsync. The sync image is Phase 6. |
| DEPL-08 | 04-05, 04-06 | PARTIAL (as planned) | `operations.md` covers deploy and log rotation with observed VPS facts. Backup restore is Phase 6. |
| SORT-09 | 04-05, 04-06 | SATISFIED | Truth 10; `03-UAT.md` test 1 pass, REQUIREMENTS.md `[x]` |

### Prohibitions

| Prohibition | Tier | Disposition |
|-------------|------|-------------|
| No bulk/pre-warm/crawl of Rebrickable images (D-11) | judgment | NON-AUTHORITATIVE verdict: holds. Pipeline `fetch.rs` downloads only dump files, nightly fetches dumps once, `check.sh` touches one image. `unverified-prohibition: human review recommended` |
| No trademark in image/service/router/host names | test | Holds. `check-infra.py` asserts it for the compose file; my grep of `deploy/`, workflows, compose finds no occurrence. |
| No push or commit in hetzner-deployment on the user's behalf; no edit to edge stack (D-15) | judgment | NON-AUTHORITATIVE verdict: holds. Infra commits are signed by the user (`G`); the `edge.yml` change `dbe5797` was user-chosen and user-signed. `unverified-prohibition: human review recommended` |
| No rebuild of any image for production (D-02) | test | Holds by reading `promote.yml` (no build step). **No wired test enforces it**, so under the fail-closed rule it is flagged `unverified-prohibition`, not green. |
| No download of images in nightly/pipeline (D-11) | test | Holds by code reading. No dedicated test exists; flagged `unverified-prohibition`. |
| Never delete the GHCR data version production/staging runs | test | Enforced: `ghcr-retention.test.sh` passes (guard aborts the run). |
| Never delete the dispatch token or Actions grant (D-14) | judgment | Holds: Deploy, Promote and Nightly all use the token and succeed. `unverified-prohibition: human review recommended` |
| No push of main without go-ahead (04-05) | judgment | Holds per 04-05-SUMMARY (user pushed on request). Cannot be proved from the repo. `unverified-prohibition: human review recommended` |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| (phase files) | - | TBD/FIXME/XXX debt markers | none found | I grepped the deploy scripts, workflows and nginx configs; no unreferenced debt markers. |
| `docs/operations.md` | ~250 | Spike DNS wording | resolved | Now reads "its DNS record (`rummage-spike`) is still to be deleted (it answers 404 since the teardown)", which matches reality (re-verified after 68d2061). |
| `.planning/REQUIREMENTS.md` | 57, 165 | DEPL-05 tracking | resolved | Ticked `[x]` and `Complete`; matches the verified implementation. |
| `.github/workflows/ci.yml` | 8-10 | Runs on `pull_request` and `workflow_call` only | INFO | A push to a non-PR branch is not tested; by design (plan 04-03), main is covered through Deploy. |
| `app` add-set screen | n/a | Add-set field inside the iOS status-bar blur band on the installed iPhone app | INFO | Known open cosmetic defect from 04-UI-REVIEW (17/24, no pillar at 1, no blocker). Candidate for `/gsd-quick` or Phase 5. |

### Human Verification Required

See the `human_verification` list in the frontmatter:

1. Create the four Uptime Kuma monitors (closes DEPL-04).
2. Decide `DATA_RETENTION_MODE` (dry-run stays until set).
3. Remove the spike leftovers (DNS A record, GHCR package, device data and icon).
4. Observe a real nightly "nothing to publish" skip.

### Gaps Summary

No gaps. Every must-have that can be checked from the repo, the live hosts and the CI history is verified, and
every deviation from the plans (pipeline skip-on-inconsistency superseding Phase 1 decision A4, the Traefik
`--providers.docker.network` fix in infra `dbe5797`, production `PartImage` loading `/img/`, the review fixes
`d6e509c..39a1a5d`) is user-approved and visible in code. The open items are user-owned deferrals. The two
earlier warnings (DEPL-05 tracking, spike DNS sentence) were fixed in 68d2061 and re-verified.

---

_Verified: 2026-11-30T17:05:00Z_
_Verifier: Claude (gsd-verifier)_
