# Phase 4: Staging Deployment - Context

**Gathered:** 2026-11-30
**Status:** Ready for planning

<domain>
## Phase Boundary

The app, its set data and part images run on the real Hetzner server over HTTPS, behind the existing
Traefik v3.7 (`edge` network, `letsencrypt` HTTP-challenge resolver), deployed only through the
`hetzner-deployment` repo's image + dispatch flow. It has a staging and a production host with separate routers,
CI on every push, deploy on push to `main`, and a nightly data pipeline that publishes through the same image flow
and leaves the old data live on failure. It also covers `/docs/operations.md` for deploy and log rotation.
Backup restore and the sync container are Phase 6 (they complete DEPL-07 and DEPL-08).

The phase also carries one check from Phase 3: once staging is live, fling-scroll the biggest pile of the
1,500-part set in Safari on the reference iPhone 14 and confirm smooth scrolling with no blank rows. This closes
SORT-09 (deferred UAT test 1 in `.planning/phases/03-sorting-screen/03-UAT.md`).

</domain>

<decisions>
## Implementation Decisions

### Hosts, staging and production
- **D-01:** Production is `rummage.infinite-sidequests.dev` and staging is `rummage-staging.infinite-sidequests.dev`. These are flat
  subdomains like the spike's `rummage-spike`, each with its own HTTP-challenge certificate (no wildcard). Each host
  needs a DNS A record. — **Reversibility:** costly — an installed home-screen app and its IndexedDB data are tied to the origin;
  moving production later strands users' local counts until sync (Phase 6) exists.
- **D-02:** Every push to `main` builds the images and deploys them to **staging** automatically. **Production** is
  updated only by a manual `workflow_dispatch` "promote". It deploys the exact `:sha-<short>` image that was tested on
  staging, with no rebuild.
- **D-03:** Staging is **public, with `noindex`** (`X-Robots-Tag` and/or meta), the same as the spike. It has no basic
  auth, because it breaks iOS home-screen installs and Phase 5's service worker.
- **D-04:** Staging and production each have their **own copy of the data**. The nightly run updates staging's data.
  Production's data changes only when it is promoted, in the same way as app builds.

### Nightly data delivery
- **D-05:** `/data/v1/` is served by its **own `rummage-data` image and container**: nginx plus the pipeline's `out/v1`,
  about 473 MB in about 21k files. It sits behind a **higher-priority Traefik `PathPrefix(/data)` router** on each host. The
  web image never contains data. App deploys and data deploys are independent, and rolling back data means
  redeploying the previous data `:sha` (or date) tag. The cache headers DEPL-02 requires for `/data/v1/` (long cache on set
  files, short on `meta.json`, gzip/brotli) live in this container's nginx config.
- **D-06:** The nightly workflow downloads the dumps (Rebrickable's Downloads page, their preferred method per terms
  §5.1/§5.3). It compares their checksums with the last published set and **builds and publishes only when they
  changed**. If the pipeline fails, nothing is pushed or dispatched, so the old data stays live (the pipeline's own
  temp-dir swap also protects the output).
- **D-07:** GHCR keeps the **last 7 data images plus whatever production is running**. Pruning must never delete
  the tag production is on.
  — **Amended 2026-11-30 (UAT gap G-04-2):** GHCR keeps the **2 newest** data images instead of 7, plus every
  version tagged `production`, `production-next`, `production-prev` or `staging`, which are never deleted however
  old; the user set the repo variable `DATA_RETENTION_MODE` to `apply` on 2026-11-30, so pruning is live from the
  next nightly; reversibility: one-way per deleted version (Rebrickable offers only the current dumps), while the
  count itself is a one-line default in `deploy/ghcr-retention.sh`.
- **D-08:** Nightly failures are reported only through **GitHub Actions' failed-run email**. There is no Uptime Kuma push
  monitor for the job.

### Part images (`/img/`)
- **D-09:** `/img/` is an **on-demand nginx caching proxy** to `https://cdn.rebrickable.com/media/`. The pipeline already
  maps `cdn.rebrickable.com/media/X` to `/img/X` (`server/pipeline/src/imgurl.rs`), so the proxy reverses that one
  mapping. This follows Rebrickable's terms §5.2: hotlinking is allowed, "ideally with your own local cache/CDN", using the
  URLs from the CSV/API. — **Reversibility:** reversible.
- **D-10:** The cache is **long-lived and size-capped**: about 30 days inactive, a `proxy_cache` capped at a few GB, on its own
  volume so it survives container redeploys. Exact numbers are at Claude's discretion and must stay within the CX22's disk.
- **D-11:** **No bulk image fetching of any kind.** No pre-warming, no crawling, and the pipeline does not download images. Terms
  §5.2 forbid automating the bulk download of images (except the LDraw renders on the Downloads page), and §5.3 bans
  automated traffic. The proxy fetches only what a device asks for.
- **D-12:** Attribution: the terms ask for it as a courtesy, and the Settings/About Rebrickable footnote already provides it.
  Some catalog images come from LEGO and Rebrickable gives no guidance on them. This is accepted for a family app and
  recorded here only.

### Spike teardown and order of work
- **D-13:** The `rummage-spike` stack keeps running until staging passes its device checks (including the deferred
  SORT-09 fling-scroll). The **phase's final plan** then works through the teardown list in `deploy/spike/README.md`.
- **D-14:** **Reuse** the spike's `INFRA_DISPATCH_TOKEN` secret and the Actions access grant for the real deploy. Take
  them off the teardown list. Do not recreate them.
- **D-15:** Changes to `~/Coding/hetzner-deployment` (`compose/rummage.yml` with its own bridge network plus `edge`, Traefik
  labels, `scripts/deploy.sh` `STACK_FILES`, `Makefile` `STACK`, `.env.example`, `deploy.yml` service options, the
  `secrets/rummage_*.txt.example` files if any) are made as **local commits that the user reviews and pushes**. Plans
  never push that repo. This applies the standing rule: ask before touching the shared `edge` stack or anything foundry,
  monitoring, careshift, flatmate or matrix depend on.

### Claude's Discretion
- Exact cache sizes, inactivity times and `Cache-Control` values, within the DEPL-02 rules: long cache on hashed bundles and
  set files, `no-cache` on `index.html`, the manifest and the service worker, and a short cache on `meta.json`.
- How staging and production map onto compose services, image tags and `deploy.yml` options in the dispatch flow. It must
  respect D-02 and D-04.
- The CI job layout: extend the existing `ci.yml` jobs (`server`, `msrv`, `app`). Adding Prettier to the app lint is part of DEPL-05.
- The nightly schedule time, and where the last-published dump checksums are stored (for example a label on the data image
  or a small file in it).
- The Uptime Kuma monitors on each public URL (DEPL-04). The user configures Kuma itself.
- Keeping the `Authorization` header out of nginx and Traefik access logs from the start (Phase 6 depends on it).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` § "Phase 4: Staging Deployment": goal, success criteria, open decisions and notes (including the carried SORT-09 check)
- `.planning/REQUIREMENTS.md`: DEPL-01 to DEPL-08 (DEPL-07 and DEPL-08 complete in Phase 6), SORT-09
- `.planning/PROJECT.md`: constraints (no "LEGO" branding, Rebrickable attribution, security rules for the later sync endpoint, keep dependencies few)
- `PROJECT.md` (repo root): the original spec, Part 4 (deployment). It is the source of truth that `.planning/PROJECT.md` summarises

### Rebrickable terms (pasted by the user, 2026-11-30; rebrickable.com blocks automated reads)
- §5.1: the Downloads page (updated daily) is the preferred way to get catalog data; attribution is appreciated
- §5.2: hotlinking images is allowed, ideally through your own cache/CDN, using CSV/API URLs; automated bulk image downloads are not allowed (except the LDraw renders on the Downloads page); some images are LEGO's, with no guidance from Rebrickable
- §5.3: no automation tools or automated traffic beyond the API and the Downloads page

### The existing spike deployment (pattern to follow, then tear down)
- `deploy/spike/README.md`: route, host, manual setup, update deploy, **Phase 4 teardown list**
- `deploy/spike/Dockerfile`, `deploy/spike/nginx.conf`, `deploy/spike/headers.conf`, `deploy/spike/check-headers.sh`: nginx image and header-check pattern
- `.github/workflows/spike-deploy.yml`: working call to the infra repo's reusable `build-and-deploy.yml`
- `.planning/phases/02-app-skeleton-and-storage-spike/02-03-SUMMARY.md`: what the spike changed in the infra repo

### Infra repo (`~/Coding/hetzner-deployment`, the single source of truth for the VPS)
- `docs/ONBOARDING-NEW-APP.md`: the steps for adding an app stack (compose file, labels, STACK, secrets, DNS, Kuma, backups)
- `docs/DEPLOY.md`: how dispatch deploys work
- `.github/workflows/build-and-deploy.yml`: reusable workflow (inputs `image`, `context`, `dockerfile`, `service`, `build-args`; secret `INFRA_DISPATCH_TOKEN`; tags `:latest` and `:sha-<short>`)
- `compose/edge.yml`: Traefik v3.7, read only (do not edit without asking)
- `compose/rummage-spike.yml`: the spike stack, the closest template for `compose/rummage.yml`

### Existing CI and pipeline
- `.github/workflows/ci.yml`: existing `server` (fmt, clippy, test), `msrv` and `app` (lint, typecheck, Jest, export, Playwright) jobs
- `server/pipeline/src/imgurl.rs`: the CDN-to-`/img/` rewrite the proxy reverses
- `server/pipeline/src/fetch.rs`: dump download (HTTPS only, no redirects, 600 s timeout)
- `server/pipeline/src/swap.rs`: temp-dir swap that keeps the old output on failure (note the Phase 1 CR-01 residual in STATE.md concerns: close it before automating the pipeline)

### Carried check
- `.planning/phases/03-sorting-screen/03-UAT.md` § Deferred Follow-Ups: test 1, the SORT-09 fling-scroll on staging

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `deploy/spike/` nginx image and `check-headers.sh`: a starting point for the web and data images and for header checks (drop the COOP/COEP headers, which Dexie doesn't need)
- `.github/workflows/spike-deploy.yml`: the working dispatch call (`packages: write` on the job), to generalise for staging and production
- `app` scripts: `npm run export` (production web export), `export:test`, `lint`, `typecheck`, `test`
- The pipeline CLI (`server/pipeline`, Rust) builds `out/v1` from the dumps and already fetches them over HTTPS

### Established Patterns
- Image + dispatch deploys only: this repo never holds SSH credentials or rsyncs
- `/img/` URLs are same-origin by design (PIPE-07), so no third-party host ever reaches a device
- The settings build stamp `EXPO_PUBLIC_BUILD_ID` exists for the app-update survival test; set it to the commit sha in the real build
- A post-merge gate of `cd app && typecheck && lint && jest` plus `cargo test` (there is no package.json at the repo root)

### Integration Points
- Traefik labels on the new `compose/rummage.yml` services: a catch-all web router (priority 1) plus a higher-priority `PathPrefix(/data)` data router and the `/img/` proxy, per host
- `out/v1` (pipeline output) becomes the data image's build context in the nightly workflow
- Placeholders for failed images already exist in the app (Phase 3 D-18), so a proxy miss degrades gracefully

</code_context>

<specifics>
## Specific Ideas

- The production deploy must be the same bytes that were tested on staging. Promote by sha tag; never rebuild for production.
- Follow the spike's proven shape wherever possible rather than inventing a new deploy pattern. Staging/production is the first
  such split on this server, so keep it simple enough to copy for other apps later.

</specifics>

<deferred>
## Deferred Ideas

- Phase 5 note: prefetching a set's images when it is added is per-set and user-triggered through our `/img/` cache, which fits
  terms §5.2. Keep it per-set and rate-limited, and never prefetch catalogue-wide.
- An Uptime Kuma push heartbeat for the nightly job was considered and declined (D-08). Revisit if silent non-runs become a problem.

</deferred>

---

*Phase: 04-staging-deployment*
*Context gathered: 2026-11-30*
