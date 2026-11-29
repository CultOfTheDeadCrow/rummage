# Storage spike: expo-sqlite (web) vs Dexie

Status: decided

## Decision

- **Engine:** Dexie (IndexedDB) for the web build.
- **Journal mode:** not applicable. Journal modes are an expo-sqlite setting and expo-sqlite was not
  chosen.
- **Spares:** not stored locally. The spec's data model has no table for them; they are read again
  from the set file when a later screen needs them (RESEARCH A12).
- **Date:** 2026-11-29. The user's reply was "dexie, spares: not stored"; the date is that of the
  commit that recorded it (`58dfd1f`), because the reply itself carried no date.

Why, in plain terms: both engines passed every check on both devices. Taps and loads came in at a
small fraction of the budgets (worst tap p95 1.7 ms against 16 ms; worst cold load 11.3 ms against
300 ms), neither lost a count across closing the app, an app update and a device restart, and the
offline check passed for both. With a tie on everything that was measured, the user chose the one with
fewer moving parts. Dexie does not need special page headers (expo-sqlite failed 0 of 7 checks on the
iPhone without them), ships no wasm file or worker, and has a smaller attack surface. The cost is a
second implementation later if native builds come, because the same SQL would have served native. The
user said: "Dexie sounds better, with optional coop/coep activated", which is why the headers stay on
as hardening (see Headers).

The app database is `rummage` (the spike's own `rummage-spike*` databases are separate and are never
carried over). Schema changes go through the append-only version list in
`app/src/data/engines/dexie/schema.ts`; a test opens a version-1 database holding a set under a
version 2 and finds the set intact.

Data: Rebrickable (https://rebrickable.com). Every number below is a measurement, not catalogue data.

## Question

Which local storage does Rummage use on the web: `expo-sqlite` (wa-sqlite on OPFS, in a worker) or
IndexedDB through Dexie? PROJECT.md Part 2 ("Local storage") names four criteria, measured here on a
real iPhone and iPad running the installed Home Screen app:

| Criterion | Budget or test | Why |
|---|---|---|
| Writes per tap | strictly under 16 ms (p95) | one tap must feel instant, even in the largest pile |
| Loading a 1,500-part set | strictly under 300 ms | opening a big set must not wait |
| Survival | closing the app, rebooting the device, an app update | found counts must never be lost |
| Offline | correct with the network off | the app is meant to work fully offline |

## Method

One page, `/spike`, in a throwaway build runs the same code against every variant. The metrics are
defined by the harness (`app/src/spike/bench.ts`), not by hand:

| Metric | What is measured |
|---|---|
| tap | one awaited `setFound`, including the update of the set row (`updatedAt`, `partsFound`), which is what a real tap does. 100 taps, one per distinct part in a seeded order, skipping parts already at their required count so every sample is a real write. Reported as median, p95 and max |
| burst | 20 taps fired without awaiting, timed until the last one resolves. It exposes queueing. The result must also be consistent (`partsFound` equals the sum of found), otherwise the set counts as an error and fails both budgets |
| load | one `loadParts` call returning the in-memory array. Cold is the first call; warm is the median and p95 of 10 calls. "Since launch" is a load of a set stored earlier, after a relaunch. The database open is listed separately |
| add | fetch, parse and write, listed as three numbers. Not under a budget, only recorded |

Budgets are strict: a tap p95 of 16.0 ms or a load of 300.0 ms fails; 15.9 ms passes.

Sets, both served from the spike host under `/data/v1/sets/`:

| Set | Rows | Why |
|---|---|---|
| `31388-1` | 299 distinct rows, 1,536 pieces | a real set |
| `SYNTH1500-1` | 1,500 distinct (partNum, colorId) rows, quantities 1 to 20, seed 20261128 | the worst case: built from real rows of four large sets with a seeded generator, so the same file is produced every time |

Variants, always in this order:

| Variant | Engine | Journal mode applied (as reported by SQLite) |
|---|---|---|
| `dexie` | IndexedDB through Dexie | not applicable |
| `sqlite-default` | expo-sqlite, async API only | `delete` |
| `sqlite-memory` | expo-sqlite, async API only, `PRAGMA journal_mode=MEMORY` | `memory` |

Notes on reading the numbers:

- Each benchmark run starts from an empty benchmark database (the page recreates it), so a second
  run is independent of the first.
- Timer resolution: Safari coarsens `performance.now()`. In the installed app (cross-origin
  isolated) the values come with one decimal. Without isolation (the `?coi=off` run) they are whole
  milliseconds. One sample is never trusted; the harness reports the distribution.
- The survival panel (Record taps, fingerprint, Offline check) covers `dexie` and `sqlite-default`
  only. `sqlite-memory` has benchmark and contract results, but no survival or offline results.
- The fingerprint is an engine-independent checksum over `setNum:partNum:colorId:found` lines, so two
  engines holding the same data show the same checksum.
- Contract checks: every variant runs the same 7 repository cases.

## Devices

| Device | OS | Mode | Date of round 1 | Build stamp |
|---|---|---|---|---|
| iPhone 14 | iOS 27.2.1 | installed Home Screen app, standalone yes | 2026-11-29 | `bd7a9234deeecb6b0fcc9b3fa316967d57bb2aeb` |
| iPad (A16) | iPadOS 26.2 | installed Home Screen app, standalone yes | 2026-11-29 | `bd7a9234deeecb6b0fcc9b3fa316967d57bb2aeb` |

- Spike host: `rummage-spike.infinite-sidequests.dev` (deploy route: dispatch, see
  `deploy/spike/README.md`). Route on the page: `/spike`.
- The "Device" field on the page was left empty on both devices, so the model and OS above come from
  the plan, not from the pasted Markdown. The iPhone user agent reads `iPhone OS 18_7` with
  `Version/27.2`; the iPad presents a desktop user agent (`Macintosh; Intel Mac OS X 10_15_7`,
  `Version/26.2`), as iPadOS Safari does by default. Both are recorded as pasted.
- The installed app and a Safari tab have separate storage on the same origin (checksum `459286bb`
  installed against `546a72df` in the tab), so only installed-app runs are scored.
- Round 2 (update and reboot) will show a build stamp different from `bd7a923`. The commit that adds
  this file is that update build.

## Round 1 results

Round 1 produced one benchmark Markdown per device, not two. The plan asked for two runs each; what
was pasted is recorded here as it came, with nothing filled in. The pasted runs that contain their
own `## Scorecard` heading are indented as code instead of fenced, so this document keeps a single
Scorecard heading; their text is otherwise unchanged.

### iPhone 14 (iOS 27.2.1)

#### Installed Home Screen app (the round-1 run), 06:42:16Z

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

Checklist answers (user's reply, verbatim: "5 yes, 6 yes, 7 working, 8 working both, 9 worked"):

| Step | Question | Answer |
|---|---|---|
| 4 | Fingerprints after two Record taps | dexie and sqlite-default both: 2 sets, 40 found, `459286bb` |
| 5 | Relaunch from the app switcher, fingerprints unchanged? | yes |
| 6 | Rapid relaunch (about a second), opens without error and unchanged? | yes |
| 7 | After more than a minute away, Record taps works without an IndexedDB-lost error? | working, no error. Fingerprints after the extra taps: `b2c0be71` (the user's words: "finmgerprints are b2c0be71"; taken as both engines, which matched at every earlier step) |
| 8 | Offline check in airplane mode | PASS for both engines |
| 9 | Persistence | already granted before tapping; the request "worked" |

#### Safari tab, `/spike?coi=off` (step 10), 06:48:21Z

The page without COOP and COEP, in a normal Safari tab, verbatim. Airplane mode was on, so the page
and data came from the Safari cache. Whole-millisecond timings are the coarsened timer.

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

The page also showed "Error: sqlite-default: The object is in an invalid state." and the same for
`sqlite-memory` after "Run benchmark".

#### Safari tab, not installed (baseline only, not scored), 06:38:13Z

A first run in a normal Safari tab with the headers on (cross-origin isolated). Persistent storage
was not granted there. Verbatim:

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

### iPad (A16, iPadOS 26.2)

#### Installed Home Screen app (the round-1 run), 07:29:45Z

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

A screenshot taken right after the run also showed the same survival fingerprints (2 sets, 40 found,
`459286bb`) and "Offline check: PASS (20 taps written and restored)" for both engines. "Since launch"
read "no stored set yet" for both, because the sets were stored after that launch, so no relaunch
measurement exists for the iPad.

Checklist answers: the user's reply for steps 5 to 10 was "ipad all done and green". No numbers were
pasted for these steps.

| Step | Question | Answer |
|---|---|---|
| 4 | Fingerprints after two Record taps | dexie and sqlite-default both: 2 sets, 40 found, `459286bb` |
| 5 | Relaunch from the app switcher, fingerprints unchanged? | yes (reported green) |
| 6 | Rapid relaunch, opens without error and unchanged? | yes (reported green) |
| 7 | After more than a minute away, Record taps works without an IndexedDB-lost error? | yes (reported green). The new checksum was not pasted |
| 8 | Offline check | PASS for both engines (screenshot; the airplane-mode state was not stated) |
| 9 | Persistence | granted (`Persistent storage granted: yes`) |
| 10 | Normal Safari tab, `/spike?coi=off` | run and reported green; the numbers were not pasted |

Gaps to carry into round 2:

- iPad: no step-7 checksum and no `?coi=off` numbers were pasted. The iPhone `?coi=off` run is the
  evidence for the headers finding below. The current iPad fingerprint has to be read off the device
  before round 2 starts.
- Last fingerprint on the iPhone: `b2c0be71` for dexie and sqlite-default (sets and found counts not
  pasted). This is the value round 2 must see unchanged after the update and after the reboot.

## Round 2 results

Update and restart, on both devices (D-07). The update build was
`90c18a91f7cc036b8e230b074f381dfb69e424c5` (`90c18a9`), deployed through the "Spike deploy" action
after the user pushed main (`bd7a923..90c18a9`). Before asking, the live headers check passed and the
build stamp was found in the live chunks. At the end of round 1 the iPhone fingerprint was `b2c0be71`
for both engines.

### iPad (A16)

User replies, verbatim: "checksum ipad 459286bb", then "build confirmed, i didnt tap on 7, after
tapping it shows b2c0be71".

| Step | Answer |
|---|---|
| 0 | Baseline before the round-2 check: `459286bb`. Round-1 step 7 had no Record taps on the iPad ("i didnt tap on 7"), so no write was lost |
| 1 | New build shown: yes ("build confirmed", `90c18a9`) |
| 2 | Fingerprint after the update equals the baseline: yes (`459286bb`) |
| 4 | Record taps after the update works: yes, now `b2c0be71` (equal to the iPhone after the same number of taps) |
| 3 | Reboot: one more Record taps gave `df2e7042` (user: "fingerprint now df2e7042 on both devices", "after tapping"); after a device restart still `df2e7042` (user: "both df2e7042 after reboot, both devices") |

### iPhone 14

User replies, verbatim: "fingerprint now df2e7042 on both devices", "after tapping", "both df2e7042
after reboot, both devices".

| Step | Answer |
|---|---|
| 1 | New build `90c18a9` running: implied (the Record taps that produced `df2e7042` ran on the update build, and the user confirmed the build on the iPad; the iPhone stamp was not quoted separately) |
| 2 | Survives the update: yes. The write after the update started from `b2c0be71` and gave `df2e7042`, the same result as the iPad from the same start |
| 4 | Record taps after the update works: yes (`df2e7042`) |
| 3 | Reboot: after a device restart still `df2e7042` |

The iPhone's reading of `b2c0be71` right after the update was not quoted; it is inferred from the
deterministic result (same start, same taps, same checksum as the iPad).

### Result

Both devices: the new build was running, counts survived the update, Record taps worked after it, and
the counts (`df2e7042`, both engines) survived a device restart. No write was lost on either device
in rounds 1 or 2.

## Scorecard

Per device, from the installed-app run. The two budgets are scored by the harness; the other columns
are the user's checklist answers. "worst" is the larger of the two sets.

| device | variant | tap < 16 ms (p95) | load < 300 ms | survives close/reopen | rapid relaunch | background | offline | update | reboot |
|---|---|---|---|---|---|---|---|---|---|
| iPhone 14 | dexie | PASS (worst 1.6 ms) | PASS (worst cold 7.7 ms) | yes | yes | yes | yes | yes | yes |
| iPhone 14 | sqlite-default | PASS (worst 1.7 ms) | PASS (worst cold 11.3 ms) | yes | yes | yes | yes | yes | yes |
| iPhone 14 | sqlite-memory | PASS (worst 0.9 ms) | PASS (worst cold 10.9 ms) | not tested | not tested | not tested | not tested | not tested | not tested |
| iPad A16 | dexie | PASS (worst 1.5 ms) | PASS (worst cold 5.1 ms) | yes (reported) | yes (reported) | yes (reported) | yes | yes | yes |
| iPad A16 | sqlite-default | PASS (worst 1.7 ms) | PASS (worst cold 10.5 ms) | yes (reported) | yes (reported) | yes (reported) | yes | yes | yes |
| iPad A16 | sqlite-memory | PASS (worst 0.6 ms) | PASS (worst cold 10.0 ms) | not tested | not tested | not tested | not tested | not tested | not tested |

How to read it:

- "update" and "reboot" come from the second device round (see the results section above). "yes"
  means the fingerprint (`b2c0be71`, then `df2e7042` after more taps) was unchanged by the app
  update and by a device restart on that device, as the user reported it.
- "yes (reported)" on the iPad means the user said "all done and green" for steps 5 to 10 without
  pasting numbers. It is the user's word, not a recorded measurement.
- "background" is step 7: Record taps after more than a minute away, with no IndexedDB "connection
  lost" error (RESEARCH Pitfall 6). On the iPhone the user wrote "working".
- "offline" is the Offline check in airplane mode: 20 taps written and restored. On the iPhone it was
  PASS for both engines. On the iPad it was PASS for both engines (screenshot), with the airplane-mode
  state not stated.
- `sqlite-memory` is "not tested" in the survival, update and reboot columns because the survival
  panel runs `dexie` and `sqlite-default` only. It passed the benchmark and the 7 contract checks.
- On speed alone the round does not separate the engines: they differ by a few milliseconds, far below
  both budgets. `sqlite-memory` has the lowest tap p95 on both devices (0.6 to 0.9 ms). `dexie` has the
  fastest cold and warm loads on the real set (31388-1) on both devices.
- One thing to watch: `dexie` on SYNTH1500-1 on the iPhone had a tap max of 15.6 ms (p95 1.4 ms), a
  single stall close to the budget. It did not recur on the iPad (largest tap max there 5.5 ms).

## Headers

Input to Phase 4's COOP/COEP decision (RESEARCH Open Question 7).

| Question | Answer | Where it comes from |
|---|---|---|
| `crossOriginIsolated` in the installed app | yes on the iPhone and on the iPad (`SharedArrayBuffer` yes too) | the installed-app Markdown on each device |
| Did `expo-sqlite` work without cross-origin isolation (`/spike?coi=off`, Safari tab, iPhone)? | **No.** Both SQLite variants failed every case, 0/7 each, with "The object is in an invalid state." `dexie` was unaffected: PASS/PASS and a full contract run | the iPhone step-10 run |
| Did it work on the iPad without isolation? | not recorded: the user reported the step green but pasted no numbers | the iPad checklist reply |

What this changes:

- The desktop probe (headless Chromium, no COOP or COEP) ran the async `expo-sqlite` API fine, which
  suggested Phase 4 might not need the headers. **Safari does not agree**: on the iPhone, expo-sqlite
  needs the page to be cross-origin isolated.
- If SQLite is chosen, COOP and COEP become a permanent constraint. The Phase 5 service worker has to
  preserve the headers, and every cross-origin image or resource needs CORP or CORS. Expo's
  recommended `credentialless` value is not supported by Safari or iOS Safari, so the value has to be
  `require-corp`.
- If Dexie is chosen, no special headers are needed.
- Caveat on the `?coi=off` run: airplane mode was on, so the page and data came from the Safari cache.
  The run itself reported `crossOriginIsolated: no`, which is the condition under test.

### Phase 4 conclusion (Dexie chosen)

Dexie does not need COOP or COEP, so the headers are no longer a storage requirement and nothing in
the app depends on `crossOriginIsolated` now that expo-sqlite is gone. The spike page and its
Markdown report still print the value, as a diagnostic only. The whole Playwright suite runs against
a server that sends no COOP or COEP, and passes.

The user chose to keep them as optional hardening ("with optional coop/coep activated"):

- Phase 4 keeps the headers on the real host: the Traefik headers middleware with
  `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Never
  `credentialless`: Safari and iOS Safari do not support it.
- Phase 5's service worker passes the headers through on the responses it serves.
- If cross-origin images (for example Rebrickable part images) get in the way of `require-corp`,
  dropping COEP is the fallback. Nothing breaks, because storage no longer relies on isolation.
- The spike deploy's headers (`deploy/spike/`) and the optional `COI=1` mode of
  `app/scripts/serve-export.mjs` stay as they are.

## Trade-offs

Facts to weigh, not a recommendation. The pick is the user's.

| Factor | Dexie | expo-sqlite, default journal | expo-sqlite, `journal_mode=MEMORY` |
|---|---|---|---|
| Tap p95 on the devices | 0.9 to 1.6 ms | 0.7 to 1.7 ms | 0.6 to 0.9 ms |
| Cold load, real and worst-case set | 2.4 to 7.7 ms (iPhone), 2.7 and 5.1 ms (iPad) | 6.8 to 11.3 ms (iPhone), 7.0 and 10.5 ms (iPad) | 3.3 to 10.9 ms (iPhone), 3.7 and 10.0 ms (iPad) |
| Needs COOP and COEP | no | yes (failed without, on the iPhone) | yes (failed without, on the iPhone) |
| Shipped size | small | +641 KB wasm (314 KB gzip) and +138 KB worker (37 KB gzip) | same as default |
| Crash safety | IndexedDB transactions, not crash-tested in the spike | rollback journal | SQLite's documentation says a crash mid-transaction "will very likely" corrupt the file |
| Native builds later | web only: native would need a second implementation of the repositories | the same SQL could serve native | the same SQL could serve native |

- **Journal modes (expo-sqlite).** `PRAGMA journal_mode=WAL` is accepted but ignored on this VFS (it
  stays `delete`), so the default variant commits through a rollback-journal file. `MEMORY` and `OFF`
  are fast, but SQLite documents that a crash mid-transaction will very likely corrupt the database
  file. That conflicts with "never loses a count" until Phase 6 sync exists as a backup, so
  `sqlite-memory` is only an option if the user explicitly accepts that risk (RESEARCH Open Question 4).
  On the devices the default journal also passed, with p95 of 1.7 ms or less.
- **Shipped size.** The sizes above are from the probe export; only one engine survives the pick.
- **Native angle.** The same SQL and schema could serve native builds later. Dexie would need a second
  implementation behind the repository interface.
- **iOS reliability, Pitfall 5 (OPFS handles).** A quickly relaunched instance can fail to open the
  database. On the iPhone, rapid relaunch (about a second) opened without error with unchanged
  fingerprints. On the iPad it was reported green, without numbers.
- **iOS reliability, Pitfall 6 (Dexie "connection lost" after backgrounding).** After more than a
  minute away, Record taps worked on the iPhone with no error, on both engines. The iPad was reported
  green. Round 2 adds the update and a reboot on top of that.
- **Persistence.** The installed app on both devices was granted persistent storage by itself
  (`Persistent storage granted: yes`); the Safari tab was not.

Spares: the spec's data model has no table for them, so Phase 2 would keep spares out of local
storage (RESEARCH Assumption A12). They can be read again from the set file later; a future "spares"
screen would need a migration. This is confirmed with the user at the pick.

## Desktop baseline (not device data)

Two desktop datasets, both headless Chromium on Linux (WSL2). They say nothing about an iPhone or iPad.

### Research probe

Headless Chromium 1234, 1,500 distinct rows, 50 taps each, run twice (2026-11-28):

| Operation | expo-sqlite (default journal) | expo-sqlite `journal_mode=MEMORY` | Dexie |
|-----------|-------------------------------|-----------------------------------|-------|
| open (cold) | 39-44 ms | same | 5 ms |
| bulk insert 1,500 rows (one transaction) | 156-174 ms | 154-159 ms | 60-64 ms |
| tap, single UPDATE, awaited | median 8.6-13.1 ms, max 10.7-15.2 | 1.7 ms | median 0.8-0.9 ms, max 4 |
| tap, 2 statements in a transaction (part + set row) | median 17.2-17.7 ms | 3.0 ms | 1.4-1.5 ms (one `rw` transaction, two stores) |
| tap via a trigger that updates the set row | 13.4-17.1 ms | not run | n/a |
| load 1,500 rows | 9-9.6 ms | not measured | 12-15 ms |

Journal-mode run (tap / two-statement tap medians): default 9.2 / 17.2; `WAL` 9.5 / 18.7 and
`PRAGMA journal_mode` still returns `delete`; `synchronous=OFF` 12.4 / 17.0; `MEMORY`+`OFF` 2.3 / 3.5;
`TRUNCATE` 10.9 / 15.1; `PERSIST` 7.9 / 13.8; `OFF` 1.8 / 3.0; `MEMORY` (synchronous FULL) 1.7 / 3.0.
The cost is the rollback-journal file create, flush and delete per commit on OPFS, not `synchronous`.

### Plan 02-05 harness run on desktop

Headless Chromium 159, the small fixture sets 4535-1 (167 parts) and 4186868-1 (58 parts), 100 taps
and 10 warm loads, without COOP or COEP. These are not the 31388-1 and SYNTH1500-1 runs. Verbatim:

    ## Storage spike run

    - Device: Desktop headless Chromium on Linux (WSL2), not a device
    - Date: 2026-11-28T18:33:55.680Z
    - Build: test
    - User agent: Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.8154.6 Safari/537.36
    - Home-screen app (navigator.standalone): no
    - display-mode standalone: no
    - crossOriginIsolated: no
    - SharedArrayBuffer: no
    - Persistent storage granted: no
    - Storage estimate: 0.1 MB used of 10240.1 MB
    - sqlite-default: journal mode applied: delete
    - sqlite-memory: journal mode applied: memory

    ## Results

    ### 4535-1

    | variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
    | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
    | dexie | 1.8 ms | 14.1 ms | 0.2 ms | 7.5 ms | 3.3 ms | 3.4 ms | 3.8 ms | 1.5 ms | 1.8 ms | 3.1 ms | 30.0 ms | yes |
    | sqlite-default | 13.3 ms | 14.1 ms | 0.2 ms | 29.8 ms | 4.5 ms | 1.7 ms | 2.7 ms | 9.0 ms | 10.4 ms | 15.3 ms | 180.7 ms | yes |
    | sqlite-memory | 9.7 ms | 14.1 ms | 0.2 ms | 21.5 ms | 4.4 ms | 1.6 ms | 3.3 ms | 2.4 ms | 2.7 ms | 5.9 ms | 52.6 ms | yes |

    ### 4186868-1

    | variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |
    | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
    | dexie | 1.8 ms | 2.2 ms | 0.0 ms | 4.3 ms | 1.3 ms | 1.4 ms | 1.6 ms | 1.5 ms | 2.1 ms | 3.1 ms | 28.4 ms | yes |
    | sqlite-default | 13.3 ms | 2.2 ms | 0.0 ms | 20.7 ms | 2.9 ms | 1.1 ms | 1.5 ms | 9.0 ms | 10.0 ms | 11.8 ms | 185.4 ms | yes |
    | sqlite-memory | 9.7 ms | 2.2 ms | 0.0 ms | 12.1 ms | 3.7 ms | 1.1 ms | 1.7 ms | 2.4 ms | 3.3 ms | 6.1 ms | 52.8 ms | yes |

    ## Scorecard

    | variant | tap < 16 ms (p95) | load < 300 ms | reasons |
    | --- | --- | --- | --- |
    | dexie | PASS | PASS | - |
    | sqlite-default | PASS | PASS | - |
    | sqlite-memory | PASS | PASS | - |

    ## Survival fingerprints

    | variant | sets | found | checksum |
    | --- | --- | --- | --- |
    | dexie | 2 | 20 | 83a300f2 |
    | sqlite-default | 2 | 20 | 83a300f2 |

    ## Contract checks

    - dexie: 7/7 passed
    - sqlite-default: 7/7 passed
    - sqlite-memory: 7/7 passed

Reading the two together: on the desktop the default-journal SQLite was the slow one (tap median about
9 ms, a 20-tap burst of about 180 ms). On the iPhone and iPad it was not: tap p95 of 1.7 ms or less.
The desktop run suggested the default-journal SQLite would be the slow one; on the devices it was not,
which is why the device run decides.

## What was removed

The engine that was not chosen, deleted in plan 02-08 (D-05):

- Code: `app/src/data/engines/sqlite/SqliteEngine.ts` (the whole `sqlite` folder).
- Spike variants: `sqlite-default` and `sqlite-memory` in `app/src/spike/engines.ts`, together with
  the journal-mode reporting in the benchmark harness, the report and the spike page.
- npm package: `expo-sqlite` (`npm ls expo-sqlite` no longer lists it).
- Build config: the `wasm` asset extension in `app/metro.config.js`.
- Tests: the SQLite entries of the spike end-to-end specs and of the harness tests (the engine could
  not run in Jest; its contract run lived on the spike page).

Kept on purpose: the ESLint rule that allows `dexie` and `expo-sqlite` imports only under
`src/data/engines` and `src/spike`, so neither engine can come back without a review.

What the app uses now: `createDexieRepositories('rummage')` behind `createRepositories.web.ts`, the
complete `sets`, `progress` and `syncState` repositories, the contract suite (12 cases) in Jest and in
Playwright, and a desktop guard (`app/e2e/perf-guard.spec.ts`) that fails when tap p95 reaches 32 ms
or loading 1,500 rows reaches 600 ms (twice the device budgets, so CI hardware does not flake).
