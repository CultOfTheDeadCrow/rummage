# Phase 4: Staging Deployment - Research

**Researched:** 2026-11-30
**Domain:** nginx static + caching-proxy containers, Traefik v3.7 routing, GitHub Actions image + dispatch deploys (two repos)
**Confidence:** HIGH for the nginx/Traefik/compose pieces (built and run locally this session); MEDIUM for the GHCR retention and nightly-gate mechanics (design is sound, two API permissions unverified)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Hosts, staging and production**
- **D-01:** Production is `rummage.infinite-sidequests.dev` and staging is `rummage-staging.infinite-sidequests.dev`. These are flat subdomains like the spike's `rummage-spike`, each with its own HTTP-challenge certificate (no wildcard). Each host needs a DNS A record. — **Reversibility:** costly — an installed home-screen app and its IndexedDB data are tied to the origin; moving production later strands users' local counts until sync (Phase 6) exists.
- **D-02:** Every push to `main` builds the images and deploys them to **staging** automatically. **Production** is updated only by a manual `workflow_dispatch` "promote". It deploys the exact `:sha-<short>` image that was tested on staging, with no rebuild.
- **D-03:** Staging is **public, with `noindex`** (`X-Robots-Tag` and/or meta), the same as the spike. It has no basic auth, because it breaks iOS home-screen installs and Phase 5's service worker.
- **D-04:** Staging and production each have their **own copy of the data**. The nightly run updates staging's data. Production's data changes only when it is promoted, in the same way as app builds.

**Nightly data delivery**
- **D-05:** `/data/v1/` is served by its **own `rummage-data` image and container**: nginx plus the pipeline's `out/v1`, about 473 MB in about 21k files. It sits behind a **higher-priority Traefik `PathPrefix(/data)` router** on each host. The web image never contains data. App deploys and data deploys are independent, and rolling back data means redeploying the previous data `:sha` (or date) tag. The cache headers DEPL-02 requires for `/data/v1/` (long cache on set files, short on `meta.json`, gzip/brotli) live in this container's nginx config.
- **D-06:** The nightly workflow downloads the dumps (Rebrickable's Downloads page, their preferred method per terms §5.1/§5.3). It compares their checksums with the last published set and **builds and publishes only when they changed**. If the pipeline fails, nothing is pushed or dispatched, so the old data stays live (the pipeline's own temp-dir swap also protects the output).
- **D-07:** GHCR keeps the **last 7 data images plus whatever production is running**. Pruning must never delete the tag production is on.
- **D-08:** Nightly failures are reported only through **GitHub Actions' failed-run email**. There is no Uptime Kuma push monitor for the job.

**Part images (`/img/`)**
- **D-09:** `/img/` is an **on-demand nginx caching proxy** to `https://cdn.rebrickable.com/media/`. The pipeline already maps `cdn.rebrickable.com/media/X` to `/img/X` (`server/pipeline/src/imgurl.rs`), so the proxy reverses that one mapping. This follows Rebrickable's terms §5.2: hotlinking is allowed, "ideally with your own local cache/CDN", using the URLs from the CSV/API. — **Reversibility:** reversible.
- **D-10:** The cache is **long-lived and size-capped**: about 30 days inactive, a `proxy_cache` capped at a few GB, on its own volume so it survives container redeploys. Exact numbers are at Claude's discretion and must stay within the CX22's disk.
- **D-11:** **No bulk image fetching of any kind.** No pre-warming, no crawling, and the pipeline does not download images. Terms §5.2 forbid automating the bulk download of images (except the LDraw renders on the Downloads page), and §5.3 bans automated traffic. The proxy fetches only what a device asks for.
- **D-12:** Attribution: the terms ask for it as a courtesy, and the Settings/About Rebrickable footnote already provides it. Some catalog images come from LEGO and Rebrickable gives no guidance on them. This is accepted for a family app and recorded here only.

**Spike teardown and order of work**
- **D-13:** The `rummage-spike` stack keeps running until staging passes its device checks (including the deferred SORT-09 fling-scroll). The **phase's final plan** then works through the teardown list in `deploy/spike/README.md`.
- **D-14:** **Reuse** the spike's `INFRA_DISPATCH_TOKEN` secret and the Actions access grant for the real deploy. Take them off the teardown list. Do not recreate them.
- **D-15:** Changes to `~/Coding/hetzner-deployment` (`compose/rummage.yml` with its own bridge network plus `edge`, Traefik labels, `scripts/deploy.sh` `STACK_FILES`, `Makefile` `STACK`, `.env.example`, `deploy.yml` service options, the `secrets/rummage_*.txt.example` files if any) are made as **local commits that the user reviews and pushes**. Plans never push that repo. This applies the standing rule: ask before touching the shared `edge` stack or anything foundry, monitoring, careshift, flatmate or matrix depend on.

### Claude's Discretion
- Exact cache sizes, inactivity times and `Cache-Control` values, within the DEPL-02 rules: long cache on hashed bundles and set files, `no-cache` on `index.html`, the manifest and the service worker, and a short cache on `meta.json`.
- How staging and production map onto compose services, image tags and `deploy.yml` options in the dispatch flow. It must respect D-02 and D-04.
- The CI job layout: extend the existing `ci.yml` jobs (`server`, `msrv`, `app`). Adding Prettier to the app lint is part of DEPL-05.
- The nightly schedule time, and where the last-published dump checksums are stored (for example a label on the data image or a small file in it).
- The Uptime Kuma monitors on each public URL (DEPL-04). The user configures Kuma itself.
- Keeping the `Authorization` header out of nginx and Traefik access logs from the start (Phase 6 depends on it).

### Deferred Ideas (OUT OF SCOPE)
- Phase 5 note: prefetching a set's images when it is added is per-set and user-triggered through our `/img/` cache, which fits terms §5.2. Keep it per-set and rate-limited, and never prefetch catalogue-wide.
- An Uptime Kuma push heartbeat for the nightly job was considered and declined (D-08). Revisit if silent non-runs become a problem.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| DEPL-01 | Fits the existing Traefik v3.7 (`letsencrypt`, `edge`), `compose/rummage.yml` in the infra repo | Compose file drafted and parsed with `docker compose config`; `deploy.sh` tag-var discovery proven for all four services (Standard Stack, Pattern 1) |
| DEPL-02 | nginx web container: SPA fallback, long/no-cache rules, `/data/v1/` caching + gzip | Tested nginx configs for web and data containers (Pattern 2); mime-type and `always` pitfalls found |
| DEPL-03 | `/img/` caching proxy to the Rebrickable image CDN | Tested `proxy_cache` config (MISS then HIT, 404 negative cache, method/path rejection) (Pattern 3) |
| DEPL-04 | Staging on its own subdomain over HTTPS, separate staging/production routers, Kuma monitor | Traefik label set per environment; DNS not yet present (verified); Kuma is a user step |
| DEPL-05 | CI: lint (ESLint + Prettier, clippy + rustfmt), tests, web-export build on every push | `ci.yml` extension plan: `format:check`, production export, image smoke job (Pattern 5) |
| DEPL-06 | Nightly: dumps, pipeline, publish via image flow, old data stays on failure | Checksum-gated nightly design, image size measurements, retention script (Pattern 4) |
| DEPL-07 | Push to `main` builds web image, pushes GHCR, dispatches via infra reusable workflow (sync image in Phase 6) | `deploy.yml` calling `build-and-deploy.yml` with CI as a `workflow_call` gate (Pattern 5) |
| DEPL-08 | `/docs/operations.md` (deploy, backup restore, log rotation); backup restore completes in Phase 6 | Log-driver facts and what to document now (Pitfall 17, Open Question 6) |
| SORT-09 | Fling-scroll of the biggest pile in iPhone Safari (carried check) | Manual device check; largest real pile is about 315 rows, not 1,500 (Open Question 2) |
</phase_requirements>

## Summary

Everything the phase needs fits the infra repo's existing pattern with four compose services (`rummage-web-staging`, `rummage-data-staging`, `rummage-web-production`, `rummage-data-production`). The infra `scripts/deploy.sh` finds the `.env` tag variable by reading the service's own `image: ${..._TAG}` line, so one service per environment per image is what makes "update one tag, pull, `up -d` one service" work. Promotion without a rebuild is a second dispatch of the same `sha-<short>` tag to the production service. The reusable `build-and-deploy.yml` always builds, so promotion cannot use it; it needs a ten-line `curl` dispatch that mirrors the reusable workflow's last step (same token, same payload).

The nginx and Traefik behaviour was verified by running a local rig (Traefik v3.7.16 with the docker provider, two nginx containers, real fetches from the Rebrickable CDN). Several things in the obvious configuration are wrong and were corrected by testing: `add_header ... always` on the immutable prefixes caches 404s for a year; a second `access_log` at http level duplicates log lines; `limit_except` is not inherited into a nested location (POST reached the CDN); the upstream's `Cache-Control: no-cache` on 404 prevents negative caching unless ignored; the stock `mime.types` has no `webmanifest` or `ttf`. The final tested configs are in Pattern 2 and 3.

The nightly data job cannot use the reusable workflow, because that workflow runs on its own runner from a fresh checkout and cannot see pipeline output. The nightly workflow builds and pushes the data image itself (`provenance: false`), then dispatches with the same `curl`. The checksum gate should be a registry tag (`dumps-<hash12>`) whose hash covers both the dump CSVs and the pipeline source, otherwise a pipeline code change is never published until Rebrickable's data changes. The data image is about 511 MB on disk (about 55 MB compressed to push), which makes the VPS weekly `prune-images.sh` (14-day window) a real disk risk once a new data image arrives most nights; that needs a user decision (Open Question 1).

**Primary recommendation:** Add `compose/rummage.yml` with four explicit services; two nginx images (`deploy/web`, `deploy/data`) with COOP/COEP and (staging-only) noindex applied by a per-container Traefik headers middleware so images stay byte-identical across environments; `/img/` proxy inside the web container with a per-environment cache volume; CI becomes `pull_request` + `workflow_call`, called by a `push: main` `deploy.yml` that dispatches staging; a manual `promote.yml` dispatches the production services after checking the tag is what staging currently serves (via `build.txt`).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| TLS, routing by host/path, ACME certs | Edge (Traefik, infra repo) | — | Existing `edge` stack; no second proxy (DEPL-01) |
| COOP/COEP, nosniff, staging noindex | Edge (Traefik headers middleware, per container) | — | One image must serve both environments; env-specific header cannot live in the image |
| SPA files, SPA fallback, cache rules | Web container (nginx) | — | Static, same bytes staging and production |
| `/img/` caching proxy | Web container (nginx `proxy_cache`) | Volume per environment | Keeps images same-origin; cache survives redeploys on its own volume |
| `/data/v1/` files and its cache headers | Data container (nginx) | Edge (`PathPrefix(/data/)` router) | D-05; independent deploy and rollback |
| Dump download, checksum gate, pipeline run, data image build | CI (nightly workflow, ephemeral runner) | GHCR | The VPS never builds; no SSH or rsync from this repo |
| Deploy to VPS | Infra repo `deploy.yml` (SSH, signed-commit gate) | — | This repo only dispatches `{service, tag}` |
| Promotion staging to production | CI (`promote.yml`) | Live staging endpoints as the source of truth | Same tag, no rebuild; guard reads `build.txt` from staging |
| Data retention in GHCR | CI (prune script) | GHCR tags as the "what production runs" marker | The VPS state is not readable from this repo |
| Monitoring | Uptime Kuma (user-configured) | — | No config-as-code (`docs/MONITORING.md`) |

## Standard Stack

### Core
| Component | Version | Purpose | Why Standard |
|-----------|---------|---------|--------------|
| `docker.io/library/nginx:alpine` | nginx 1.31.10 in the local test; floating tag | Web and data containers, `/img/` proxy | Spike precedent; has `http_gzip_static_module`, `http_realip_module`, `http_ssl_module`; **no brotli module** [VERIFIED: `nginx -V` run locally this session] |
| Traefik | v3.7.16 (already running) | Edge routing, headers middleware | Existing `compose/edge.yml` [VERIFIED: /home/reset/Coding/hetzner-deployment/compose/edge.yml:13 `image: traefik:v3.7.16`] |
| `docker.io/library/node:22-alpine` | 22 | Build stage of the web image (`expo export`) | Spike precedent; verified a production-flag-free build works (64.8 MB image, 43 s) [VERIFIED: local docker build] |
| `CultOfTheDeadCrow/hetzner-deployment/.github/workflows/build-and-deploy.yml` | pinned `@ef24b69456a80d2a8d7ec1657da3fd4ec64f64cd` | Web image build + push + dispatch (staging) | Working precedent in `spike-deploy.yml:27`; file unchanged since that pin (`git diff ef24b69 HEAD` shows no change to it) [VERIFIED] |
| Prettier | ^3.10.1 (already a devDependency) | Format gate | `npx prettier --check .` passes today [VERIFIED: ran it] |

### Supporting (GitHub Actions to add, pin by commit SHA like `ci.yml`)
| Action | Version | Commit | Use |
|--------|---------|--------|-----|
| `docker/login-action` | v4.8.0 | `8aa5831fb8d48d8f76594c7ddde61ae58019f550` | GHCR login (nightly, promote) |
| `docker/setup-buildx-action` | v4.4.1 | `f87e5991a6d7451dcb8d9637bfbc97413f497069` | `buildx imagetools` and the data build |
| `docker/build-push-action` | v7.4.0 | `c3c9e263c25d99ce0380d002d59b67737d91b0dc` | Data image build with `provenance: false` |
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` | Already pinned in `ci.yml` |

SHAs are `[VERIFIED: git ls-remote --tags]` on 2026-11-30; re-run before pinning. The infra repo's reusable workflow itself uses floating `@v4/@v7` tags, which is fine because it is called by commit SHA.

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| nginx `proxy_cache` in the web container | A third `rummage-img` container | One shared cache and a pure-static web image, but one more image, router and CI call. Recommend web container: simpler Traefik (two routers per host), web image still identical across environments |
| nginx gzip | Traefik `compress` (brotli) | Would compress every response at the edge; nginx image has no brotli. DEPL-02 says "gzip/brotli": gzip satisfies it |
| `actions/delete-package-versions` | Small `gh api` + `jq` script | The action's `ignore-versions` regex matches version names (digests for containers), not tags, so it cannot protect "the production tag" [CITED: github.com/actions/delete-package-versions README] |
| `workflow_run` to gate deploy on CI | `workflow_call` of `ci.yml` from `deploy.yml` | `workflow_run` runs with the default branch's latest `GITHUB_SHA`, which can be newer than the commit CI tested; `workflow_call` keeps one commit [ASSUMED: GitHub event semantics] |

**Installation:** no new npm, pip or cargo packages. Only `package.json` gains one script (`"format:check": "prettier --check ."`).

**Version verification:** `npm view` is not applicable (no new packages). Image and action versions above were read from the registries/`git ls-remote` this session.

## Package Legitimacy Audit

No external language packages are installed by this phase. `slopcheck`/`package-legitimacy` therefore had nothing to check.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| (none) | — | — | — | — | — | — |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

The new third-party pieces are the Docker org's official Actions (`docker/login-action`, `docker/setup-buildx-action`, `docker/build-push-action`), already used by the infra repo's `build-and-deploy.yml` (`login-action@v4`, `setup-buildx-action@v4`, `build-push-action@v7`) [VERIFIED: .github/workflows/build-and-deploy.yml:48-62]. Pin them by SHA.

## Architecture Patterns

### System Architecture Diagram

```
 push to main ─▶ deploy.yml ─▶ ci.yml (workflow_call: server, msrv, app, images)
                    │ green
                    ▼
        build-and-deploy.yml (infra, pinned) ─▶ build deploy/web/Dockerfile ─▶ GHCR rummage-web :latest :sha-<short>
                    │ repository_dispatch {service: rummage-web-staging, tag: sha-<short>}
                    ▼
 verify-staging job: poll https://rummage-staging…/build.txt == github.sha, then check.sh live

 nightly cron ─▶ cargo build + pipeline fetch ─▶ hash(dumps + pipeline source) ─▶ tag dumps-<hash12> exists in GHCR?
                    │ no                                                     │ yes ─▶ stop (nothing changed)
                    ▼
        pipeline build ─▶ docker build deploy/data (provenance:false) ─▶ run + smoke ─▶ push tags
        <DATA_VERSION>-<hash12>, dumps-<hash12>, latest ─▶ dispatch {service: rummage-data-staging, tag}
                    ▼
        verify: poll https://rummage-staging…/data/build.txt == tag ─▶ prune old data versions (keep 7 + production)

 promote.yml (manual: web_tag, data_tag) ─▶ guard: tag equals what staging serves (build.txt) ─▶ tag alias :production
        ─▶ dispatch rummage-web-production / rummage-data-production ─▶ verify prod build.txt

 Device ─HTTPS─▶ Traefik (edge) ─┬─ Host(staging|prod) catch-all, priority 1 ───▶ rummage-web-<env> (nginx)
                                 │       /, /index.html, /_expo/static, /assets, /build.txt, /manifest…
                                 │       /img/<path>  ──proxy_cache──▶ https://cdn.rebrickable.com/media/<path>
                                 └─ Host && PathPrefix(`/data/`), priority 100 ──▶ rummage-data-<env> (nginx)
                                         /data/v1/*, /data/build.txt
        Headers middleware per container: COOP same-origin, COEP require-corp, nosniff (+ X-Robots-Tag noindex on staging)
```

### Recommended Project Structure
```
deploy/
├── web/{Dockerfile,nginx.conf}      # expo export stage + nginx; writes build.txt
├── data/{Dockerfile,nginx.conf}     # nginx + v1/ ; writes data/build.txt
├── check.sh                         # curl checks: --web URL --data URL [--live] [--staging]
└── spike/                           # removed in the final plan
.github/
├── workflows/{ci.yml (edit), deploy.yml, nightly-data.yml, promote.yml}
└── actions/dispatch-deploy/action.yml   # composite: jq-built payload + curl (used by nightly and promote)
docs/operations.md
```
Infra repo (local commits, user reviews and pushes): `compose/rummage.yml`, `scripts/deploy.sh` (`STACK_FILES`), `Makefile` (`STACK`), `.env.example`, `.github/workflows/deploy.yml` (workflow_dispatch `options`), `docs/MONITORING.md` rows, optionally `scripts/prune-images.sh`.

### Pattern 1: Four services, one tag variable each (compose + dispatch mapping)

**What:** `scripts/deploy.sh` reads the dispatched service's own `image: ${X_TAG}` line to know which `.env` variable to rewrite, then `pull SERVICE` and `up -d --remove-orphans SERVICE`. It validates `service` against `^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$` and `tag` against `^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$` [VERIFIED: .github/workflows/deploy.yml:65 and :69, quoted verbatim]. The dispatch contract is `{"event_type":"deploy","client_payload":{"service":...,"tag":...}}` [VERIFIED: build-and-deploy.yml:78]. So: staging and production are different service names, each with its own image line and tag variable, both pointing at the same GHCR repository.

**Tested draft** (`docker compose -f edge.yml -f foundry.yml -f monitoring.yml -f careshift.yml -f rummage.yml config` parsed clean in a copy of the infra repo; `find_tag_var` from `deploy.sh` returned `RUMMAGE_WEB_STAGING_TAG`, `RUMMAGE_DATA_STAGING_TAG`, `RUMMAGE_WEB_PRODUCTION_TAG`, `RUMMAGE_DATA_PRODUCTION_TAG`, and nothing for `traefik`) — shown for staging web; the other three follow the same shape:

```yaml
services:
  rummage-web-staging:
    image: ${RUMMAGE_WEB_STAGING_IMAGE:-ghcr.io/cultofthedeadcrow/rummage-web}:${RUMMAGE_WEB_STAGING_TAG:-latest}
    restart: unless-stopped
    networks: [rummage, edge]
    volumes:
      - rummage_img_cache_staging:/var/cache/nginx/img
    labels:
      - traefik.enable=true
      - traefik.docker.network=edge
      - traefik.http.services.rummage-web-staging.loadbalancer.server.port=80
      - traefik.http.routers.rummage-web-staging.rule=Host(`${RUMMAGE_STAGING_DOMAIN:-rummage-staging.infinite-sidequests.dev}`)
      - traefik.http.routers.rummage-web-staging.entrypoints=websecure
      - traefik.http.routers.rummage-web-staging.tls=true
      - traefik.http.routers.rummage-web-staging.tls.certresolver=letsencrypt
      - traefik.http.routers.rummage-web-staging.priority=1
      - traefik.http.routers.rummage-web-staging.service=rummage-web-staging
      - traefik.http.routers.rummage-web-staging.middlewares=rummage-web-staging-headers
      - traefik.http.middlewares.rummage-web-staging-headers.headers.customresponseheaders.Cross-Origin-Opener-Policy=same-origin
      - traefik.http.middlewares.rummage-web-staging-headers.headers.customresponseheaders.Cross-Origin-Embedder-Policy=require-corp
      - traefik.http.middlewares.rummage-web-staging-headers.headers.customresponseheaders.X-Robots-Tag=noindex
      - traefik.http.middlewares.rummage-web-staging-headers.headers.contenttypenosniff=true
  rummage-data-staging:            # router: Host(...) && PathPrefix(`/data/`), priority=100, own middleware copy
    image: ${RUMMAGE_DATA_STAGING_IMAGE:-ghcr.io/cultofthedeadcrow/rummage-data}:${RUMMAGE_DATA_STAGING_TAG:-latest}
  # rummage-web-production / rummage-data-production: same, ${RUMMAGE_DOMAIN:-rummage.infinite-sidequests.dev},
  # production middlewares WITHOUT the X-Robots-Tag label (see Open Question 4)
networks:
  rummage: {driver: bridge}
volumes:
  rummage_img_cache_staging:
  rummage_img_cache_production:
```

Rules that came out of testing:
- Write the `image:` line explicitly in every service (no YAML anchors or `<<` merges for it): `find_tag_var` is an awk scan of the literal line.
- Use `PathPrefix(`/data/`)` with the trailing slash. `PathPrefix(`/data`)` also matches `/database` [CITED: doc.traefik.io routing rules-and-priority]. Router priority is explicit (1 and 100) rather than rule length.
- Each container defines its **own** headers middleware (`rummage-web-<env>-headers`, `rummage-data-<env>-headers`). If the data router referenced a middleware defined on the web container, the data route would break whenever the web container is recreated (independent deploys, D-05).
- The headers middleware applies to backend 404s too: the data 404 JSON carried COOP/COEP/noindex in the rig [VERIFIED: local rig].
- Defaults on every `${...}` keep `compose config` valid when `.env` has no `RUMMAGE_*` lines (same trick as `rummage-spike.yml`).
- `traefik.docker.network=edge` is required because every service is on two networks (flatmate.yml pattern).
- Production default tag `latest` means `make up` on the VPS would start production on whatever was last built before the first promote. Document "first production start is a promote dispatch, never `make up`" in operations.md.
- Add the four services to `deploy.yml`'s `workflow_dispatch` `options` (manual rollback needs them) [VERIFIED: deploy.yml:15-24 lists `rummage-spike` there].

### Pattern 2: nginx configs (tested)

**Web container** — `deploy/web/nginx.conf`, copied to `/etc/nginx/conf.d/default.conf` (included inside the stock `http` block). Run through Traefik + a real Rebrickable CDN in the rig; all outputs below were observed.

```nginx
log_format rummage '$remote_addr [$time_local] "$request" $status $body_bytes_sent '
                   '"$http_user_agent" rt=$request_time cache=$upstream_cache_status';

# The stock mime.types has neither of these (verified); the manifest and fonts need them.
types {
  font/ttf ttf;
  application/manifest+json webmanifest;
}

gzip on;
gzip_vary on;
gzip_proxied any;
gzip_min_length 1024;
gzip_types application/json application/javascript text/css image/svg+xml application/manifest+json font/ttf;
server_tokens off;

proxy_cache_path /var/cache/nginx/img levels=1:2 keys_zone=rummage_img:10m max_size=2g inactive=30d use_temp_path=off;

server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  # In the SERVER block: an http-level access_log would add a second log, not replace the stock one.
  access_log /var/log/nginx/access.log rummage;

  location = /index.html           { add_header Cache-Control "no-cache" always; }
  location = /manifest.webmanifest { add_header Cache-Control "no-cache" always; }
  location = /build.txt            { add_header Cache-Control "no-cache" always; }
  location ~ ^/(sw|service-worker)\.js$ {              # Phase 5 drops its file here; no-cache already set
    add_header Cache-Control "no-cache" always;
    try_files $uri =404;
  }

  # NO `always` on the immutable rules: with it a 404 for a missing hashed file is cached for a year.
  location ^~ /_expo/static/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
  location ^~ /assets/       { add_header Cache-Control "public, max-age=31536000, immutable"; }
  location ~ ^/[^/]+\.(png|ico|svg)$ { add_header Cache-Control "public, max-age=86400"; }   # unhashed icons

  # /data/ belongs to the data container. If it ever lands here: JSON 404, never the SPA document.
  location ^~ /data/ {
    default_type application/json;
    add_header Cache-Control "no-cache" always;
    return 404 '{"error":"not found"}\n';
  }

  location ^~ /img/ {                      # ^~ so no other regex location can steal it; the real one is nested
    location ~ "^/img/(?!.*\.\.)(?<img_path>[A-Za-z0-9][A-Za-z0-9._/-]*\.(?:jpg|jpeg|png|gif|webp))$" {
      limit_except GET HEAD { deny all; }  # must be HERE: not inherited into a nested location (POST reached the CDN otherwise)
      resolver 1.1.1.1 9.9.9.9 valid=300s ipv6=off;
      resolver_timeout 5s;
      proxy_pass https://cdn.rebrickable.com/media/$img_path;   # variable => re-resolved, not frozen at startup
      proxy_http_version 1.1;
      proxy_ssl_server_name on;
      proxy_ssl_name cdn.rebrickable.com;
      proxy_set_header Host cdn.rebrickable.com;
      proxy_set_header Authorization "";   # never forward a sync key to a third party
      proxy_set_header Cookie "";
      proxy_set_header Referer "";
      proxy_set_header User-Agent "rummage-image-cache/1.0";
      proxy_set_header Accept-Encoding "";
      proxy_hide_header Set-Cookie;
      proxy_ignore_headers Set-Cookie Cache-Control Expires;   # upstream sends `no-cache` on its 404: ignore it to cache the miss
      proxy_cache rummage_img;
      proxy_cache_key $img_path;           # query string ignored: ?x=1 is a HIT
      proxy_cache_lock on;                 # concurrent misses become one upstream request (terms §5.3)
      proxy_cache_revalidate on;
      proxy_cache_valid 200 30d;
      proxy_cache_valid 404 10m;
      proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
      proxy_connect_timeout 5s;
      proxy_read_timeout 15s;
      proxy_hide_header Cache-Control;
      proxy_hide_header Expires;
      add_header Cache-Control "public, max-age=2592000";      # no `always`: a 404/403 gets no long client cache
      add_header X-Cache-Status $upstream_cache_status always;
    }
    return 404;
  }

  location / {
    add_header Cache-Control "no-cache" always;
    try_files $uri /index.html;
  }
}
```

Observed through Traefik (rig): `/` and a deep link 200 `text/html` `no-cache`; `manifest.webmanifest` `application/manifest+json` `no-cache`; hashed bundle `Content-Encoding: gzip` + `immutable`; icons `max-age=86400`; `/img/parts/elements/6593118.jpg` `X-Cache-Status: MISS` then `HIT` (also after a container restart: the named volume kept the entry), `Content-Type: image/jpeg`, 404 for a nonexistent image MISS then HIT (negative cache), POST 403, `.html` extension 404, `/img/` 404; traversal spellings normalise to `/x.jpg` and land on the SPA, never on the CDN; `/data/...` reaching the web container returns JSON 404; `/databases` (not `/data/`) still goes to the web SPA.

Cache size: `max_size=2g` per environment is far above real need (a part image was 4,663 bytes, a set image 155,866 bytes; a family will touch a few hundred MB at most) and well under the CX22 budget. Both environments run the same image so the same value applies; staging's cache stays small in practice. Every value is a discretion call within D-10 (`inactive=30d`, a few GB).

**Data container** — `deploy/data/nginx.conf`:

```nginx
log_format rummage '$remote_addr [$time_local] "$request" $status $body_bytes_sent '
                   '"$http_user_agent" rt=$request_time';
gzip on;
gzip_vary on;
gzip_proxied any;
gzip_comp_level 5;
gzip_min_length 1024;
gzip_types application/json;
server_tokens off;

server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  access_log /var/log/nginx/access.log rummage;

  location = /data/v1/meta.json { add_header Cache-Control "public, max-age=300"; }      # short: the app polls this
  location = /data/build.txt    { add_header Cache-Control "no-cache" always; }          # tag this image was published under

  location ^~ /data/v1/ {                                    # set files, index, families, categories: long
    add_header Cache-Control "public, max-age=604800";
    try_files $uri =404;                                     # a missing file is a real 404, never index.html
    error_page 404 @data_missing;
  }
  location @data_missing {
    default_type application/json;
    add_header Cache-Control "no-cache" always;
    return 404 '{"error":"not found"}\n';
  }
  location / { default_type application/json; return 404 '{"error":"not found"}\n'; }
}
```

Measured against the real 21,391-file output: `sets/index.json` 2,367,295 bytes raw, 422,719 bytes gzipped in 22 ms; a 1,500-row-class set file 91 KB in 1.6 ms. gzip only: the stock nginx image has no brotli module (so DEPL-02's "gzip/brotli" is met by gzip).

Cache-lifetime caveat for the planner and Phase 8: set files live at unversioned URLs and change nightly, so a 7-day browser cache means a Phase 8 refresh must bypass the HTTP cache (`fetch(url, {cache: 'no-cache'})`, or append `?v=<dataVersion>`; nginx ignores the query for static files). `meta.json` is the only short-lived file by design.

### Pattern 3: Dockerfiles

Web (`deploy/web/Dockerfile`, build context = repo root, like the spike; the existing `.dockerignore` already excludes `out`, `dumps`, `.planning`, `node_modules`):

```dockerfile
FROM docker.io/library/node:22-alpine AS build
WORKDIR /src/app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
ARG BUILD_ID=dev
# EXPO_PUBLIC_SPIKE is deliberately NOT set (the spike's Dockerfile sets it).
ENV CI=1 EXPO_PUBLIC_BUILD_ID=$BUILD_ID
# metro.config.js resolves a data dir even for `expo export`; the export never reads it.
RUN mkdir -p /tmp/no-data && RUMMAGE_DATA_DIR=/tmp/no-data npx expo export --platform web \
 && echo "$BUILD_ID" > dist/build.txt && rm -f dist/metadata.json

FROM docker.io/library/nginx:alpine
COPY deploy/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/app/dist /usr/share/nginx/html
```

Data (`deploy/data/Dockerfile`). Build context must be an **assembled directory** (the repo's `.dockerignore` excludes `out`): `mkdir ctx && cp deploy/data/{Dockerfile,nginx.conf} ctx/ && mv out/v1 ctx/v1`.

```dockerfile
FROM docker.io/library/nginx:alpine
ARG DATA_TAG=unknown
ARG DUMPS_SHA256=unknown
ARG DATA_VERSION=unknown
LABEL org.opencontainers.image.title="rummage-data" \
      org.opencontainers.image.source="https://github.com/CultOfTheDeadCrow/rummage" \
      dev.rummage.dumps-sha256="${DUMPS_SHA256}" dev.rummage.data-version="${DATA_VERSION}"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY v1 /usr/share/nginx/html/data/v1
RUN echo "${DATA_TAG}" > /usr/share/nginx/html/data/build.txt
```
Built locally from the real output: 511,237,848 bytes on disk (including the 70 MB nginx base), `docker save | gzip -1` about 93 MB, `tar | gzip -6` of `out/v1` alone about 53 MB, build 6.7 s [VERIFIED: local]. The `org.opencontainers.image.source` label links the GHCR package to the repository so the repo's `GITHUB_TOKEN` may push and manage it [CITED: docs.github.com working-with-the-container-registry]. The web image built by the infra reusable workflow gets no such label unless the Dockerfile sets it: add the same `LABEL ...source` line to the web Dockerfile.

### Pattern 4: Nightly data workflow (design; the individual commands were run locally)

Schedule: Rebrickable's dumps regenerate around 07:12 UTC (`Last-Modified` on the CDN files read this session: `colors.csv.gz` Sun, 29 Nov 2026 07:12:00 GMT, `inventories.csv.gz` Mon, 30 Nov 2026 07:12:04 GMT) [VERIFIED: curl -I]. Recommended cron: `23 8 * * *` (UTC, an odd minute; about 70 minutes after the dumps) plus `workflow_dispatch` with a `force` input.

Steps (single job, `concurrency: {group: data-publish, cancel-in-progress: false}`, `permissions: {contents: read, packages: write}`, fail-fast by default so any failed step means no push and no dispatch):
1. `actions/checkout`; install Rust stable; `cargo build --release --locked` in `server/`.
2. `pipeline fetch --dir dumps` (existing; HTTPS-only, no redirects, 600 s, atomic).
3. Gate hash. Must include the pipeline's identity, not just the data, or a pipeline fix is never published until Rebrickable's data changes:
   ```bash
   DUMPS=$(cd dumps && LC_ALL=C sha256sum *.csv | sha256sum | cut -c1-64)            # excludes DATA_VERSION
   PIPE=$( (git rev-parse HEAD:server/pipeline/src HEAD:server/pipeline/data HEAD:server/Cargo.lock) | sha256sum | cut -c1-64)
   HASH12=$(printf '%s%s\n' "$DUMPS" "$PIPE" | sha256sum | cut -c1-12)
   DATA_VERSION=$(cat dumps/DATA_VERSION)   # e.g. 2026-11-28
   TAG="${DATA_VERSION}-${HASH12}"          # valid per deploy.yml's tag regex
   ```
   (Both commands run locally against `dumps/` and the repo and produced stable output.)
4. Skip if already published: `docker buildx imagetools inspect ghcr.io/cultofthedeadcrow/rummage-data:dumps-$HASH12` exits non-zero when the tag is missing and 0 when present [VERIFIED: local `registry:2` test, rc=1 then rc=0]. Skip the rest unless `force`. A registry tag is a cleaner gate than parsing image labels (labels of a multi-manifest image are awkward to read).
5. `pipeline build --input dumps --output out/v1` (existing), then sanity floor on the output (for example `sets/index.json` lists at least 15,000 sets and `meta.json` `dataVersion` equals `DATA_VERSION`).
6. Assemble the context, `docker build` with `--build-arg DATA_TAG DUMPS_SHA256 DATA_VERSION`, run the container and run `deploy/check.sh --data http://localhost:PORT` before anything is pushed.
7. Push with `docker/build-push-action` using **`provenance: false` and `sbom: false`**: the default attestation turns the image into an index with untagged child manifests, and deleting "untagged" versions in a retention job would then corrupt the tagged index. Tags: `:$TAG`, `:dumps-$HASH12`, `:latest`.
8. Dispatch `{service: rummage-data-staging, tag: $TAG}` via the composite action. The call returns immediately (the VPS deploys later in the infra repo), so then poll `https://rummage-staging.infinite-sidequests.dev/data/build.txt` until it equals `$TAG` (timeout about 10 minutes; a timeout fails the run, which sends the D-08 failure email).
9. Retention (D-07), see below.

Why the ephemeral runner matters: `swap.rs` keeps the old `out/v1` on failure, but on a fresh runner there is no old `out/v1`. "Old data stays live on failure" is delivered by the workflow shape (nothing is pushed or dispatched unless every earlier step passed), not by the swap [VERIFIED: server/pipeline/src/swap.rs read]. The STATE.md CR-01 residual (`--input X/.v1.old` deleted by `swap::begin`) cannot occur with `--input dumps --output out/v1`, but it is a small Rust fix with a test and STATE.md asks for it to be closed before automating; schedule it as a short task before enabling the cron.

Retention (D-07), a script in the workflow (`gh api` + `jq`), not the delete-package-versions action: list versions of the `rummage-data` package, keep every version whose tags include `production` or `staging`, plus the 7 newest by `created_at`; delete the rest by id. "Production's tag" is recorded as a GHCR alias tag on the same digest: `docker buildx imagetools create --prefer-index=false -t …/rummage-data:production …/rummage-data:$TAG`. `--prefer-index=false` gave an identical digest in the local test, so the alias is a second tag on the same version; without the flag the alias digest differed (it wrapped the image in a new index, which a prune script would treat as a separate version) [VERIFIED: local `registry:2` test]. The promote workflow moves `:production`; the nightly moves `:staging`. Two things are **not** verified and the plan must dry-run them first: whether the repo's `GITHUB_TOKEN` may list and delete versions of a user-owned container package through `/users/{user}/packages/container/{name}/versions` (the README says the repo needs the Admin role under the package's "Manage Actions access"), and what to do if it may not (a PAT with `delete:packages` is a new secret: ask the user). Give the prune step a `dry_run` mode that defaults to on for the first run.

### Pattern 5: Workflows in this repo

- `ci.yml`: change `on:` to `pull_request` and `workflow_call` (remove `push: main`, otherwise main runs CI twice: once directly and once through `deploy.yml`). Add to the `app` job: `npm run format:check` (new script `prettier --check .`; ESLint's Prettier plugin only covers files ESLint lints, `prettier --check .` also covers JSON/Markdown/YAML under `app/` and passes today) and a production `npm run export` build step (the existing `export:test` sets `EXPO_PUBLIC_SPIKE=1`; run the plain export after Playwright or into another directory so Playwright's `dist/` stays the test build). Add an `images` job: build the web image, assemble and build the data image from `server/pipeline/tests/fixtures/expected`, start both, run `deploy/check.sh`. `permissions: contents: read` stays; the called workflow's permissions cannot exceed the caller's.
- `deploy.yml` (push to `main`): `jobs.ci` uses `./.github/workflows/ci.yml`; `jobs.staging-web` needs `ci`, `permissions: {contents: read, packages: write}`, uses the infra reusable workflow at the pinned SHA with `image: ghcr.io/cultofthedeadcrow/rummage-web`, `context: .`, `dockerfile: deploy/web/Dockerfile`, `service: rummage-web-staging`, `build-args: BUILD_ID=${{ github.sha }}`, `secrets: INFRA_DISPATCH_TOKEN`. Then `jobs.verify-staging`: poll `…/build.txt` for the full sha, then `check.sh --live --staging`. `concurrency: {group: deploy-staging, cancel-in-progress: false}` as in `spike-deploy.yml`.
- `promote.yml` (`workflow_dispatch`, inputs `web_tag`, `data_tag`, both optional, blank means leave that half alone): validate with the same two regexes as the infra repo; guard that each given tag is what staging currently serves (`build.txt` starts with the tag's sha; `/data/build.txt` equals the data tag), so "the same bytes that were tested" is enforced; move the `:production` alias for the data image (retention marker); dispatch `rummage-web-production` / `rummage-data-production`; poll production's `build.txt` files (tolerate TLS failures until the first certificate is issued). Reuse `INFRA_DISPATCH_TOKEN` (D-14).
- Composite action `.github/actions/dispatch-deploy`: build the JSON with `jq -nc --arg s … --arg t …`, pass the token through `env:`, never interpolate `${{ }}` into `run:`.

The "tested on staging" check uses live endpoints rather than image digests because `imagetools create` aliasing changes digests unless `--prefer-index=false` is used and the reusable workflow's web image carries attestation manifests.

### Anti-Patterns to Avoid
- **`add_header ... always` on any `Cache-Control` that is long-lived.** It applies to 404/403/405 as well.
- **`access_log` at http level in `conf.d`.** Add it in the `server` block.
- **Relying on a nested location inheriting `limit_except`.**
- **A static `proxy_pass https://cdn.rebrickable.com/...`.** nginx resolves it once at startup; a long-lived container would eventually proxy to a dead address.
- **Putting noindex in the image or nginx config.** The same image runs on both hosts.
- **Calling the reusable workflow for production.** It always builds; promotion would rebuild.
- **Keeping the `push: main` trigger in `ci.yml` once `deploy.yml` calls it.**
- **Deleting "untagged" GHCR versions.** Safe only for images pushed with `provenance: false`; the web image from the reusable workflow has attestation children.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Image cache with eviction | A cron that downloads or deletes images | nginx `proxy_cache` (`max_size`, `inactive`, `proxy_cache_lock`) | Cache manager, locking and stale-on-error are built in; D-11 forbids bulk fetching anyway |
| Certificates | Any cert handling | Traefik `certresolver=letsencrypt` (HTTP-01) | Already running; needs only DNS before the router appears |
| Compression | Pre-compressing 21k files | `gzip on` (dynamic) | 22 ms for the 2.3 MB index; static `.gz` copies would add 53 MB to the image |
| Dispatch JSON | String-concatenated JSON | `jq -nc --arg` | Same payload shape as the reusable workflow, no injection |
| Retag for retention marker | `docker pull/tag/push` (55 MB download) | `docker buildx imagetools create --prefer-index=false` | Registry-side copy, same digest |
| Staging/production switch in the image | Env-templated nginx config, two builds | Per-container Traefik headers middleware + separate compose services | Same bytes everywhere is the D-02 requirement |
| Container health gate on deploy | New health plumbing in the infra scripts | Post-dispatch poll of `build.txt` in the workflow | Zero infra changes; failure fails the run |

**Key insight:** every cross-cutting concern (TLS, headers, routing priority, deploy) already has an owner (Traefik, the infra repo). The only new code is two small nginx configs, three workflows and one smoke script.

## Spike Teardown Inventory (final plan)

Not a rename phase, so no Runtime State Inventory. The teardown list in `deploy/spike/README.md` needs these adjustments:

| Item | Action |
|------|--------|
| `INFRA_DISPATCH_TOKEN` secret and the Actions access grant | **Keep** (D-14); the README's teardown list says remove them, so the plan must edit that list first |
| `deploy/spike/`, `.github/workflows/spike-deploy.yml`, committed `deploy/spike/data/` | Delete; `.dockerignore` stays (the web image uses it) |
| Infra: `compose/rummage-spike.yml`, the `STACK_FILES` and `STACK` entries, three `RUMMAGE_SPIKE_*` lines in `.env.example` and the real `.env`, the `deploy.yml` option | Remove. Once the file leaves `STACK_FILES`, the next `deploy.sh` run's `up -d --remove-orphans` also removes the running spike container [VERIFIED: deploy.sh:142 uses `--remove-orphans`] |
| DNS `rummage-spike` A record, GHCR package `rummage-spike` | Delete (user) |
| Browsers: site data for the spike origin on iPhone and iPad | Clear (user) |
| `/home/reset/Coding/hetzner-deployment/.github/workflows/trivy-scan.yml` | Mentions `rummage-spike` only in a comment; no change needed |

Order: staging deploys and passes the device checks, then production exists, then teardown (D-13).

## Common Pitfalls

### Pitfall 1: A year-long cache on a 404
**What goes wrong:** `add_header Cache-Control "public, max-age=31536000, immutable" always;` (as in the spike config) puts the header on 404 responses; a browser that asked for a hashed bundle during a deploy skew caches the 404 for a year.
**How to avoid:** drop `always` on long-lived values (tested: 404 then has no `Cache-Control`).
**Warning signs:** `curl -I` of a nonexistent `/_expo/static/...` shows `immutable`. Put this in `check.sh`.

### Pitfall 2: Upstream `no-cache` defeats the negative cache
**What goes wrong:** the CDN answers a missing image with `Cache-Control: no-cache`; nginx honours it, so every request for a missing image reaches Rebrickable (terms §5.3).
**How to avoid:** `proxy_ignore_headers Cache-Control Expires` and set `proxy_cache_valid` explicitly (verified: second request is a HIT).

### Pitfall 3: The proxy is an open relay for any method or path
**What goes wrong:** `limit_except` in the outer `^~ /img/` location does not apply to the nested regex location; a POST was forwarded to the CDN.
**How to avoid:** `limit_except` inside the regex location; allow only image extensions; reject `..`; test POST and `.html` in `check.sh`.

### Pitfall 4: Duplicate access logs
**What goes wrong:** an `access_log` in a `conf.d` file at http level adds a second sink next to the stock `main` format, so two lines per request and the stock format (which logs `$http_x_forwarded_for`) stays on.
**How to avoid:** put `access_log` in the `server` block. Neither format records `Authorization`; a CI canary proves it (below).

### Pitfall 5: Authorization header in logs (Phase 6 depends on it)
nginx: neither the stock `main` format nor `rummage` includes `$http_authorization`; do not add it and keep `error_log` at its default level (debug level dumps headers). Traefik: access-log headers default to `drop` (`accesslog.fields.headers.defaultMode`, `names` empty) [CITED: doc.traefik.io logs-and-accesslogs]; `edge.yml` has `--accesslog=true` and no header options [VERIFIED: compose/edge.yml:30], so nothing needs to change in the shared stack. Prove it instead of trusting it: send `Authorization: Bearer CANARY-…` to the rig and grep all three logs; the canary appeared 0 times in nginx web, nginx data and Traefik [VERIFIED: local rig]. Add the nginx half to `check.sh` (run the container, send the canary, `docker logs | grep -c CANARY` must be 0) and the Traefik half to operations.md as a one-off live check on the VPS.

### Pitfall 6: Missing MIME types
Stock `mime.types` lacks `webmanifest` and `ttf` [VERIFIED: grep of the file in the image]. Without the `types {}` block the manifest is served as `application/octet-stream` and `font/ttf` is missed by gzip.

### Pitfall 7: The reusable workflow cannot carry pipeline output
`build-and-deploy.yml` runs in its own job with a fresh `actions/checkout` [VERIFIED: build-and-deploy.yml:45]. A pipeline-built `out/v1` in the caller's job is invisible to it. The nightly workflow builds, tests and pushes the data image itself and dispatches with the same payload. (An alternative is to extend the reusable workflow with an artifact input; that is an infra-repo change for the user to approve, and it also removes the pre-push smoke test, so it is not recommended.)

### Pitfall 8: noindex differs per environment but the image is the same
D-03 wants staging noindexed, D-02 wants identical bytes. Only a runtime layer can do both: the Traefik headers middleware on the staging containers (done in Pattern 1). Verify in `check.sh --live --staging` (`x-robots-tag: noindex` present) and `--live` on production (absent, or present if Open Question 4 is accepted).

### Pitfall 9: Infra repo commits are GPG-gated
`deploy.yml` refuses to deploy unless every new first-parent commit on `main` is signed by the one fingerprint in `SIGNER_FPR` [VERIFIED: .github/workflows/deploy.yml, "Signed-commit gate" and docs/DEPLOY.md]; the infra repo has `commit.gpgsign=true` and the 02-03 executor could not sign, so it staged edits for the user to commit [VERIFIED: 02-03-SUMMARY.md coverage D3]. Plans must leave the infra edits staged (or on a local branch) with the exact `git commit -S` for the user; the user merges locally with a signed merge commit, never through the GitHub web UI.

### Pitfall 10: GHCR packages are private by default
A first-published container package is private [CITED: docs.github.com container registry]. The deploy will fail at the pull until, for each of `rummage-web` and `rummage-data`, Package settings, Manage Actions access, adds `hetzner-deployment` with Read (ONBOARDING step 5, `docs/DEPLOY.md` "Private GHCR images"). Recommend private rather than public for `rummage-data` because it republishes Rebrickable-derived data. These are user steps; make each a `checkpoint:human-action` after the first push. The nightly's retention script additionally needs the rummage repo to have Admin on the `rummage-data` package.

### Pitfall 11: Certificates need DNS first
`dig +short rummage.infinite-sidequests.dev` and `rummage-staging.infinite-sidequests.dev` return nothing today; `rummage-spike` and `status` return `195.201.3.128` [VERIFIED: dig, 2026-11-30]. Create both A records before the first dispatch (HTTP-01 fails quietly otherwise, `docs/DEPLOY.md` §3). The production host's router only appears at the first promote, so the promote poll must tolerate a self-signed/default certificate for a short while.

### Pitfall 12: Disk growth from nightly data images
A new 440 MB data layer lands on the VPS on most nights (Rebrickable regenerates daily). `scripts/prune-images.sh` runs weekly on Sundays and removes only unused images older than 336 h (`podman image prune -af --filter until=336h`) [VERIFIED: prune-images.sh:6, bootstrap-server.sh cron line]. Between prunes that is up to roughly three weeks of staging data images, about 9 GB, on a CX22 whose disk is assumed to be 40 GB [ASSUMED] and shared with Foundry, Kuma, careshift and backups. See Open Question 1.

### Pitfall 13: The infra deploy is asynchronous and unserialised
The dispatch returns 204 immediately. A green workflow therefore proves nothing about the VPS; hence the `build.txt` polls. `deploy.yml` in the infra repo has no `concurrency` block [VERIFIED: grep], and `deploy.sh` edits `.env` with `sed -i`; two dispatches at the same instant could race. The nightly (08:23 UTC) and a push to `main` rarely coincide; serialise within this repo (concurrency groups) and mention it in operations.md.

### Pitfall 14: Trivy flags a stale nginx base
The infra repo scans running images twice a day and fails its Kuma push monitor on CRITICAL CVEs with a fix (`trivy-scan.yml`). The data image is rebuilt on most nights (fresh base); the web image only on push to `main`. A CRITICAL in the base shows up as a Kuma alert until a rebuild. Document "re-run Deploy to rebuild with a fresh base" in operations.md.

### Pitfall 15: Scheduled workflow quirks
Failure emails go to the person who last edited the cron line (re-enabling a disabled workflow changes it) [CITED: docs.github.com notifications for workflow runs, via search]. In public repositories scheduled runs are disabled after 60 days without activity [ASSUMED: GitHub behaviour]; the repo's API page is not reachable unauthenticated (404), so it is probably private, where this does not apply. D-08 accepts silent non-runs.

### Pitfall 16: Production export differs from the CI test export
`export:test` sets `EXPO_PUBLIC_SPIKE=1` and `EXPO_PUBLIC_BUILD_ID=test` [VERIFIED: app/package.json `export:test`]. DEPL-05's "web-export build" should also run the real `npm run export` so a production-only break is caught.

### Pitfall 17: Log rotation facts for operations.md
Podman's default `--log-driver` is `journald`; `k8s-file` (alias `json-file`) accepts `max-size` and `max-file`, and `log-rotate` needs conmon 2.2.0 or later [CITED: docs.podman.io podman-run]. The infra repo defines no `logging:` option anywhere (grep found none) [VERIFIED]. Which driver the VPS actually uses and the journald size cap are not known [ASSUMED]; operations.md should document `podman info --format '{{.Host.LogDriver}}'` and `journalctl --disk-usage` as the checks, and nginx writes to stdout/stderr so rotation is the engine's job. Do not invent compose `logging:` options for the four services without checking the driver (Open Question 6).

## Code Examples

### `deploy/check.sh` assertions (shape of the script; the spike's `check-headers.sh` is the template)
Container mode (`--web http://localhost:8181 --data http://localhost:8182`), run in CI:
- `GET /` 200, `text/html`, `cache-control: no-cache`; `GET /deep/link` 200 `text/html`
- `GET /manifest.webmanifest` 200 `application/manifest+json` `no-cache`; `GET /build.txt` equals the build arg
- first `/_expo/static/js/web/*.js` from the body of `/`: `immutable`, and with `Accept-Encoding: gzip`, `content-encoding: gzip`
- `GET /_expo/static/js/web/nope.js` 404 and **no** `cache-control` (Pitfall 1)
- `GET /data/v1/x.json` on the web container 404 JSON (not HTML)
- `/img/` rejects: `POST` 403, `.html` 404, `/img/` 404 (no upstream traffic needed)
- data: `meta.json` `max-age=300`; `families.json` and `sets/<known>.json` `max-age=604800`; `sets/index.json` gzip; missing set 404 JSON `no-cache`; `/data/build.txt` equals the tag; `GET /` 404
- canary: `Authorization: Bearer CANARY-xyz` on three URLs, then `docker logs <container> | grep -c CANARY` is 0 for both containers

Live mode (`--live [--staging]`, after each deploy, through Traefik): all of the above except the log grep, plus `cross-origin-opener-policy: same-origin`, `cross-origin-embedder-policy: require-corp` on `/`, on a data file and on a 404; `x-robots-tag: noindex` on every response when `--staging`; one real `/img/parts/elements/6593118.jpg` request returning `image/jpeg` (the only live upstream touch; one request per deploy is not bulk or automated crawling in the sense of terms §5.2/§5.3, but the planner should keep it to one).

### Dispatch (composite action step)
```yaml
- shell: bash
  env:
    TOKEN: ${{ inputs.token }}
    SERVICE: ${{ inputs.service }}
    TAG: ${{ inputs.tag }}
  run: |
    [[ $SERVICE =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$ ]] && [[ $TAG =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || { echo "::error::bad service/tag"; exit 1; }
    jq -nc --arg s "$SERVICE" --arg t "$TAG" '{event_type:"deploy",client_payload:{service:$s,tag:$t}}' |
      curl -sf -X POST -H "Authorization: token $TOKEN" -H "Accept: application/vnd.github+json" \
        https://api.github.com/repos/CultOfTheDeadCrow/hetzner-deployment/dispatches -d @-
```
(Endpoint, header and payload mirror the reusable workflow's last step [VERIFIED: build-and-deploy.yml:73-78].)

## State of the Art

| Old Approach | Current Approach | Impact |
|--------------|------------------|--------|
| Spike: COOP/COEP inside nginx on every location, `?coi=off` switch | One Traefik headers middleware per container; Dexie needs no isolation, so the headers are optional hardening (docs/storage-spike.md "Phase 4 conclusion") | No `include headers.conf` in every nginx location, no `map`; dropping COEP later is a one-label change |
| Spike: data baked into the web image | Separate `rummage-data` image, independent deploy and rollback | Web deploys stay about 65 MB; data deploys about 55 MB compressed |
| `build-push-action` default provenance | `provenance: false` for the data image | Single manifest; retention by tag is safe |

**Deprecated/outdated:** Traefik's `ruleSyntax` router option is deprecated (v3 syntax is default); the labels here use none.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | CX22 disk is 40 GB (not re-verified on the VPS) | Pitfall 12, Open Question 1 | Disk budget off; recheck with `df -h` on the VPS |
| A2 | The VPS's Podman log driver and journald cap are unknown | Pitfall 17 | operations.md must state the real driver; compose `logging:` options might be needed |
| A3 | Public pinned resolvers (1.1.1.1, 9.9.9.9) are reachable from containers on the VPS | Pattern 2 | `/img/` returns 502 until a different `resolver` is used; the live `/img/` check catches it |
| A4 | `GITHUB_TOKEN` may list/delete versions of a user-owned container package when the repo has Admin in "Manage Actions access" | Pattern 4 | Retention needs a PAT (new secret, ask the user) |
| A5 | `workflow_run` runs with the default branch's latest sha rather than the tested one | Alternatives | Minor: the `workflow_call` design is chosen regardless |
| A6 | Scheduled workflows are disabled after 60 days of inactivity only for public repos; this repo is probably private | Pitfall 15 | A silent stop after 60 days (D-08 accepts silent non-runs) |
| A7 | nginx resolves a literal `proxy_pass` host once at startup | Pattern 2 anti-patterns | If wrong, the variable form is harmless anyway |
| A8 | Rebrickable's terms (pasted by the user) are the authority; rebrickable.com itself was not fetchable (HTTP 402) | Pattern 2, D-09 to D-12 | Re-confirm §5.2 before launch if the terms change |

## Open Questions

1. **VPS disk and the weekly prune**
   - What we know: each data image is about 440 MB of new layer; most nights a new one is published; the weekly prune keeps unused images younger than 14 days.
   - What's unclear: free disk on the VPS and the user's tolerance.
   - Recommendation: ask the user to run `df -h` and approve one scoped line in the infra `scripts/prune-images.sh`: `podman image prune -af --filter until=48h --filter label=org.opencontainers.image.title=rummage-data` (the title label is set in the data Dockerfile; images in use, including both environments' current tags, are never pruned). Touches a shared script, so it is a checkpoint, not a default. Optionally also run the prune daily by cron.

2. **Which set proves SORT-09 on staging?**
   - What we know: the largest colour pile in the real catalogue is about 315 rows (`TRADINGCARD-6`); among real building sets, `910049-1` (307 rows, `blacks`), `75419-1` (285 rows in `light-grays`, 1,135 distinct rows) and `71861-1` (285 in `browns`). The 1,500-row synthetic set `SYNTH1500-1` exists only in `deploy/spike/data/`, which the teardown deletes.
   - What's unclear: whether the user wants the worst-case synthetic set on staging.
   - Recommendation: run the fling-scroll on `75419-1` (real, about 285-row pile); only if the user wants the 1,500-row worst case, keep `SYNTH1500-1` for a staging-only check before teardown. Decide before the teardown plan.

3. **Retention tooling permission** (A4): run the prune in dry-run mode on the first nightly; if GitHub refuses, the fallback is a user-created PAT secret.

4. **Should production also send `X-Robots-Tag: noindex`?** D-03 only requires it for staging. It is a family app; recommend adding it to the production middlewares too (one label each). Left out of the draft to match D-03 literally.

5. **Web image retention.** D-07 covers only data images. `sha-*` tags of `rummage-web` accumulate (about 65 MB each); promote needs only the sha currently on staging. Decide later; not blocking.

6. **Log rotation approach (DEPL-08).** Needs the real driver (A2). Recommended: document the checks and journald cap now; add compose `logging:` options only if the driver is `k8s-file` with no size limit.

7. **CR-01 residual.** Close it with a small Rust change and test before enabling the cron (STATE.md concern), or record the decision that fresh-runner usage makes it unreachable.

### Resolved by the user (2026-11-30, at plan time)

- **Q1 disk:** approved. Add the one label-scoped prune line to the infra repo's shared `scripts/prune-images.sh` (filter `label=org.opencontainers.image.title=rummage-data`). It still stays staged-for-signed-commit like every other infra edit (Pitfall 9).
- **Q2 SORT-09:** use the real set `75419-1` (285-row `light-grays` pile) on staging. `SYNTH1500-1` is not kept; the spike teardown can delete it.
- **Q3 GHCR retention:** dry-run first. If `GITHUB_TOKEN` is refused, leave retention cleanup out of Phase 4 and record it as a follow-up. Do not add a PAT secret.
- **Q4 noindex:** send `X-Robots-Tag: noindex` on **both** staging and production (this widens D-03).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker | local verification, CI image smoke job | yes (local and `ubuntu-latest`) | 29.10.1 local | — |
| Podman | local only | yes (3.4.4 local; VPS version unknown) | 3.4.4 | Docker for local checks |
| Node | web build, CI | yes | 24.13.0 local; CI and Dockerfile use 22 | — |
| Rust/cargo | nightly pipeline build | yes | cargo 1.100.1 local; `rust-toolchain.toml` pins `stable` | — |
| `jq` | dispatch, prune script | yes (local and runners) | present | — |
| `gh` CLI | prune script (runner) | not installed locally; present on GitHub runners [ASSUMED] | — | `curl` against the REST API |
| `skopeo`, `crane` | not needed | no | — | `docker buildx imagetools` |
| DNS A records `rummage` and `rummage-staging` | Traefik certificates | **no** (dig returned nothing) | — | none: user must create both before first deploy |
| `INFRA_DISPATCH_TOKEN` secret and Actions access grant | dispatch | exists from the spike (D-14) | — | — |
| GHCR "Manage Actions access" for `hetzner-deployment` on `rummage-web` and `rummage-data` | VPS pull | no (packages do not exist yet) | — | make packages public (not recommended for the data image) |
| Uptime Kuma monitors | DEPL-04 | user configures | — | — |

**Missing dependencies with no fallback:** the two DNS records.
**Missing dependencies with fallback:** none that block.

## Validation Architecture

> `.planning/config.json` has `workflow.nyquist_validation: false`. The orchestrator asked for this section explicitly, so it is included in condensed form.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | existing: Jest (`jest-expo`), Playwright, `cargo test`, ESLint + Prettier; new: POSIX `sh` + `curl` smoke script `deploy/check.sh` |
| Config file | `app/package.json`, `app/playwright.config.ts`, `server/Cargo.toml` |
| Quick run command | `npm --prefix app run lint && npm --prefix app run format:check` |
| Full suite command | `RUMMAGE_DATA=fixture npm --prefix app run export:test && npm --prefix app test && cd server && cargo test --workspace --locked`, plus the image smoke job |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| DEPL-01 | Compose parses; four services each expose a tag variable | script | `docker compose --project-directory . -f compose/edge.yml ... -f compose/rummage.yml config` in the infra repo copy; `find_tag_var` loop | Wave 0 (new file) |
| DEPL-02 | SPA fallback, cache headers, gzip, 404 behaviour | container smoke | `sh deploy/check.sh --web http://localhost:8181 --data http://localhost:8182` | Wave 0 |
| DEPL-02 | COOP/COEP on every response, `Authorization` never in logs | live smoke + canary | `sh deploy/check.sh --live https://rummage-staging.infinite-sidequests.dev --staging`; log grep | Wave 0 |
| DEPL-03 | `/img/` MISS then HIT, rejects (POST, `.html`) | container smoke (rejects) + live (one real fetch) | `check.sh` | Wave 0 |
| DEPL-04 | Staging HTTPS with noindex; Kuma monitor | live smoke; Kuma manual | `check.sh --live --staging`; user confirms Kuma | manual part |
| DEPL-05 | Lint, tests, export build on every push | CI | `npm --prefix app run lint`, `format:check`, `typecheck`, `test`, `export`; `cargo fmt/clippy/test` | partly exists (`ci.yml`) |
| DEPL-06 | Gate skips when nothing changed; failure pushes nothing | workflow run (`workflow_dispatch`, `force` on and off) | read the run log; `imagetools inspect :dumps-<hash12>` | Wave 0 |
| DEPL-07 | Push to `main` dispatches web to staging | workflow run + poll | `curl https://rummage-staging…/build.txt` equals the commit | Wave 0 |
| DEPL-08 | `docs/operations.md` exists with deploy, log rotation (backup restore in Phase 6) | review | file present, sections present | Wave 0 |
| SORT-09 | Smooth fling-scroll, no blank rows, iPhone 14 Safari | **manual on device** | none (real-device human check on staging) | n/a |

### Sampling Rate
- **Per task commit:** `npm --prefix app run lint && npm --prefix app run format:check`; `sh -n deploy/check.sh`; `docker run --rm -v ...:ro nginx:alpine nginx -t` style config test for any edited nginx file.
- **Per wave merge:** CI-equivalent locally: `RUMMAGE_DATA=fixture npm --prefix app run export:test`, `npm --prefix app test`, `cargo test --workspace --locked`, local image build and `check.sh`.
- **Phase gate:** all of the above green, staging and production live-checked, then the device checks.

### Wave 0 Gaps
- [ ] `deploy/check.sh` (container and live modes, canary log check)
- [ ] `"format:check": "prettier --check ."` in `app/package.json`
- [ ] `deploy/web/` and `deploy/data/` (Dockerfile + nginx.conf each)
- [ ] a compose parse and tag-variable check for the infra copy (script or documented command)

## Security Domain

`security_enforcement` is `false` in `.planning/config.json`, so the ASVS table is omitted. The controls that matter for this phase's scope:

| Pattern | STRIDE | Mitigation |
|---------|--------|------------|
| `Authorization` header recorded in logs | Information disclosure | No `$http_authorization` in any nginx `log_format`; Traefik header logging stays `drop` (default); canary check in CI and once live |
| `/img/` used as an open proxy or to reach other hosts | Tampering / SSRF | Fixed upstream host in `proxy_pass`; path regex with image extensions only, `..` rejected, GET/HEAD only; `Authorization`/`Cookie`/`Referer` not forwarded |
| Dispatch token leakage or injection | Elevation | Token only through `env:`; `jq` builds the payload; input regexes identical to the infra repo's; token already scoped to the infra repo (D-14) |
| Unreviewed code reaching the VPS | Tampering | Infra repo's signed-commit gate stays intact; plans leave infra changes unpushed |
| Third-party Actions | Supply chain | Pin by commit SHA (existing `ci.yml` convention) |
| Rebrickable terms | Compliance | On-demand proxy only, no bulk fetch, `proxy_cache_lock`, single identifying User-Agent, attribution already in Settings |

## Sources

### Primary (HIGH confidence)
- Local rig run this session (Traefik v3.7.16 + nginx:alpine + the real CDN): routing, priority, headers middleware on 404s, cache behaviour, access-log canary
- `/home/reset/Coding/hetzner-deployment`: `docs/ONBOARDING-NEW-APP.md`, `docs/DEPLOY.md`, `docs/MONITORING.md`, `compose/edge.yml`, `compose/rummage-spike.yml`, `compose/flatmate.yml`, `compose/careshift.yml`, `scripts/deploy.sh`, `scripts/prune-images.sh`, `scripts/bootstrap-server.sh`, `.github/workflows/build-and-deploy.yml`, `deploy.yml`, `trivy-scan.yml`, `Makefile`, `.env.example`
- `/home/reset/Coding/rummage`: `deploy/spike/*`, `.github/workflows/{ci,spike-deploy}.yml`, `server/pipeline/src/{imgurl,fetch,swap}.rs`, `app/package.json`, `app/eslint.config.js`, `docs/storage-spike.md` (Headers, Phase 4 conclusion), `PROJECT.md` Part 4
- Rebrickable CDN `HEAD` responses (dump `Last-Modified`, image `Cache-Control`/`ETag`, 404 `no-cache`)

### Secondary (MEDIUM confidence)
- doc.traefik.io: logs-and-accesslogs (headers `defaultMode` is `drop`), headers middleware labels, rules-and-priority (`PathPrefix` semantics)
- github.com/actions/delete-package-versions README (inputs, `ignore-versions` on names, Admin role requirement)
- docs.github.com container registry (private by default; `org.opencontainers.image.source` linking)
- docs.podman.io podman-run (`--log-driver` default `journald`, `--log-opt` names)
- docs.github.com notifications for workflow runs (via search summary)

### Tertiary (LOW confidence)
- GitHub 60-day scheduled-workflow disablement (recalled, not fetched)
- CX22 disk size, VPS Podman log driver (not observed)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - nginx and Traefik run locally; compose parse and tag-var discovery run against the infra repo's own script
- Architecture: HIGH for web/data/img/routing; MEDIUM for the nightly gate and retention (design verified in parts, API permission not)
- Pitfalls: HIGH for the nginx and Traefik ones (each reproduced); MEDIUM for the operational ones (disk, log driver)

**Research date:** 2026-11-30
**Valid until:** 2026-12-30 (GitHub Action SHAs and the nginx:alpine tag move faster; re-check them when pinning)
