---
phase: 02-app-skeleton-and-storage-spike
plan: 06
subsystem: spike-data
tags: [synthetic-set, spike-data, nginx, wasm, playwright, checkpoint]
requires:
  - phase: 02-app-skeleton-and-storage-spike
    provides: "02-03 spike image and check-headers.sh, 02-05 /spike page"
provides:
  - "buildSyntheticSet: pure seeded generator of the 1,500-row worst-case set"
  - "build-spike-data.mjs: builds deploy/spike/data/v1 from a pipeline out/v1"
  - "deploy/spike/data/v1: the six committed spike data files"
affects: [02-07, 02-08]
plan_head_before: 4ce4608e18e70bc7ec3b45a3544695ae778e53f6
plan_head_after: PARTIAL (Task 1 commit 0ea21f3; this file is committed after it)
key-files:
  created:
    - app/src/spike/syntheticSet.ts
    - app/src/spike/__tests__/syntheticSet.test.ts
    - app/scripts/build-spike-data.mjs
    - deploy/spike/data/v1/meta.json
    - deploy/spike/data/v1/families.json
    - deploy/spike/data/v1/categories.json
    - deploy/spike/data/v1/sets/index.json
    - deploy/spike/data/v1/sets/31388-1.json
    - deploy/spike/data/v1/sets/SYNTH1500-1.json
  modified:
    - app/e2e/spike.spec.ts
    - deploy/spike/README.md
requirements-completed: []
status: checkpoint
checkpoint: "Stopped at Task 2 (checkpoint:human-action, gate blocking). Tasks 2 and 3 not started."
---

# Phase 2 Plan 06: Spike data, go-live and device round 1 (PARTIAL, checkpoint at Task 2)

**Task 1 is done and committed: the worst-case set, the spike data directory and a local image that serves both with the spike headers. Tasks 2 (go-live) and 3 (device round 1) need the user and are not done.**

## Task 1 results

Commit: `0ea21f3` (`feat(02-06): synthetic worst-case set, spike data builder and committed spike data`).

- `buildSyntheticSet` (erasable TypeScript, local mulberry32, no value imports) is imported by `build-spike-data.mjs` through Node 24's built-in type stripping. Node prints a harmless `MODULE_TYPELESS_PACKAGE_JSON` warning because `app/package.json` has no `"type"`; it was left alone rather than changing the package type for the whole app.
- Unit tests (7) pass: 1,500 rows and 1,500 distinct keys, sorted, quantities 1 to 20, `checkSetFile` null, key order equal to the 1403-1 fixture, equal output for equal seeds, different output for seed 1, the throw naming 10, and crossing-extension of a small pool.
- `build-spike-data.mjs` refuses `--out` inside `--from` or `out/v1` (checked: exit 1 with a message), prints each file and size, exits 1 on a broken invariant.

### Reproducibility

Two runs of `node app/scripts/build-spike-data.mjs --from /home/reset/Coding/rummage/out/v1` gave the same hash:

```
13f2c9c3454fafc9e5b4c3c8fafb9eb79e652c6e6c478f364021eef8e05a838e  deploy/spike/data/v1/sets/SYNTH1500-1.json   (run 1)
13f2c9c3454fafc9e5b4c3c8fafb9eb79e652c6e6c478f364021eef8e05a838e  deploy/spike/data/v1/sets/SYNTH1500-1.json   (run 2)
```

Note: the default `--from` is `<repo>/out/v1`, which is gitignored and only exists after a local pipeline run. In this worktree it was run with `--from` pointing at the main checkout's `out/v1` (read-only).

### Sizes (bytes)

| File | Size |
|---|---|
| meta.json | 65 |
| families.json | 1,030 |
| categories.json | 3,903 |
| sets/31388-1.json | 91,301 |
| sets/SYNTH1500-1.json | 364,181 |
| sets/index.json | 2,367,405 (real index 2,367,295 plus the one appended entry; 21,388 entries) |

`git ls-files deploy/spike/data/v1` lists exactly these six files (dispatch route: data is committed, as chosen in plan 02-03).

### Local image check

`podman build -f deploy/spike/Dockerfile --build-arg BUILD_ID=local-spike-data -t rummage-spike:local .` built, container run on port 8181, stopped afterwards (nothing left running).

- wasm path found in the image: `/assets/node_modules/expo-sqlite/web/wa-sqlite/wa-sqlite.5e61fe84c4a4f49e0b1a33661b45c791.wasm`
- `sh deploy/spike/check-headers.sh http://localhost:8181 <wasm path> /data/v1/sets/SYNTH1500-1.json /data/v1/sets/31388-1.json` output (exit 0):

```
PASS root: 200 html, no-cache, COOP, COEP, noindex
PASS deep link /spike falls back to the document
PASS /?coi=off has no COOP and no COEP
PASS /data/v1/meta.json: 200 json, COEP, max-age=3600
PASS missing data file is 404 and not index.html
PASS /data/v1/sets/index.json is gzip encoded
PASS manifest: 200, application/manifest+json, no-cache
PASS bundle /_expo/static/js/web/__expo-metro-runtime-b6df207378fad70f7d5676de945fdb11.js: 200, immutable, COEP
PASS extra /assets/node_modules/expo-sqlite/web/wa-sqlite/wa-sqlite.5e61fe84c4a4f49e0b1a33661b45c791.wasm: 200, COEP
PASS extra /data/v1/sets/SYNTH1500-1.json: 200, COEP
PASS extra /data/v1/sets/31388-1.json: 200, COEP
spike headers ok
```

(`check-headers.sh` also asserts `Content-Type: application/wasm` for any `*.wasm` extra path, so the wasm content type passed.)

### Verify commands

1. `npm --prefix app test -- src/spike/__tests__/syntheticSet` plus build and the python assertions: pass, prints `spike data ok`.
2. Local image and `check-headers.sh`: pass, prints `spike headers ok`.
3. `RUMMAGE_DATA=fixture npm --prefix app run export:test` then `RUMMAGE_DATA=fixture npm --prefix app run e2e -- e2e/spike.spec.ts`: 10 of 10 Playwright tests pass, including the new SYNTH1500-1 case. (`RUMMAGE_DATA=fixture` is needed in a worktree because `metro.config.js` reads a data directory during export.)
4. `eslint`, `tsc --noEmit` and `prettier` on the touched app files: clean.

## Deviations from Plan

None for Task 1 beyond environment handling: the generator was run with an explicit `--from` against the main checkout's `out/v1`, and export/e2e were run with `RUMMAGE_DATA=fixture`.

## Checkpoint: Task 2 not started

Task 2 (`checkpoint:human-action`, gate blocking) needs the user's accounts: DNS A record for `rummage-spike.infinite-sidequests.dev`, repository access in hetzner-deployment, the `INFRA_DISPATCH_TOKEN` secret, pushing this repo and hetzner-deployment (the infra commit from plan 02-03 is still unmade: GPG signing needs the user), running the "Spike deploy" workflow and making the GHCR package public. Nothing was pushed and no workflow was run.

## Device round 1

Not collected yet (Task 3 depends on Task 2).

## Round-1 build stamp

Not deployed yet.
