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
plan_head_after: "Task 1 commit 0ea21f3; Tasks 2 and 3 produced no code commit; this file is committed after them"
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
key-decisions:
  - "rummage repository is PRIVATE (user decision): GitHub only shares a private repo's reusable workflows with private repos, so a public rummage could not call hetzner-deployment's build-and-deploy.yml (error: workflow was not found). Phase 4 inherits this."
  - "Task 1 work was merged to main early (bd7a923) and main pushed to origin with user approval so the CI build contained the spike data."
follow-ups:
  - "hetzner-deployment: a per-deploy GITHUB_TOKEN login on the VPS for private GHCR packages is written and staged there (not yet committed or deployed); the first deploy failed on the private-package pull."
  - "iPad step 7 checksum was not pasted (user reported steps 5 to 10 'all done and green'); round 2 needs the current iPad fingerprint read off the device before it starts."
  - "Only one benchmark Markdown was pasted per device (the plan asks for two runs)."
status: complete
---

# Phase 2 Plan 06: Spike data, go-live and device round 1

**All three tasks are done: the worst-case set and spike data are committed, the spike host is live with the right headers, and device round 1 is recorded for the installed iPhone 14 and iPad (A16), both standalone. Every engine passed the scorecard on both devices; expo-sqlite fails without cross-origin isolation.**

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

## Task 2: spike host live (complete)

Task 2 (`checkpoint:human-action`) needed the user's accounts and produced no code commit; the user did the account steps and the orchestrator verified the result.

### Route events

- Task 1's work was merged to main early (`bd7a923`) and main was pushed to origin, with the user's approval, so the CI build had the spike data.
- The hetzner-deployment spike commit was rebased onto `bbdb943` and pushed by the user; the infra commit is now `333ffb3` (it was `a12fae5`).
- The user made the `rummage` repository private. GitHub only shares a private repository's reusable workflows with private repositories, so a public `rummage` could not call hetzner-deployment's `build-and-deploy.yml` (error: "workflow was not found"). Phase 4 inherits this.
- The first deploy failed at the VPS pull of the private GHCR package (`unable to retrieve auth token: invalid username/password: unauthorized`). The user then got the deploy green (package visibility and pull auth handled by the user). A per-deploy `GITHUB_TOKEN` login for private packages was proposed for hetzner-deployment as a separate change.

### Live verification

- `check-headers.sh` against `https://rummage-spike.infinite-sidequests.dev` with the wasm path and both data files: 11/11 PASS, `spike headers ok`.
- `/data/v1/meta.json`: `{"dataVersion":"2026-11-28","generatedAt":"2026-11-28T11:14:52Z"}`.
- Build stamp in the live settings chunk: `bd7a9234deeecb6b0fcc9b3fa316967d57bb2aeb`.

## Round-1 build stamp

`bd7a9234deeecb6b0fcc9b3fa316967d57bb2aeb` (deployed at https://rummage-spike.infinite-sidequests.dev; the iPhone Run B Markdown below shows the same stamp).

## Device round 1

Task 3 status: complete for both devices (one iPad checksum not pasted, see below). Device numbers below are pasted verbatim from the user; nothing was estimated or filled in.

### iPhone 14 (iOS 27.2.1)

Model and OS come from the plan; the "Device (model and OS)" field was left blank on the device (`Device: (not entered)`). The user agent string reports `iPhone OS 18_7` with `Version/27.2`; this is recorded as pasted.

#### Round-1 run (Run B): installed Home Screen app, standalone yes

Markdown (06:42:16Z), verbatim:

```
## Storage spike run

- Device: (not entered)
- Date: 2026-11-29T06:42:16.702Z
- Build: bd7a9234deeecb6b0fcc9b3fa316967d57bb2aeb
- User agent: Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1
- Home-screen app (navigator.standalone): yes
- display-mode standalone: yes
- crossOriginIsolated: yes
- SharedArrayBuffer: yes
- Persistent storage granted: yes
- Storage estimate: 6.0 MB used of 39321.6 MB
- sqlite-default: journal mode applied: delete
- sqlite-memory: journal mode applied: memory

## Results

### 31388-1

| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dexie | 13.9 ms | 39.2 ms | 1.4 ms | 17.9 ms | 2.4 ms | 1.1 ms | 4.9 ms | 1.0 ms | 1.6 ms | 9.1 ms | 20.7 ms | yes |
| sqlite-default | 10.3 ms | 39.2 ms | 1.4 ms | 24.8 ms | 6.8 ms | 2.6 ms | 5.2 ms | 0.8 ms | 1.7 ms | 4.9 ms | 21.9 ms | yes |
| sqlite-memory | 7.3 ms | 39.2 ms | 1.4 ms | 14.0 ms | 3.3 ms | 1.5 ms | 3.7 ms | 0.4 ms | 0.6 ms | 3.8 ms | 15.2 ms | yes |

### SYNTH1500-1

| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dexie | 13.9 ms | 39.4 ms | 2.6 ms | 70.0 ms | 7.7 ms | 5.0 ms | 5.3 ms | 0.8 ms | 1.4 ms | 15.6 ms | 21.3 ms | yes |
| sqlite-default | 10.3 ms | 39.4 ms | 2.6 ms | 75.6 ms | 11.3 ms | 6.3 ms | 8.5 ms | 0.6 ms | 1.1 ms | 6.4 ms | 21.1 ms | yes |
| sqlite-memory | 7.3 ms | 39.4 ms | 2.6 ms | 71.9 ms | 10.9 ms | 5.7 ms | 6.9 ms | 0.5 ms | 0.9 ms | 4.3 ms | 16.6 ms | yes |

## Scorecard

| variant | tap < 16 ms (p95) | load < 300 ms | reasons |
| --- | --- | --- | --- |
| dexie | PASS | PASS | - |
| sqlite-default | PASS | PASS | - |
| sqlite-memory | PASS | PASS | - |

## Survival fingerprints

| variant | sets | found | checksum |
| --- | --- | --- | --- |
| dexie | 2 | 40 | 459286bb |
| sqlite-default | 2 | 40 | 459286bb |

## Contract checks

- dexie: 7/7 passed
- sqlite-default: 7/7 passed
- sqlite-memory: 7/7 passed

Data: Rebrickable. Desktop or device numbers are measurements only.
```

Only one benchmark Markdown was pasted for the iPhone (the plan asks for two runs); recorded as-is.

#### Checklist answers (steps 4 to 9)

User's reply, verbatim: "5 yes, 6 yes, 7 working, 8 working both, 9 worked".

| Step | Question | Answer |
| --- | --- | --- |
| 4 | Survival fingerprints after two Record taps | dexie and sqlite-default both: 2 sets, 40 found, `459286bb` |
| 5 | Relaunch from the app switcher: fingerprints unchanged? | yes |
| 6 | Rapid relaunch (about a second): opens without error, unchanged? | yes |
| 7 | After more than a minute away, Record taps works without an IndexedDB-lost error? | working (no error). Fingerprints after the extra Record taps: `b2c0be71` (user, verbatim: "finmgerprints are b2c0be71"; taken as both engines, which matched at every earlier step) |
| 8 | Offline check in airplane mode | PASS for both engines |
| 9 | Persistence | already granted before tapping (`Persistent storage granted: yes`); the request "worked" |

#### Step 10: normal Safari tab, `/spike?coi=off` (06:48:21Z), verbatim

```
- Home-screen app (navigator.standalone): no
- display-mode standalone: no
- crossOriginIsolated: no
- SharedArrayBuffer: no
- Persistent storage granted: no
- Storage estimate: 3.7 MB used of 39321.6 MB

### 31388-1
| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dexie | 11.0 ms | 7.0 ms | 2.0 ms | 19.0 ms | 2.0 ms | 1.0 ms | 3.0 ms | 1.0 ms | 2.0 ms | 21.0 ms | 26.0 ms | yes |

### SYNTH1500-1
| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dexie | 11.0 ms | 8.0 ms | 2.0 ms | 70.0 ms | 8.0 ms | 5.0 ms | 6.0 ms | 1.0 ms | 1.0 ms | 13.0 ms | 24.0 ms | yes |

Scorecard: dexie PASS/PASS
Contract checks:
- dexie: 7/7 passed
- sqlite-default: 0/7 passed (every case: "The object is in an invalid state.")
- sqlite-memory: 0/7 passed (every case: "The object is in an invalid state.")
```

Screenshots of this run also show: "Run benchmark" ended with "Error: sqlite-default: The object is in an invalid state." and "Error: sqlite-memory: The object is in an invalid state."; airplane mode was ON during this run (page and data came from the Safari cache); timings are quantised to whole milliseconds (timer coarsening without cross-origin isolation).

#### Run A: Safari tab, NOT installed (baseline only, not the round-1 run)

A first run in a normal Safari tab (standalone no), kept as a non-standalone baseline. Persistent storage was not granted there. Markdown (06:38:13Z), verbatim:

```
- Home-screen app (navigator.standalone): no
- display-mode standalone: no
- crossOriginIsolated: yes
- SharedArrayBuffer: yes
- Persistent storage granted: no
- Storage estimate: 0.0 MB used of 39321.6 MB
- sqlite-default: journal mode applied: delete
- sqlite-memory: journal mode applied: memory

### 31388-1
| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dexie | 22.1 ms | 43.1 ms | 1.3 ms | 16.3 ms | 5.0 ms | 1.1 ms | 1.4 ms | 0.9 ms | 1.9 ms | 8.8 ms | 23.5 ms | yes |
| sqlite-default | 19.4 ms | 43.1 ms | 1.3 ms | 25.9 ms | 11.2 ms | 2.3 ms | 5.9 ms | 0.9 ms | 1.7 ms | 5.3 ms | 23.2 ms | yes |
| sqlite-memory | 6.0 ms | 43.1 ms | 1.3 ms | 13.2 ms | 3.5 ms | 1.5 ms | 1.9 ms | 0.4 ms | 0.8 ms | 8.6 ms | 14.8 ms | yes |

### SYNTH1500-1
| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dexie | 22.1 ms | 36.3 ms | 2.5 ms | 68.9 ms | 7.4 ms | 5.1 ms | 8.6 ms | 0.8 ms | 1.3 ms | 10.6 ms | 20.5 ms | yes |
| sqlite-default | 19.4 ms | 36.3 ms | 2.5 ms | 75.2 ms | 11.8 ms | 6.4 ms | 6.9 ms | 0.7 ms | 1.0 ms | 6.9 ms | 27.2 ms | yes |
| sqlite-memory | 6.0 ms | 36.3 ms | 2.5 ms | 76.0 ms | 11.2 ms | 5.8 ms | 6.5 ms | 0.6 ms | 0.9 ms | 6.6 ms | 19.1 ms | yes |

Scorecard: all three PASS/PASS. Contract checks: 7/7 for all three.
```

Screenshot of Run A after Record taps and Offline check: dexie 2 sets / 20 found / `546a72df`, Offline check PASS (20 taps written and restored); sqlite-default 2 / 20 / `546a72df`, Offline check PASS.

#### Last fingerprints (iPhone, baseline for round 2)

- dexie and sqlite-default: `b2c0be71` (sets and found counts not pasted).

### iPad (A16, iPadOS 26.2)

Model and OS come from the plan; the "Device (model and OS)" field was left blank on the device (`Device: (not entered)`). The user agent reports `Macintosh; Intel Mac OS X 10_15_7` with `Version/26.2`, because iPadOS Safari presents a desktop user agent by default; this is recorded as pasted. The user labelled the run "ipad".

#### Round-1 run: installed Home Screen app, standalone yes

Markdown (07:29:45Z), verbatim:

```
## Storage spike run

- Device: (not entered)
- Date: 2026-11-29T07:29:45.985Z
- Build: bd7a9234deeecb6b0fcc9b3fa316967d57bb2aeb
- User agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15
- Home-screen app (navigator.standalone): yes
- display-mode standalone: yes
- crossOriginIsolated: yes
- SharedArrayBuffer: yes
- Persistent storage granted: yes
- Storage estimate: 6.0 MB used of 39321.6 MB
- sqlite-default: journal mode applied: delete
- sqlite-memory: journal mode applied: memory

## Results

### 31388-1

| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dexie | 22.0 ms | 55.0 ms | 1.1 ms | 18.9 ms | 2.7 ms | 1.2 ms | 1.4 ms | 0.7 ms | 1.5 ms | 4.4 ms | 11.4 ms | yes |
| sqlite-default | 8.9 ms | 55.0 ms | 1.1 ms | 19.7 ms | 7.0 ms | 2.6 ms | 5.0 ms | 0.7 ms | 1.7 ms | 5.5 ms | 23.4 ms | yes |
| sqlite-memory | 4.4 ms | 55.0 ms | 1.1 ms | 16.5 ms | 3.7 ms | 1.6 ms | 2.8 ms | 0.4 ms | 0.6 ms | 4.8 ms | 14.0 ms | yes |

### SYNTH1500-1

| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dexie | 22.0 ms | 52.2 ms | 2.9 ms | 55.9 ms | 5.1 ms | 4.0 ms | 4.4 ms | 0.6 ms | 0.9 ms | 5.5 ms | 15.1 ms | yes |
| sqlite-default | 8.9 ms | 52.2 ms | 2.9 ms | 60.5 ms | 10.5 ms | 6.4 ms | 8.4 ms | 0.5 ms | 0.7 ms | 4.2 ms | 14.7 ms | yes |
| sqlite-memory | 4.4 ms | 52.2 ms | 2.9 ms | 65.7 ms | 10.0 ms | 6.0 ms | 7.3 ms | 0.4 ms | 0.6 ms | 3.8 ms | 21.6 ms | yes |

## Scorecard

| variant | tap < 16 ms (p95) | load < 300 ms | reasons |
| --- | --- | --- | --- |
| dexie | PASS | PASS | - |
| sqlite-default | PASS | PASS | - |
| sqlite-memory | PASS | PASS | - |

## Survival fingerprints

| variant | sets | found | checksum |
| --- | --- | --- | --- |
| dexie | 2 | 40 | 459286bb |
| sqlite-default | 2 | 40 | 459286bb |

## Contract checks

- dexie: 7/7 passed
- sqlite-default: 7/7 passed
- sqlite-memory: 7/7 passed

Data: Rebrickable. Desktop or device numbers are measurements only.
```

Screenshot taken right after the run (08:30 local) also shows:

- Survival: dexie and sqlite-default both 2 sets, 40 found, `459286bb`, and "Offline check: PASS (20 taps written and restored)" for both.
- "Since launch": "no stored set yet" for both dexie and sqlite-default. The spike sets were stored after this launch, so no relaunch measurement exists yet.

#### Checklist answers (steps 4 to 10)

User's reply for steps 5 to 10, verbatim: "ipad all done and green". No per-step Markdown was pasted for these steps.

| Step | Question | Answer |
| --- | --- | --- |
| 4 | Survival fingerprints after two Record taps | dexie and sqlite-default both: 2 sets, 40 found, `459286bb` |
| 5 | Relaunch from the app switcher: fingerprints unchanged? | yes (reported green) |
| 6 | Rapid relaunch (about a second): opens without error, unchanged? | yes (reported green) |
| 7 | After more than a minute away, Record taps works without an IndexedDB-lost error? | yes (reported green); new checksum not pasted |
| 8 | Offline check | PASS for both engines (screenshot; airplane mode state not stated) |
| 9 | Persistence | granted (`Persistent storage granted: yes`) |
| 10 | Normal Safari tab, `/spike?coi=off` | run, reported green; numbers not pasted |

#### Gap (iPad)

- The step-7 checksum was not pasted, so the plan's "last fingerprints from step 7" criterion is met for the iPhone only. Before round 2, read the current iPad fingerprint off the device and record it as the round-2 baseline.

### Findings so far (observations, not the engine pick)

These are the orchestrator's observations from the iPhone round, plus the iPad benchmark run. The engine pick is plan 02-07, not here.

- expo-sqlite on web needs `crossOriginIsolated` / `SharedArrayBuffer`. Without COOP and COEP (the `?coi=off` run) both SQLite variants fail entirely with `InvalidStateError` ("The object is in an invalid state."); dexie is unaffected. Choosing SQLite makes COOP/COEP a permanent constraint: the Phase 5 service worker must preserve the headers, and cross-origin images need CORP or CORS.
- The installed Home Screen app was granted persistent storage automatically (`Persistent storage granted: yes`); the Safari tab was not (Run A and the `?coi=off` run both `no`).
- Installed-app storage is separate from Safari-tab storage (different fingerprints: `459286bb` installed versus `546a72df` in the tab), as expected.
- dexie on SYNTH1500-1 had a tap max of 15.6 ms (p95 1.4 ms) in the installed app, a single stall close to the 16 ms budget; worth watching in round 2. All three variants passed the scorecard (tap p95 and load) in the installed run.
- iPad installed run: all three variants pass with wide margin. Worst tap p95 is 1.7 ms (sqlite-default, 31388-1) against the 16 ms budget; worst cold load is 10.5 ms (sqlite-default, SYNTH1500-1) against 300 ms. The largest tap max is 5.5 ms (dexie, SYNTH1500-1 and sqlite-default, 31388-1), so the iPhone's 15.6 ms dexie stall did not recur here.
- Across both devices the engines differ by a few milliseconds, far below either budget, so on speed alone the round does not separate them. sqlite-memory has the lowest tap p95 on both devices (0.6 to 0.9 ms); dexie has the fastest cold and warm loads on the real set.
- The iPad installed app was also granted persistent storage, and its fingerprint after two Record taps (`459286bb`) equals the iPhone installed-app fingerprint.

## Deviations from Plan (Task 3)

- One benchmark Markdown per device instead of two.
- iPad steps 5 to 10 were reported as a one-line "all done and green" instead of pasted results; the iPad step-7 checksum is missing (see Gap above).

## Self-Check: PASSED

- Commits `0ea21f3` and `5660c0d` are ancestors of HEAD.
- Tasks 2 and 3 produced no code commit; their facts are from the orchestrator's live verification and the user's device reports.
- Both devices reported standalone yes for the round-1 runs.
