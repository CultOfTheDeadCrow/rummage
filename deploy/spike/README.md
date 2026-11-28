# Storage spike deployment (Phase 2, throwaway)

Route: dispatch
Host: rummage-spike.infinite-sidequests.dev

## What it is

A static nginx image that serves the Rummage web export plus a few MB of catalog data under
`/data/v1/`, so the storage spike (expo-sqlite web against Dexie) can be measured on a real iPhone
and iPad over HTTPS. It is for measurement only.

- Anything the spike writes lives in each browser on this origin. It is never kept, never migrated
  and never carried to staging or production (RESEARCH Pitfall 9). Production uses a different
  host and a different database name.
- Every response carries `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy:
  require-corp` and `X-Robots-Tag: noindex`. Add `?coi=off` to a document URL to get that page
  without COOP and COEP, to test expo-sqlite without cross-origin isolation in a Safari tab.
- Data: Rebrickable (https://rebrickable.com). The spike page footer carries the attribution.

## Files

| File | Purpose |
|---|---|
| `Dockerfile` | build stage runs `expo export`, final stage is nginx with the export and `DATA_DIR` |
| `nginx.conf`, `headers.conf` | routes, cache rules, the COOP/COEP headers in every location |
| `check-headers.sh` | curl checks against a base URL |
| `../../.github/workflows/spike-deploy.yml` | the manual "Spike deploy" workflow |
| `data/v1/` | spike catalog data (generated and committed in plan 02-06, not by this plan) |

## One-time setup (done by hand, not by this repo)

1. DNS: an A record for `rummage-spike.infinite-sidequests.dev` pointing at the Hetzner server.
2. hetzner-deployment, Settings, Actions, Access: allow `CultOfTheDeadCrow/rummage` to use its
   reusable workflows.
3. A fine-grained personal access token with Contents read/write on `hetzner-deployment` only,
   saved in this repo as the Actions secret `INFRA_DISPATCH_TOKEN`.
4. After the first run, make the GHCR package `rummage-spike` public (the server pulls without a login).
5. Push the local commit in `hetzner-deployment` (`compose/rummage-spike.yml`, the `STACK_FILES` and
   `STACK` entries, the `RUMMAGE_SPIKE_*` lines in `.env.example`, the `deploy.yml` option) and add the
   same three `RUMMAGE_SPIKE_*` lines to the real `.env` on the server if the defaults should be
   overridden. The compose file has working defaults, so this is optional.

## Deploy

Actions tab, "Spike deploy", "Run workflow". The reusable workflow builds `deploy/spike/Dockerfile`
with `BUILD_ID=<commit sha>`, pushes `:latest` and `:sha-<short>` to
`ghcr.io/cultofthedeadcrow/rummage-spike`, then dispatches the deploy to the server.

The Docker build needs `deploy/spike/data/v1/` to exist in the checkout. Until plan 02-06 commits
it, a CI build fails at the `COPY ${DATA_DIR}` line; run the workflow only after that.

## Update deploy (D-07)

Commit the change, then run "Spike deploy" again. The new commit gives a new image tag
(`sha-<short>`) and a new build stamp (`EXPO_PUBLIC_BUILD_ID`), which the spike page shows. Reopen
the installed app on the device and compare the stamp. To redeploy an older tag, use the
hetzner-deployment "Deploy" workflow with service `rummage-spike` and the tag.

## Check it

```sh
sh deploy/spike/check-headers.sh https://rummage-spike.infinite-sidequests.dev
```

Local run of the same image (needs a data directory; the golden fixture works):

```sh
podman build -f deploy/spike/Dockerfile \
  --build-arg DATA_DIR=server/pipeline/tests/fixtures/expected \
  --build-arg BUILD_ID=local -t rummage-spike:local .
podman run -d --rm --name rummage-spike-local -p 8180:80 rummage-spike:local
sh deploy/spike/check-headers.sh http://localhost:8180
podman stop rummage-spike-local
```

## Phase 4 teardown

Remove everything this route added:

- This repo: `deploy/spike/`, `.github/workflows/spike-deploy.yml`, `.dockerignore` (if the real
  image does not use it), the `INFRA_DISPATCH_TOKEN` secret, and the committed `deploy/spike/data/`.
- hetzner-deployment: `compose/rummage-spike.yml`, `compose/rummage-spike.yml` in `STACK_FILES`
  (`scripts/deploy.sh`) and `STACK` (`Makefile`), the three `RUMMAGE_SPIKE_*` lines in `.env.example`
  and the real `.env`, the `rummage-spike` option in `.github/workflows/deploy.yml`.
- DNS: the `rummage-spike` A record. GHCR: the `rummage-spike` package. Actions Access: the grant for
  this repo, unless the production deploy reuses it.
- Browsers: clear site data for the spike origin on the iPhone and iPad.
