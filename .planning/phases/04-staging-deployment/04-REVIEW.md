---
phase: 04-staging-deployment
reviewed: 2026-11-30T00:00:00Z
depth: standard
files_reviewed: 30
files_reviewed_list:
  - .github/workflows/ci.yml
  - .github/workflows/deploy.yml
  - .github/workflows/nightly-data.yml
  - .github/workflows/promote.yml
  - app/package.json
  - app/scripts/__tests__/data-middleware.test.js
  - app/scripts/data-dir.js
  - app/src/components/PartImage.tsx
  - app/src/components/__tests__/stepper.test.tsx
  - app/src/sorting/devImages.ts
  - app/src/spike/syntheticSet.ts
  - deploy/check-infra.py
  - deploy/check.sh
  - deploy/data-tag.sh
  - deploy/data-tag.test.sh
  - deploy/data/Dockerfile
  - deploy/data/nginx.conf
  - deploy/dispatch.sh
  - deploy/dispatch.test.sh
  - deploy/ghcr-retention.sh
  - deploy/ghcr-retention.test.sh
  - deploy/smoke.sh
  - deploy/web/Dockerfile
  - deploy/web/nginx.conf
  - docs/operations.md
  - server/pipeline/src/inventory.rs
  - server/pipeline/src/lib.rs
  - server/pipeline/src/swap.rs
  - server/pipeline/tests/build_cli.rs
  - server/pipeline/tests/sets_cli.rs
findings:
  critical: 1
  warning: 6
  info: 5
  total: 12
  necessity: 0
status: issues_found
---

# Phase 4: Code Review Report

**Reviewed:** 2026-11-30
**Depth:** standard
**Files Reviewed:** 30
**Status:** issues_found

## Summary

All four workflows pin third-party actions to commit SHAs, use `persist-credentials: false`, and pass user inputs to the shell only through `env:`. `dispatch.sh` keeps the token out of argv and validates both arguments. The `/img/` location is not an open relay or an SSRF vector: the host is fixed, the path is restricted to an image-extension allow-list, `..` is rejected, and the query string is neither forwarded nor part of the cache key. The `Authorization` header is not logged by either nginx config. The retention script's `select`/`guard_protected` logic is correct for the case it models (never selects a `production` or `staging` tagged version, newest-first by `created_at`).

The significant problems are around what the retention script is allowed to trust. The `production` alias does not reliably track what production actually runs, so switching `DATA_RETENTION_MODE` to `apply` can delete an irreplaceable data image. The rest is mostly hardening: no upstream TLS verification on the `/img/` proxy, no abuse limits on it, `Deploy` and `Promote` runnable from any branch, a masked failure in `data-tag.sh | tee`, and the new skip-on-inconsistency pipeline paths that depend on a loose absolute floor and are not surfaced anywhere.

The necessity rubric was read; no necessity findings were raised.

## Critical Issues

### CR-01: The `production` alias does not reliably track what production runs, so retention in `apply` mode can delete the running data image

**Status:** fixed in d6e509c. Promote sets `production-next` before the dispatch and moves `production` (old version becomes `production-prev`) only after the live check passes; retention protects all four aliases; Promote has a guarded `rollback` input (data tag must equal `production-prev`, web tag must exist in GHCR); `deploy/data-alias.sh` and its test, the retention test and `docs/operations.md` are updated. Requires human verification of the first live Promote (logic and registry behaviour are tested only against a fake `docker`).

**File:** `.github/workflows/promote.yml:92-104` and `docs/operations.md:112-118`
**Issue:** Retention protects only versions tagged `production` or `staging` plus the 7 newest (`deploy/ghcr-retention.sh:29-35`). Two paths leave the real production image unprotected, and the data cannot be rebuilt (`ghcr-retention.sh:13-14`).

1. Promote moves the `rummage-data:production` alias (line 94) before it dispatches and verifies the deploy (lines 103-104). If the dispatch fails or the 900 s wait times out, production still runs the old data tag but the alias has already left it. The old version is now untagged. Production normally trails staging by more than 7 nightly versions, so it is not in the "7 newest" set either. The next nightly with `DATA_RETENTION_MODE=apply` deletes it, and a rollback to it is then impossible.
2. The documented rollback (docs line 117) says to roll production back through the infra repo's Deploy workflow and then "run a Promote with the same tag to bring it back in step". Promote's guard (lines 73-75) requires staging to serve exactly that tag, and staging's data is overwritten by the next nightly (docs line 85 area). For any older tag the guard fails, so the alias can never be brought back in step. The rolled-back version runs unprotected and the alias protects a newer version that is not running.

This is latent only because the repo variable is currently unset (dry-run). It must be fixed before `apply` is turned on.
**Fix:** Make the alias follow reality, not intent:
- Keep the old `production` alias until production verifies. Introduce a second protected tag (for example `production-prev` or `production-next`) that Promote sets before the dispatch, and have `select_ids`/`guard_protected` treat `production`, `production-next` and `staging` as protected. Move `production` only after `check.sh --live --data ... --wait 900` passes, and drop `production-next` afterwards.
- Add a documented, guarded way to set the `production` alias for a rollback (a `workflow_dispatch` input `rollback: true` that skips the "staging serves this tag" guard for the data tag only after confirming the tag exists in GHCR). Update `docs/operations.md` Rollback accordingly.
- Until then, state in `ghcr-retention.sh` and the operations doc that `apply` must not be enabled.

## Warnings

### WR-01: `/img/` proxy does not verify the upstream TLS certificate and resolves over plain DNS

**Status:** fixed in 9b54e44. `proxy_ssl_verify on` with the system CA bundle, nosniff and a sandboxed CSP on `/img/`; the live check asserts both headers. Verified locally that the proxy still fetches a real image over verified TLS.

**File:** `deploy/web/nginx.conf:71-78`
**Issue:** nginx's `proxy_ssl_verify` defaults to `off`. Combined with `resolver 1.1.1.1 9.9.9.9` (unauthenticated UDP DNS), anyone on the path between the VPS and the resolver or the CDN can answer the image fetch with arbitrary bytes, and because of `proxy_cache_valid 200 30d` the forged response is then cached and served from the first-party origin for 30 days. The upstream `Content-Type` is passed through unchanged, so a forged `text/html` response at `/img/x.jpg` would execute as same-origin HTML on staging and production (the Traefik `nosniff` header does not stop a declared HTML type). `proxy_ssl_server_name on` only sets SNI; it does not verify.
**Fix:** The nginx:alpine image ships the CA bundle (checked: `/etc/ssl/certs/ca-certificates.crt` exists in `nginx:alpine` 1.29.6). Add inside the nested location:
```nginx
proxy_ssl_verify on;
proxy_ssl_verify_depth 3;
proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
```
and consider constraining the response type so a compromised upstream cannot serve markup: `proxy_hide_header Content-Type;` plus a `types`-based `default_type` is awkward for four extensions, so alternatively add `add_header Content-Security-Policy "default-src 'none'; sandbox" always;` to the nested location. Add a live check that `/img/...` still returns 200 after enabling verification (the resolver comment in Troubleshooting already shows the proxy can fail silently as 502).

### WR-02: `/img/` has no rate or abuse limit and amplifies unauthenticated requests to the Rebrickable CDN

**Status:** fixed in 6a2109d. `limit_req` 20 r/s, burst 400, keyed on the client address from `X-Forwarded-For` (trusted from the private Docker ranges, not recursive); 403 cached 10 minutes, other upstream errors 1 minute. Verified locally: a 700-request burst gets about 400 through, the rest 429.

**File:** `deploy/web/nginx.conf:28`, `deploy/web/nginx.conf:65-104`
**Issue:** Any anonymous client can request unlimited distinct paths matching the allow-list. Each miss triggers an upstream request from the VPS to `cdn.rebrickable.com`. Only `200` (30 d) and `404` (10 m) are cached (lines 94-95), so a CDN that answers `403` or `5xx` for non-existent keys is hit again on every request. Cached `404`s also consume `keys_zone` entries (10 MB, roughly 80k keys); an attacker can walk random names and evict the real image entries (`inactive=30d` does not protect against LRU eviction under zone pressure). The result is a degraded app, a possible block of the VPS IP by the CDN (which would break every image), and a free hotlink relay. The project constraint asks for rate limiting on the unauthenticated surface and for checking that proxying is allowed; none exists here.
**Fix:** Add a per-client limit and cache non-200 outcomes:
```nginx
# http level (top of the file)
limit_req_zone $binary_remote_addr zone=rummage_img_rl:10m rate=30r/s;
limit_req_status 429;
# nested location
limit_req zone=rummage_img_rl burst=60 nodelay;
proxy_cache_valid 403 10m;
proxy_cache_valid any 1m;
```
Note that `$remote_addr` behind Traefik is Traefik's address unless real-IP is configured; use `set_real_ip_from` with Traefik's network and `real_ip_header X-Forwarded-For`, otherwise the limit applies to everyone at once.

### WR-03: `Deploy` and `Promote` can be run from any branch

**Status:** fixed in 34abb2c. `ci`, `staging-web`, `verify-staging` and `promote` only run on `refs/heads/main`. The GitHub Environment suggestion was not applied (a settings change outside the repo).

**File:** `.github/workflows/deploy.yml:19-22`, `.github/workflows/promote.yml:15-16`
**Issue:** `workflow_dispatch` runs the workflow definition and the scripts of whichever ref is selected. Deploy has no `github.ref == 'refs/heads/main'` guard (the nightly workflow has one at `nightly-data.yml:48`). "Run workflow" on a feature branch builds and ships that branch's web image to staging with `INFRA_DISPATCH_TOKEN`, and staging then satisfies Promote's "staging serves this tag" guard for a commit that never reached main. Promote itself runs on the selected ref with `packages: write` and the dispatch token, so a branch version of `promote.yml` or `deploy/dispatch.sh` runs with production credentials. Write access to the repo already implies this power, but the guard is free and the workflows already claim "production changes only through Promote".
**Fix:** Add `if: github.ref == 'refs/heads/main'` to `ci`, `staging-web`, `verify-staging` (or just gate the first job and chain `needs`) and to the `promote` job. Better, bind the production side to a GitHub Environment `production` with required reviewers and a branch restriction to `main`, and put `INFRA_DISPATCH_TOKEN` there.

### WR-04: `data-tag.sh | tee` hides a failure of the tag step

**Status:** fixed in 8db2a4f. The step writes to a file, fails when `data-tag.sh` fails, and checks all four outputs are non-empty before appending them to `$GITHUB_OUTPUT`.

**File:** `.github/workflows/nightly-data.yml:70-72`
**Issue:** The step has no `shell:` key, so GitHub runs it as `bash -e {0}` without `pipefail`. If `data-tag.sh` exits non-zero (missing `DATA_VERSION`, no CSVs, `git rev-parse` failure), `tee -a "$GITHUB_OUTPUT"` still exits 0 and the step passes with empty outputs. Downstream, `HASH12` is empty so the Gate computes `${served%-}`, which never matches, and sets `publish=true`; the pipeline then builds the whole dataset. It fails in "Sanity floor" only because `DATA_VERSION` is empty and cannot equal `meta.json`'s value, with a misleading error (`meta.json dataVersion 2026-11-30 is not `). The workflow is fail-closed here only by accident.
**Fix:**
```yaml
      - name: Data tag
        id: tag
        shell: bash
        run: |
          set -o pipefail
          sh deploy/data-tag.sh dumps | tee -a "$GITHUB_OUTPUT"
```
or write to a file first (`sh deploy/data-tag.sh dumps > "$RUNNER_TEMP/tag.out"` then `cat ... >> "$GITHUB_OUTPUT"`), and fail the Gate early when `HASH12` or `TAG` is empty.

### WR-05: Skip-on-inconsistency is fail-open and invisible; the 15,000 floor is an absolute number

**Status:** fixed in 17ff609 (partly, as agreed). Skip policy kept; the build now fails before swapping in above `DEFAULT_MAX_SKIPPED` = 50 (`--max-skipped`), prints `skipped sets: N`, the nightly lists skipped sets in the job summary and run summary, and the UnknownColour arm, the budget and a clean build have tests. The comparison against the set count staging serves was not implemented; the 15,000 floor stays.

**File:** `server/pipeline/src/lib.rs:237-254`, `server/pipeline/src/inventory.rs:185-204`, `.github/workflows/nightly-data.yml:95-107`
**Issue:** `UnknownPart`, `UnknownColour` and `DanglingInventory` now turn into `warning: skipped: ...` on stderr and exit 0. Consequences:
- The only guard against a bad dump is the fixed floor of 15,000 listed sets and set files. The sanity step compares `listed` against `files`, but both come from the same build and fall together, so the second check adds nothing. Anything between the floor and the real total (which is well above 15,000 for Rebrickable) is published silently. Dropping a thousand popular sets overnight passes.
- A permanent upstream defect (for example a retired part that never appears in `parts.csv`) skips those sets every night forever; the only trace is a line in the pipeline log. Nothing counts the skips, writes them to `$GITHUB_STEP_SUMMARY`, or raises a `::warning::`.
- A skipped set also disappears from staging's `sets/index.json` for the day; a client that polls `meta.json` (Phase 8) will see sets vanish.
- The `UnknownColour` arm has no test anywhere in `server/pipeline` (only `UnknownPart` and the dangling minifig are covered in `build_cli.rs` / `sets_cli.rs`).
**Fix:** Keep the tolerance but bound and report it.
- Have `build` print a final summary line (`skipped N sets`) and expose the count (for example in `BuildReport` and as the last stderr line).
- In the nightly, capture it and fail above a small budget, and compare against what staging serves instead of a constant, for example fail if `listed < 0.98 * served_listed` where `served_listed=$(curl -fsS "$STAGING_URL/data/v1/sets/index.json" | jq length)` (fall back to the 15,000 floor on first run).
- Write the skipped set numbers to the job summary so a persistent skip is noticed.
- Add a `build_cli.rs` test for a set whose inventory names an unknown colour id.

### WR-06: `check.sh` network calls have no timeout; a stalled connection outlives its `--wait` budget

**Status:** fixed in 1b49f76. `--connect-timeout 5 --max-time 30` on all three curl calls; the `wait_for` attempt is also capped by the remaining `--wait` budget.

**File:** `deploy/check.sh:67`, `deploy/check.sh:127`, `deploy/check.sh:152`
**Issue:** `fetch`, `wait_for` and the canary requests call `curl` without `--connect-timeout` or `--max-time`. During a deploy the host can accept a TCP connection and then stall (Traefik routing to a container that is starting). The deadline check in `wait_for` (line 135) only runs after the `curl` returns, so one hung request keeps the job alive until the job's `timeout-minutes` kills it, instead of failing at `--wait 900` with a useful message. The same applies to the guard steps in Promote that run with `WAIT=0`.
**Fix:** add `--connect-timeout 5 --max-time 30` to all three `curl` invocations (and to the `wait_for` one a per-attempt `--max-time` smaller than the remaining budget).

## Info

### IN-01: `Deploy` "Run workflow" rebuild cannot be verified by `verify-staging`

**File:** `.github/workflows/deploy.yml:56-68`, `docs/operations.md:101-104`
**Issue:** A manual re-run to pick up a fresh nginx base keeps the same commit SHA. `check.sh --wait` succeeds immediately because staging already serves that SHA at `/build.txt`, before the new image has been pulled. The statement "a green Deploy run means staging serves this commit" stays true, but it no longer means the rebuilt image is running.
**Fix:** Document the limitation, or add the image digest to `/build.txt` (for example an extra second line from a build arg) and have the live check compare it with the digest the infra workflow reports.

### IN-02: Nightly pushes `:latest` before staging has proven the data

**File:** `.github/workflows/nightly-data.yml:156-170`
**Issue:** The header says "nothing is pushed or dispatched before the build, the sanity floor and the container checks have passed", which holds. But a failure after the push (single-manifest check, dispatch, or the 900 s staging wait) leaves `rummage-data:latest` pointing at unverified data. `check-infra.py:74` pins the compose image to `:latest`, so a VPS recreate that falls back to the default tag would serve it.
**Fix:** Push only the dated tag, and move `latest` together with `staging` in the step at line 198-202.

### IN-03: Long client cache on a CDN redirect, and 7-day cache on data files

**File:** `deploy/web/nginx.conf:99-102`, `deploy/data/nginx.conf:27-33`
**Issue:** `add_header Cache-Control "public, max-age=2592000"` without `always` still applies to `301`/`302` responses, so a CDN redirect (for example when a path is moved) is cached by browsers for 30 days. Separately, `meta.json` is cached 300 s but the set files and `index.json` for 7 days, so a client that sees a new `dataVersion` can be handed old set files from its HTTP cache. The doc already records the Phase 8 bypass requirement.
**Fix:** `proxy_intercept_errors`-style handling is not needed; set `proxy_redirect off;` and answer upstream 3xx with a plain 404 via `error_page`. For the data files use a versioned query or filename in Phase 8, or `no-cache` plus ETag for `index.json`.

### IN-04: `PartImage` does not reset its load state when the image URL changes

**File:** `app/src/components/PartImage.tsx:24-26`
**Issue:** `state` is initialised once. If the same mounted tile later receives a different `imgUrl` (after a Phase 8 data refresh) a prior `failed` keeps the new image hidden forever, and a prior `loaded` hides the placeholder while the new image loads, leaving an empty area. Today tiles are keyed per part so it cannot happen yet.
**Fix:** reset on change, for example `key={uri}` on the `Image` plus `useEffect(() => setState('loading'), [uri])`, or key the `PartImage` by `imgUrl` in `PartTile`.

### IN-05: Concurrent deploys from different workflows still race on the VPS `.env`

**File:** `.github/workflows/promote.yml:30-33`, `docs/operations.md:232-233`
**Issue:** The header comment claims one deploy at a time so the server never edits its `.env` twice at once, but the concurrency groups `deploy-staging`, `data-publish` and `deploy-production` are independent, so Deploy, Nightly and Promote can dispatch at the same moment. The operations doc admits the race ("Re-run the deploy that lost"). A lost dispatch is detected only by the later `--wait` timing out.
**Fix:** Either serialise all dispatches behind one shared group name (for example `rummage-dispatch`, `cancel-in-progress: false`) around the dispatch+wait steps, or soften the Promote comment to say it only serialises Promote runs.

---

_Reviewed: 2026-11-30_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
