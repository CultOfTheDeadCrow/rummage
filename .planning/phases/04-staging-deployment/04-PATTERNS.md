# Phase 4: Staging Deployment - Pattern Map

**Mapped:** 2026-11-30
**Files analyzed:** 24 (new/modified/removed, two repos)
**Analogs found:** 21 / 24

Note: 04-RESEARCH.md already holds tested nginx, compose and workflow bodies (Patterns 1-5). This map points each file at its real analog and gives the excerpts to copy, plus the deltas the research mandates. Where RESEARCH has a tested body, copy that body, not the analog's differing parts (for example the spike's `always` on immutable caches is WRONG for Phase 4, Pitfall 1). All analog paths below are git-tracked (checked `git ls-files` on the rummage side; infra files are tracked in `hetzner-deployment`).

## File Classification

### Rummage repo (`/home/reset/Coding/rummage`)

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `deploy/web/Dockerfile` | config (image) | batch (build) | `deploy/spike/Dockerfile` | exact |
| `deploy/web/nginx.conf` | config (nginx) | request-response + proxy cache | `deploy/spike/nginx.conf` | role-match (rewrite per RESEARCH Pattern 2) |
| `deploy/data/Dockerfile` | config (image) | file-I/O (static) | `deploy/spike/Dockerfile` (last stage) | role-match |
| `deploy/data/nginx.conf` | config (nginx) | request-response (static) | `deploy/spike/nginx.conf` `/data/v1/` block | role-match |
| `deploy/check.sh` | test (smoke script) | request-response | `deploy/spike/check-headers.sh` | exact (extend) |
| `.github/workflows/ci.yml` (edit) | config (CI) | batch | itself | exact |
| `.github/workflows/deploy.yml` (push main) | config (CI) | event-driven | `.github/workflows/spike-deploy.yml` | exact |
| `.github/workflows/promote.yml` | config (CI) | event-driven | `spike-deploy.yml` + infra `build-and-deploy.yml:73-78` (dispatch step) | role-match |
| `.github/workflows/nightly-data.yml` | config (CI) | batch | `ci.yml` `server` job (Rust setup) + `spike-deploy.yml` (perms/concurrency) | partial |
| `.github/actions/dispatch-deploy/action.yml` | utility (composite action) | request-response | infra `build-and-deploy.yml:73-78` | role-match |
| `app/package.json` (add `format:check`) | config | n/a | existing `lint`/`export:test` scripts | exact |
| `server/pipeline/src/swap.rs` (CR-01 fix, optional) | service | file-I/O | itself plus its tests | exact |
| `docs/operations.md` | doc | n/a | `deploy/spike/README.md` | role-match |
| `deploy/spike/README.md` (edit teardown list, then delete dir) | doc | n/a | itself | exact |
| Teardown: `deploy/spike/**`, `spike-deploy.yml` | removal | n/a | n/a | n/a |

### Infra repo (`/home/reset/Coding/hetzner-deployment`, local staged/signed commits only, never push)

| File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `compose/rummage.yml` | config (compose) | request-response | `compose/rummage-spike.yml` + `compose/flatmate.yml` (two networks, priority, path routers) | exact |
| `scripts/deploy.sh` (`STACK_FILES`, line 52) | config | n/a | existing line | exact |
| `Makefile` (`STACK`, line 11) | config | n/a | existing line | exact |
| `.env.example` | config | n/a | lines 35-38 spike block | exact |
| `.github/workflows/deploy.yml` (options list, lines 15-24) | config | n/a | `- rummage-spike` entry | exact |
| `scripts/prune-images.sh` (one label-scoped line) | utility | batch | itself (line 6) | exact |
| `docs/MONITORING.md` rows | doc | n/a | existing rows | role-match |
| `secrets/rummage_*.txt.example` | config | n/a | none needed (no secrets this phase) | no-analog / skip |

## Pattern Assignments

### `deploy/web/Dockerfile` (image, batch)

**Analog:** `deploy/spike/Dockerfile` (lines 1-59)

```dockerfile
FROM docker.io/library/node:22-alpine AS build
WORKDIR /src/app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
ARG BUILD_ID=dev
ENV CI=1 EXPO_PUBLIC_BUILD_ID=$BUILD_ID EXPO_PUBLIC_SPIKE=1     # DROP EXPO_PUBLIC_SPIKE
# metro.config.js resolves a data directory even for `expo export` ...
RUN mkdir -p /tmp/no-data && RUMMAGE_DATA_DIR=/tmp/no-data npx expo export --platform web

FROM docker.io/library/nginx:alpine
COPY deploy/spike/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/spike/headers.conf /etc/nginx/headers.conf         # DROP (headers move to Traefik)
COPY --from=build /src/app/dist /usr/share/nginx/html
ARG DATA_DIR=deploy/spike/data/v1                               # DROP (data is its own image)
COPY ${DATA_DIR} /usr/share/nginx/html/data/v1
```
Deltas (RESEARCH Pattern 3): no `EXPO_PUBLIC_SPIKE`, write `dist/build.txt` from `BUILD_ID`, `rm -f dist/metadata.json`, add `LABEL org.opencontainers.image.source=...` so GHCR links the package. Build context stays repo root; `.dockerignore` stays.

### `deploy/web/nginx.conf` (nginx, request-response + proxy)

**Analog:** `deploy/spike/nginx.conf`. Keep from it: the `types {}` block (lines 68-72, spike also has `mjs`; research drops it, keep `ttf` + `webmanifest`), `gzip`/`gzip_min_length 1024`/`server_tokens off` (74-77), `location = /index.html` and `= /manifest.webmanifest` no-cache with `always` (87-95), SPA fallback `try_files $uri /index.html` (133-137), `@data_missing` JSON 404 idea (118-122).
Drop: `map $arg_coi`, every `include /etc/nginx/headers.conf`, `rewrite ^ /index.html last`, and `always` on the immutable locations (lines 98-106; copy without `always`).
```nginx
# spike lines 97-101 (change: no `always`)
location /_expo/static/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
```
Add per RESEARCH Pattern 2: `log_format rummage` and `access_log` in the `server` block, `proxy_cache_path`, nested `/img/` regex location with `limit_except` inside it, `resolver`, variable `proxy_pass`, `/data/` JSON 404, `build.txt` no-cache. COOP/COEP/nosniff/noindex come from Traefik labels, not nginx.

### `deploy/data/Dockerfile` and `deploy/data/nginx.conf` (static data)

**Analog:** spike `nginx.conf` lines 108-122 (the `/data/v1/` block: `try_files $uri =404; error_page 404 @data_missing;` plus JSON 404) and Dockerfile lines 58-59 (`COPY ... /usr/share/nginx/html/data/v1`). Use RESEARCH Pattern 2 (data nginx) and Pattern 3 (data Dockerfile) bodies. Delta from spike: `meta.json` `max-age=300`, set files `max-age=604800` (spike used 3600 for everything), `/data/build.txt`. Build context is an assembled temp dir (`.dockerignore` excludes `out`).

### `deploy/check.sh` (smoke test, request-response)

**Analog:** `deploy/spike/check-headers.sh`. Copy the whole helper skeleton unchanged:
- `fail()`, `fetch <name> <path> [curl args]` (lines 160-170; headers to `$TMP/h`, status in `$STATUS`), `header()`, `expect_status`, `expect_header`, `expect_no_header`, `pass` (lines 155-203), `mktemp -d` + `trap` (152-153).
- Bundle discovery: `JS=$(grep -o '/_expo/static/js/web/[^"]*\.js' "$TMP/root.html" | head -n 1)` (line 257).
- Gzip check: `fetch ... -H 'Accept-Encoding: gzip'` + `expect_header content-encoding gzip` (244-247).
- Data 404 not HTML: `grep -qi '<html'` (238-240).
Changes: replace single `BASE` arg with `--web/--data` (container mode) and `--live [--staging]`; drop the `?coi=off` checks (221-226); `expect_coi` only in `--live`; `x-robots-tag noindex` now asserted for BOTH environments (user resolution Q4); add the Pitfall 1 check (404 for missing hashed bundle has NO `cache-control`), `/img/` rejects (POST 403, `.html` 404), canary log grep. Final line like `echo "spike headers ok"` becomes e.g. `echo "rummage checks ok"`. Keep POSIX `sh` (`sh -n deploy/check.sh` is a sampling command).

### `.github/workflows/ci.yml` (edit)

**Analog:** itself. Excerpts to keep the conventions (SHA-pinned actions with version comment, `persist-credentials: false`, `timeout-minutes: 20`, `permissions: contents: read`):
```yaml
on:
  push:
    branches: [main]      # REMOVE; replace with `workflow_call:` (keep pull_request)
  pull_request:
```
(lines 7-10). `concurrency` group at lines 18-20 uses `github.ref`; check it still behaves under `workflow_call` (called workflow's `github.workflow` is the caller's). Add to the `app` job after `Lint` (line 82-83): `- name: Format  run: npm run format:check`, and a production `npm run export` step after Playwright (line 90-93 area) so Playwright's `dist/` stays the test build. Add `images` job modelled on the `server` job header (lines 23-29) building web + data (fixture `server/pipeline/tests/fixtures/expected`) and running `deploy/check.sh`. Last-job artifact pattern at lines 94-100.

### `.github/workflows/deploy.yml` (push main to staging)

**Analog:** `.github/workflows/spike-deploy.yml` (whole file). Copy:
```yaml
permissions:
  contents: read
concurrency:
  group: spike-deploy          # rename deploy-staging
  cancel-in-progress: false
jobs:
  deploy:
    permissions:
      contents: read
      packages: write
    uses: CultOfTheDeadCrow/hetzner-deployment/.github/workflows/build-and-deploy.yml@ef24b69456a80d2a8d7ec1657da3fd4ec64f64cd
    with:
      image: ghcr.io/cultofthedeadcrow/rummage-spike    # rummage-web
      context: .
      dockerfile: deploy/spike/Dockerfile               # deploy/web/Dockerfile
      service: rummage-spike                            # rummage-web-staging
      build-args: BUILD_ID=${{ github.sha }}
    secrets:
      INFRA_DISPATCH_TOKEN: ${{ secrets.INFRA_DISPATCH_TOKEN }}
```
Deltas: `on: push: branches: [main]`; add `ci` job `uses: ./.github/workflows/ci.yml` and `needs: ci`; add `verify-staging` job polling `/build.txt`. Note `build-args: BUILD_ID=${{ github.sha }}` is the full sha while the dispatched tag is `sha-<short>`; compare with a prefix match in the poll and in promote's guard.

### `.github/actions/dispatch-deploy/action.yml` and `promote.yml` (dispatch without build)

**Analog:** infra `.github/workflows/build-and-deploy.yml` lines 73-78 (the real dispatch call):
```bash
curl -sf -X POST \
  -H "Authorization: token ${{ secrets.INFRA_DISPATCH_TOKEN }}" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/CultOfTheDeadCrow/hetzner-deployment/dispatches \
  -d "{\"event_type\":\"deploy\",\"client_payload\":{\"service\":\"...\",\"tag\":\"sha-...\"}}"
```
Copy endpoint/headers/payload exactly, but use the RESEARCH "Dispatch (composite action step)" body (token and inputs via `env:`, `jq -nc --arg`, regexes `^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$` / `^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$` which mirror infra `deploy.yml` lines 65/69). Wrapper conventions (permissions, concurrency, `workflow_dispatch`, no cancel) from `spike-deploy.yml` lines 10-19. Reuse secret `INFRA_DISPATCH_TOKEN` (D-14).

### `.github/workflows/nightly-data.yml`

**Analog:** `ci.yml` `server` job for Rust setup (lines 30-35: checkout@SHA with `persist-credentials: false`, `rustup toolchain install stable --profile minimal`), `spike-deploy.yml` for `permissions`/`concurrency` shape. Rest is new (RESEARCH Pattern 4: cron `23 8 * * *` + `workflow_dispatch` `force`, `permissions: {contents: read, packages: write}`, `concurrency: {group: data-publish, cancel-in-progress: false}`, `docker/*` actions pinned by the SHAs in RESEARCH Supporting table, `provenance: false`, `sbom: false`). Pipeline commands: `pipeline fetch --dir dumps`, `pipeline build --input dumps --output out/v1` (see `server/pipeline/README.md`).

### `app/package.json`

Add alongside existing scripts: `"format:check": "prettier --check ."` (Prettier ^3.10.1 already a devDependency, passes today).

### `server/pipeline/src/swap.rs` (optional CR-01 close, Open Question 7)

Edit with its existing unit tests as the pattern; STATE.md concern: `--input X/.v1.old` deleted by `swap::begin`. Planner decides: fix with a test, or record "unreachable on fresh runner".

### `docs/operations.md`

**Analog:** `deploy/spike/README.md` (section layout: route/host, manual setup, update deploy, teardown). Cover deploy, promote (first prod start is a promote, never `make up`), log rotation checks (`podman info --format '{{.Host.LogDriver}}'`, `journalctl --disk-usage`), Traefik canary check, Trivy rebuild note, nightly operation, rollback by tag. Backup restore stays a stub for Phase 6.

### Spike teardown (final plan)
Edit `deploy/spike/README.md` teardown list first: remove the `INFRA_DISPATCH_TOKEN` + access-grant item (D-14). Then delete `deploy/spike/`, `spike-deploy.yml`; infra side removals listed in RESEARCH "Spike Teardown Inventory".

---

### Infra: `compose/rummage.yml`

**Analog:** `compose/rummage-spike.yml` (whole file, 25 lines) for the shape, plus `compose/flatmate.yml` for `networks: [flatmate, edge]` and path router with priority.

Spike excerpt (lines 11-25), copy per service and extend (4 services: `rummage-web-staging`, `rummage-data-staging`, `rummage-web-production`, `rummage-data-production`):
```yaml
services:
  rummage-spike:
    image: ${RUMMAGE_SPIKE_IMAGE:-ghcr.io/cultofthedeadcrow/rummage-spike}:${RUMMAGE_SPIKE_TAG:-latest}
    restart: unless-stopped
    networks:
      - edge
    labels:
      - traefik.enable=true
      - traefik.docker.network=edge
      - traefik.http.services.rummage-spike.loadbalancer.server.port=80
      - traefik.http.routers.rummage-spike.rule=Host(`${RUMMAGE_SPIKE_DOMAIN:-rummage-spike.infinite-sidequests.dev}`)
      - traefik.http.routers.rummage-spike.entrypoints=websecure
      - traefik.http.routers.rummage-spike.tls=true
      - traefik.http.routers.rummage-spike.tls.certresolver=letsencrypt
      - traefik.http.routers.rummage-spike.service=rummage-spike
```
Flatmate pattern (flatmate.yml lines 27-34 and 56-62): `networks: [flatmate, edge]` (here `[rummage, edge]`), `priority=1` on the catch-all router, `Host(...) && PathPrefix(...)` with `priority=90` for the sub-path router (here `/data/` with trailing slash, priority 100).
Header comment convention: explain defaults (`${VAR:-default}`) keep `compose config` valid and that `find_tag_var` needs the literal `image:` line (spike lines 1-9). The full tested draft incl. headers middleware labels is in RESEARCH Pattern 1. Per user resolution Q4, put `X-Robots-Tag=noindex` on BOTH staging and production middlewares. Add `networks: rummage: {driver: bridge}` and the two img-cache volumes.

### Infra one-line edits (copy the existing spike entry shape)

- `Makefile:11`: `STACK  := -f compose/edge.yml ... -f compose/careshift.yml -f compose/rummage-spike.yml` append `-f compose/rummage.yml` (spike entry is removed only in teardown).
- `scripts/deploy.sh:52`: `STACK_FILES="compose/edge.yml compose/foundry.yml compose/monitoring.yml compose/careshift.yml compose/rummage-spike.yml"` append ` compose/rummage.yml`. `find_tag_var` (lines 60-77) is an awk scan of the literal `image:` line, which dictates one service per tag variable.
- `.env.example` (lines 35-38), mirror this block:
  ```
  # --- Rummage storage spike (temporary; remove in Rummage Phase 4) ---
  RUMMAGE_SPIKE_DOMAIN=rummage-spike.infinite-sidequests.dev
  RUMMAGE_SPIKE_IMAGE=ghcr.io/cultofthedeadcrow/rummage-spike
  RUMMAGE_SPIKE_TAG=latest
  ```
  New vars: `RUMMAGE_DOMAIN`, `RUMMAGE_STAGING_DOMAIN`, and `RUMMAGE_{WEB,DATA}_{STAGING,PRODUCTION}_{IMAGE,TAG}`.
- `.github/workflows/deploy.yml` options (lines 15-24): add the four service names under `- rummage-spike` (`options:` list at 17-24) so manual rollback works.
- `scripts/prune-images.sh` (line 6 is `podman image prune -af --filter until=336h`): append `podman image prune -af --filter until=48h --filter label=org.opencontainers.image.title=rummage-data` (approved, user Q1).
- `docs/MONITORING.md`: add rows for both public URLs (DEPL-04), following existing rows; Kuma itself is a user step.

## Shared Patterns

### Action pinning and permissions
**Source:** `.github/workflows/ci.yml` lines 13-14, 30-33. Pin every third-party action by commit SHA with a `# vX.Y.Z` comment, `persist-credentials: false`, workflow `permissions: contents: read`, widen only per job (`packages: write` as in `spike-deploy.yml:24-26`).

### Serialised deploys
**Source:** `spike-deploy.yml` lines 17-19 `concurrency: {group: ..., cancel-in-progress: false}`. Apply to `deploy.yml` (`deploy-staging`), `nightly-data.yml` (`data-publish`), `promote.yml`.

### Image + dispatch only
**Source:** infra `build-and-deploy.yml` (tags `:latest`, `:sha-<short>`; dispatch payload). Never SSH or rsync from this repo; never push `hetzner-deployment` (D-15; commits are GPG-gated, so stage edits and hand the user `git commit -S` instructions, Pitfall 9).

### Same image, per-environment behaviour in Traefik
COOP/COEP/nosniff/noindex via per-container headers middleware, not in the image (spike's `headers.conf` is the content, applied now as Traefik `customresponseheaders` labels, each container defining its own middleware).

### Authorization never logged
`log_format rummage` without `$http_authorization`; `access_log` in the `server` block only (not http level); canary grep in `check.sh`.

### Tag/service validation
Regexes from infra `deploy.yml` lines 65/69 reused in composite action and promote.

## No Analog Found

| File | Role | Reason |
|---|---|---|
| Nightly checksum gate and GHCR retention script (inside `nightly-data.yml`) | batch | No existing scheduled workflow or registry-pruning code; use RESEARCH Pattern 4 (dry-run first; if `GITHUB_TOKEN` is refused, drop retention and log a follow-up, no PAT) |
| `/img/` proxy_cache block | nginx | Spike has no proxying; use RESEARCH Pattern 2 tested body |
| `secrets/rummage_*.txt.example` | config | No secrets needed in Phase 4; the `secrets/` examples (e.g. `careshift_*.txt.example`) are the analog only if Phase 6 adds some |

## Metadata

**Analog search scope:** `/home/reset/Coding/rummage/{.github,deploy}`, `/home/reset/Coding/hetzner-deployment/{compose,scripts,docs,secrets,Makefile,.env.example,.github/workflows}`
**Files scanned:** about 20
**Pattern extraction date:** 2026-11-30
