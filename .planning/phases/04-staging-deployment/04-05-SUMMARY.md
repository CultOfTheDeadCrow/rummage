---
phase: 04-staging-deployment
plan: 05
subsystem: infra
tags: [staging, ghcr, traefik, nightly-data, runbook, device-check]
requires:
  - phase: 04-staging-deployment (plans 04-01 to 04-04)
    provides: web and data images, infra stacks, Deploy and Nightly data workflows, deploy/check.sh
provides:
  - docs/operations.md, the 13-section runbook for both environments
  - Live staging at https://rummage-staging.infinite-sidequests.dev (web, data, /img/ proxy) deployed through the image flow
  - Private GHCR packages rummage-web and rummage-data with the package grants
  - SORT-09 device check passed on iPhone 14 and iPad
  - Pipeline skips sets with unknown parts, colours or dangling inventories instead of aborting the build
affects: [04-06 promote and spike teardown, Phase 5, Phase 6]
tech-stack:
  added: []
  patterns:
    - "Traefik selects the backend network via --providers.docker.network; services never set traefik.docker.network"
    - "A set that cannot be built is skipped with a warning; the nightly publishes the rest"
key-files:
  created:
    - docs/operations.md
  modified:
    - server/pipeline (inventory, build loop, sets_cli test)
    - deploy/check-infra.py
    - app (PartImage)
key-decisions:
  - "A set whose inventory names an unknown part or colour is skipped with a warning (user chose skip)"
  - "DanglingInventory is also skipped in the build; inventory::listed() keeps such sets so the build loop warns. Supersedes Phase 1 decision A4 for the build only; expand() still errors"
  - "Traefik backend network is set once on the Traefik provider (--providers.docker.network=hetzner-deployment_edge); every traefik.docker.network label is removed (user chose this)"
  - "DATA_RETENTION_MODE stays unset (dry-run); 04-06 decides whether to switch to apply"
requirements-completed: [DEPL-02, DEPL-03, DEPL-06]
duration: live session (about one day, mostly waiting on CI and the user)
completed: 2026-11-30
status: complete
commits: 7
plan_head_before: d98106c35c4d455eacc2c4c30ded63e9f512caba
plan_head_after: cdbaf4d49c454752e58ab572cdbfe5844c1cf0a0
actuals:
  tokens: 40000
  tasks: 3
  commits: 7
---

# Phase 4 Plan 05: Staging go-live and device check Summary

Staging is live over HTTPS through the existing Traefik, deployed by the Deploy and Nightly data workflows alone, and the real app passed the SORT-09 fling-scroll check on an iPhone 14 and an iPad.

Device check: pass (SORT-09)

(`plan_head_after` above is the head before this SUMMARY's own commit; `commits: 7` includes that SUMMARY commit.)

## What was built

- **Task 1 (tracer), `1419513`**: `docs/operations.md`, 13 second-level sections, no trademark, `sh deploy/smoke.sh` ends `smoke ok`.
- **Task 2 (live)**: first publish to staging.
- **Task 3 (live, blocking-human)**: device check, see below.
- Runbook follow-up `cdbaf4d`: Troubleshooting gained two notes (plain `make up` on the VPS before the first Promote; Traefik network selection). 13 headings, 0 trademark hits.

## Commits

This repo: `1419513`, `3e08abd`, `fb7608e`, `7f7e818`, `cb8dc7d`, `cdbaf4d` and this SUMMARY's commit.
External repo (hetzner-deployment, signed by the user): `dbe5797`.

## Task 2: first publish (verified 2026-11-30)

- origin/main = `cb8dc7d` (the user pushed on request; later pushes carried `3e08abd`, `fb7608e`, `7f7e818`, `cb8dc7d`).
- **Web tag**: `Deployed rummage-web-staging @ sha-cb8dc7d` (Deploy run 46443888083, all green including verify-staging; earlier deploy `sha-fb7608e`).
- **Data tag**: `Deployed rummage-data-staging @ 2026-11-30-13e82830bbb6` (Nightly run 46432744775, fully green). Staging `/data/build.txt` serves `2026-11-30-13e82830bbb6` (re-confirmed during this run).
- **Live check**: `sh deploy/check.sh --live --web https://rummage-staging.infinite-sidequests.dev --data https://rummage-staging.infinite-sidequests.dev --build-id <origin/main> --wait 600` gave 21 PASS and `rummage checks ok`, including `/img/parts/elements/6593118.jpg: 200 image/jpeg, x-cache-status HIT`, COOP, COEP, noindex, data cache headers and gzip. Re-run read-only at the end of this plan: `rummage checks ok`.
- **Retention verdict**: `retention dry-run: keep 2, would delete 0`. GITHUB_TOKEN can list the package (not refused). `DATA_RETENTION_MODE` stays unset (dry-run); plan 04-06 decides on `apply`.
- **Packages**: `rummage-web` and `rummage-data` exist and are private; `hetzner-deployment` has Read on both; `rummage` has Admin on `rummage-data`.
- **Skipped sets in the published data**: 2 (`75945-1` and `76475-1`, part `51591pat0001` not in parts.csv).
- **Nightly gate, "nothing to publish" path NOT observed.** Rebrickable's dump CDN served two alternating generations within minutes (inventories.csv 905,887 vs 905,260 bytes; inventory_minifigs.csv 523,100 vs 522,451; elements.csv 2,903,668 vs 2,903,950). Each unforced run saw a changed hash and correctly republished (tags `13e82830bbb6` and `98092dd1650d` alternated). Known behaviour, not a defect; the gate itself is unit-tested. Follow-up idea: fetch the dumps twice and require matching hashes before trusting them.

## Task 3: device check (user report, 2026-11-30, iPhone 14 and iPad, installed from the Home Screen)

- Build stamp `fb7608e`, then `cb8dc7d` after reopen; Rebrickable attribution present.
- Set 75419-1, light-grays pile (about 285 rows): fling-scroll smooth, no blank rows (SORT-09).
- Part images load (after `cb8dc7d`).
- Counts survive swiping the app away.
- `/set/75419-1` opened directly in Safari shows the app's "this set isn't on this device" screen, so the deep-link fallback works. The set is absent only because iOS keeps home-screen app storage separate from Safari (expected; step 6 of the plan assumed shared storage).
- iPad: installed, side rail appears in landscape.
- The user first opened the old spike home-screen icon (build `ef42e73`), which has the same name and icon; resolved by installing from rummage-staging. Worth remembering when the spike is torn down in 04-06.

## Deviations from Plan

### Auto-fixed Issues (found live)

**1. [Rule 1 - Bug] Unknown part or colour in an inventory aborted the whole build**
- **Found during:** Task 2 (nightly), set 75945-1 / part 51591
- **Fix:** the set is skipped with a warning (user chose "skip the set").
- **Commit:** `3e08abd`

**2. [Rule 1 - Bug] Dangling inventory (minifig or sub-set without inventory) aborted the build**
- **Found during:** Task 2 (nightly), Build-a-Mini-2022 / fig-018331. Root cause: dumps fetched mid-regeneration, alternating generations.
- **Fix:** DanglingInventory is skipped in the build too; `inventory::listed()` keeps such sets so the build loop warns. This SUPERSEDES Phase 1 decision A4 for the build; `expand()` still errors and its unit tests stand; the sets_cli test was updated.
- **Commit:** `fb7608e`

**3. [Rule 1 - Bug] Traefik routed rummage-data-staging to its private network (/data/ 504)**
- **Found during:** Task 2, after the 14:03 redeploy. Compose prefixes network names, so the `traefik.docker.network=edge` label never matched; Traefik fell back to a random network and used the private rummage network address (10.89.3.5).
- **Fix (infra repo, external):** `--providers.docker.network=hetzner-deployment_edge` in `compose/edge.yml` and every `traefik.docker.network=edge` label removed from all stacks (user chose this). Commit `dbe5797` in `~/Coding/hetzner-deployment`, signed by the user, applied on the VPS by the user with `up -d --no-deps --pull never <7 running services>`. Traefik log afterwards: 0 "Could not find network" warnings, data traffic to the edge address.
- **Rummage side, `7f7e818`:** `deploy/check-infra.py` now requires the provider flag and rejects any `traefik.docker.network` label (mutation-tested both ways).

**4. [Rule 1 - Bug] Production tiles never loaded part images**
- **Found during:** Task 3. Phase 3 D-17 kept placeholders until `/img/` was served, and no Phase 4 plan had switched `PartImage` over.
- **Fix:** `PartImage` loads the part's own `/img/` URL in production. Device check: no images before, images after.
- **Commit:** `cb8dc7d`

### Plan adjustments

- Task 1 acceptance was met at `1419513`; the two extra Troubleshooting notes (`cdbaf4d`) were requested after the live Traefik incident.

## Verification

- Runbook: 13 `## ` headings, `grep -ci lego docs/operations.md` is 0, `sh deploy/smoke.sh` ended `smoke ok` at Task 1.
- Live: `deploy/check.sh --live` ended `rummage checks ok`; `/data/build.txt` is `2026-11-30-13e82830bbb6`; the part image reports `x-cache-status HIT`.
- Device check: pass (SORT-09), see Task 3.
- Not satisfied literally: the plan's step 5 (third nightly run must skip) was not observed, see above.

## Issues and follow-ups

- **Open (cosmetic, not fixed):** on the installed iPhone app the add-set text field and its label sit inside iOS's status-bar blur band (not overlapping the clock, but blurred). `add.tsx` already uses `Math.max(HEADER_TOP, insets.top + space.l)`. Suspected causes: `insets.top` resolving to 0 on web, or the blur band exceeding the safe-area inset. Candidate for `/gsd-quick` or Phase 5.
- Nightly gate flaps while Rebrickable's CDN alternates dump generations: consider fetching twice and requiring matching hashes.
- Two sets are missing from the published data (`75945-1`, `76475-1`, part `51591pat0001` absent from parts.csv); check whether a later dump adds the part.
- Web `sha-` images are not pruned in GHCR (RESEARCH Open Question 5), unchanged.
- The Phase 3 deferred test is closed by this device check; 04-06 records it in `03-UAT.md` and REQUIREMENTS.md (SORT-09 is intentionally not marked here).
- Until the first Promote, a plain `make up` on the VPS fails pulling the production images; documented in the runbook.

## Requirements

- Complete: DEPL-02 (web container live and checked on staging), DEPL-03 (`/img/` proxy live, images load on device), DEPL-06 (nightly published through the image flow, old data stays on failure).
- Partial, left unchecked: DEPL-04 (Kuma monitors and production come in 04-06), DEPL-07 (sync image arrives in Phase 6), DEPL-08 (backup restore arrives in Phase 6).
- SORT-09: not marked here; 04-06 closes it.

## Known Stubs

None.

## Threat Flags

None. The Traefik network change narrows exposure (the data service is no longer routed over its private network address); `check-infra.py` now guards it.

## Self-Check: PASSED

All six repo commits (`1419513`, `3e08abd`, `fb7608e`, `7f7e818`, `cb8dc7d`, `cdbaf4d`) exist as ancestors of HEAD; `docs/operations.md` exists; `deploy/check.sh --live` re-run passed.
