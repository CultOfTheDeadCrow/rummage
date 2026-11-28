---
phase: 02-app-skeleton-and-storage-spike
plan: 05
subsystem: storage-spike
tags: [dexie, expo-sqlite, indexeddb, opfs, benchmark, contract-tests, playwright, jest]

requires:
  - phase: 02-app-skeleton-and-storage-spike
    provides: "plan 02-02: repository types, subsetCases and runCases, toSetRecord and toPartRecords, fetch guards"
  - phase: 02-app-skeleton-and-storage-spike
    provides: "plan 02-01: shell, theme, AppText, Icon, ESLint engine-import guard, Jest and Playwright"
provides:
  - "SpikeEngine type and two engines behind the repository subset (addSet, getSet, loadParts, setFound): Dexie and expo-sqlite (web, async API only)"
  - "Three variants in fixed order: dexie, sqlite-default, sqlite-memory (journal_mode=MEMORY)"
  - "runBench (open, fetch, parse, write, cold and warm load, sequential taps, 20-tap burst with consistency check)"
  - "Strict scorecard (tap p95 < 16 ms, load < 300 ms, PASS/FAIL text), fixed-order Markdown report, survival fingerprint"
  - "/spike page (EXPO_PUBLIC_SPIKE=1 or dev): benchmark, contract checks, survival, offline check, persistence, device context, Copy as Markdown, Clear all data"
  - "Settings 'Storage spike' row in spike builds"
affects: [02-06, 02-07, 02-08, phase-03, phase-06]

actuals:
  tokens: 23400
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "storage packages imported only under src/data/engines and src/spike (ESLint guard from 02-01 holds)"
    - "browser-only APIs behind browser.d.ts + browser.web.ts + browser.native.ts, shared plain types in deviceContext.ts"
    - "one contract case list now runs in Jest (Dexie, fake-indexeddb) and in a real browser (all three variants)"
    - "every expo-sqlite operation, reads included, goes through one promise queue per engine"

key-files:
  created:
    - app/src/data/engines/types.ts
    - app/src/data/engines/dexie/DexieEngine.ts
    - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
    - app/src/data/engines/sqlite/SqliteEngine.ts
    - app/src/spike/rng.ts
    - app/src/spike/stats.ts
    - app/src/spike/bench.ts
    - app/src/spike/engines.ts
    - app/src/spike/scorecard.ts
    - app/src/spike/report.ts
    - app/src/spike/fingerprint.ts
    - app/src/spike/deviceContext.ts
    - app/src/spike/browser.d.ts
    - app/src/spike/browser.web.ts
    - app/src/spike/browser.native.ts
    - app/src/spike/fetchTimed.ts
    - app/src/spike/params.ts
    - app/src/spike/survival.ts
    - app/src/spike/SpikeScreen.tsx
    - app/src/spike/__tests__/harness.test.ts
    - app/src/app/spike.tsx
    - app/e2e/spike.spec.ts
  modified:
    - "app/src/app/(tabs)/settings.tsx"

key-decisions:
  - "expo-sqlite engine puts reads in the same queue as writes: a read started during a withTransactionAsync would join the open transaction (SKILL.md), so queueing is the only way a read sees committed data"
  - "tap samples skip parts already at their required count, so every sample is a real write; a set with fewer incomplete parts than taps yields fewer samples (n is carried in the summary)"
  - "a burst whose partsFound differs from the sum of found is recorded as the set's error, so it fails both budgets instead of being a side note"
  - "the fingerprint is engine independent (setNum:partNum:colorId:found lines, FNV-1a), so Dexie and SQLite holding the same data show the same checksum; the e2e asserts it"
  - "async-only expo-sqlite ran in Chromium with no COOP/COEP headers (the test server sends none); this is desktop evidence only, the iPhone run in 02-06/02-07 decides RESEARCH Open Question 7"

requirements-completed: [APP-03, APP-04, APP-02]

coverage:
  - id: D1
    description: "Dexie and expo-sqlite each implement only the subset behind the repository types and pass the shared subset contract (7 cases): Dexie in Jest, all three variants in a real browser"
    requirement: APP-03
    verification:
      - kind: unit
        ref: "app/src/data/engines/dexie/__tests__/DexieEngine.test.ts (10 tests)"
        status: pass
      - kind: e2e
        ref: "app/e2e/spike.spec.ts#every variant passes the same subset contract cases in a real browser"
        status: pass
    human_judgment: false
  - id: D2
    description: "/spike benchmarks dexie, sqlite-default and sqlite-memory per set: open, fetch, parse, write, cold and warm load, tap median, p95 and max, 20-tap burst and its consistency"
    requirement: APP-04
    verification:
      - kind: e2e
        ref: "app/e2e/spike.spec.ts#the benchmark runs every variant on the fixture sets and shows numeric timings"
        status: pass
    human_judgment: false
  - id: D3
    description: "Budgets are strict (15.9 passes; 16.0 and 300.0 fail), an error set fails both, a short load is an error, the report order is fixed whatever the input order"
    requirement: APP-04
    verification:
      - kind: unit
        ref: "app/src/spike/__tests__/harness.test.ts#scorecard.scoreVariant, #report.toMarkdown"
        status: pass
    human_judgment: false
  - id: D4
    description: "Survival panel: fingerprint per survival engine, Record taps changes it deterministically and it survives a reload, Offline check writes and restores 20 taps with the network off, Clear all data needs a second tap"
    requirement: APP-03
    verification:
      - kind: e2e
        ref: "app/e2e/spike.spec.ts#recorded taps change the fingerprint and survive a reload, #the offline check writes and restores 20 taps with the network off, #Clear all data needs a second tap"
        status: pass
    human_judgment: false
  - id: D5
    description: "Every action button is disabled while a run is in progress; a second benchmark run starts from a recreated database; burst leaves partsFound equal to the sum of found"
    requirement: APP-04
    verification:
      - kind: e2e
        ref: "app/e2e/spike.spec.ts#running the benchmark twice gives two independent results and disables every button meanwhile"
        status: pass
    human_judgment: false
  - id: D6
    description: "The page shows the Rebrickable attribution, states that its data is for measurement only, copies the full run as Markdown (selectable fallback) and Settings has a Storage spike row"
    requirement: APP-03
    verification:
      - kind: e2e
        ref: "app/e2e/spike.spec.ts#Settings opens the Storage spike page, #Copy as Markdown lists dexie before sqlite-default before sqlite-memory"
        status: pass
    human_judgment: false
  - id: D7
    description: "The page is usable and readable on an iPhone and iPad (layout, tap targets, the Copy as Markdown clipboard write in iOS Safari, real storage behaviour and timings)"
    requirement: APP-03
    verification: []
    human_judgment: true
    rationale: "Only desktop Chromium was run. iOS Safari clipboard, layout and every timing are device questions that plans 02-06 and 02-07 measure; the numbers below are desktop data."

duration: 27min
completed: 2026-11-28
status: complete
plan_head_before: c5cb0909e0b83cb6527848418ea7a421706e0f76
plan_head_after: fd1308cac4702411fbd9f5753cab5d3aa6f93ce8
---

# Phase 2 Plan 05: Storage spike engines and the in-app benchmark Summary

**Dexie and expo-sqlite (default and journal_mode=MEMORY) behind the repository subset, measured by one /spike page that scores the 16 ms and 300 ms budgets strictly, records survival fingerprints, checks offline writes and exports the whole run as Markdown, proven by 116 Jest tests and 9 Playwright tests**

## Performance

- **Duration:** about 27 min (start time was not captured at dispatch; estimated)
- **Completed:** 2026-11-28T18:34Z
- **Tasks:** 3 (Task 1 a tracer)
- **Files created or modified:** 23 under `app/`

## Accomplishments

- Both candidate engines implement the spike subset and nothing else (D-05). Neither is adopted: `createRepositories.web.ts` still returns the memory repositories.
- `DexieEngine` uses the spec's compound-key schema, one `rw` transaction for `addSet` and `setFound`, and a close-reopen-retry-once wrapper for `DatabaseClosedError` and "connection lost" (Pitfall 6). `SqliteEngine` uses only `*Async` calls (`grep -c 'Sync('` is 0), a `PRAGMA user_version` schema, a single promise queue, and reports the journal mode SQLite actually applied (`delete` for the default, `memory` for the variant).
- The shared 7-case contract passes on all three variants in a real browser and on Dexie in Jest. The Jest run found a real bug in the Dexie code (see Deviations).
- The harness: `runBench` (tap samples are real writes on distinct parts in a seeded order, burst of 20 un-awaited taps, consistency check), `scoreVariant` (strictly below 16 ms p95 and 300 ms; cold, warm and since-launch loads), `toMarkdown` (variants in `SPIKE_VARIANTS` order, sets in request order, shuffled input gives byte-identical output), `fingerprint`.
- The page: device context and a typed device field, since-launch loads, survival panel (Record taps, Offline check, persistence request), Copy as Markdown with a selectable fallback, two-tap Clear all data, one busy flag over every button, the `Data: Rebrickable` footer and the measurement-only note.

## Task Commits

1. **Task 1: tracer, Dexie engine measured on /spike** - `63af141` (feat)
2. **Task 2 RED: Dexie against the shared contract** - `bd4304b` (test), 7 of 10 failed on a DataError in `loadParts`
3. **Task 2 GREEN: expo-sqlite engine, journal variants, contract on every engine, Dexie key fix** - `ee430e1` (feat)
4. **Task 3 RED: harness tests** - `680f8e3` (test), 9 of 18 failed on assertions against stubs
5. **Task 3 GREEN (logic): scorecard, report, fingerprint** - `6f4960e` (feat)
6. **Task 3 GREEN (page): burst, browser files, survival, Markdown, Clear all data, Settings row** - `fd1308c` (feat)

Tracer gate: the Task 1 `<verify>` has only `<automated>` commands, the run is interactive and `human_verify_mode` is `end-of-phase`, so I re-ran typecheck, export and the spike e2e: "Tracer verified end-to-end - expanding".

**Plan metadata:** added by the docs commit that carries this file.

## Files Created/Modified

See `key-files`. The engines are `app/src/data/engines/dexie/DexieEngine.ts` and `app/src/data/engines/sqlite/SqliteEngine.ts`; the page is `app/src/spike/SpikeScreen.tsx`; the pure logic that Jest covers is `stats.ts`, `scorecard.ts`, `report.ts`, `fingerprint.ts`, `params.ts`.

## Decisions Made

See `key-decisions`. In short: SQLite reads go through the write queue, tap samples never repeat an unchanged value, a burst inconsistency is a hard error, and the fingerprint is engine independent.

## Desktop run (NOT device data)

One run on headless Chromium 159 on Linux (WSL2), fixture sets 4535-1 (167 parts) and 4186868-1 (58 parts), 100 taps and 10 warm loads. These are desktop numbers on small fixture sets; they are not the 31388-1 and SYNTH1500-1 runs and they say nothing about an iPhone. Plans 02-06 and 02-07 produce the device data. A real-size desktop run still needs the spike data set from plan 02-03.

```markdown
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
```

Reading it, for what it is worth on a desktop: the default-journal SQLite burst (about 180 ms for 20 taps) is the queueing the research predicted, and its tap max (15.3 ms) sits just under the budget. That is the number to watch on the iPhone.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Dexie `loadParts` upper key bound used one shared array twice**
- **Found during:** Task 2 (the Jest contract run, RED)
- **Issue:** `[setNum, Dexie.maxKey, Dexie.maxKey]` puts the same `[[]]` array in two slots of one key. fake-indexeddb rejects that as a cyclic, invalid key (`DataError`), so 7 of 10 Dexie tests failed. Chromium accepted it in the Task 1 browser run, so the bug was latent there and could differ on WebKit.
- **Fix:** a `maxKey()` helper gives each slot its own fresh array.
- **Files modified:** `app/src/data/engines/dexie/DexieEngine.ts`
- **Verification:** `npm test -- src/data/engines` 10 of 10; all three variants 7/7 in the browser.
- **Committed in:** `ee430e1`

**2. [Rule 3 - Blocking] Helper files the plan's file list does not name**
- **Found during:** Tasks 1 and 3
- **Issue:** the page needs fetch and parse timed apart (the existing `fetchSetFile` returns one lump), a shared type for the platform split (a `*.d.ts`, `*.web.ts` and `*.native.ts` trio cannot import its own types), URL parsing that Jest can test (T-02-08), and the survival operations kept out of a 600-line screen.
- **Fix:** added `app/src/spike/fetchTimed.ts` (same checks as `fetchSetFile`), `deviceContext.ts`, `params.ts` and `survival.ts`, and `destroyAllSpikeData()` in `engines.ts`. A `contract(name)` factory was added to each `SPIKE_VARIANTS` entry. No new dependency.
- **Committed in:** `63af141`, `ee430e1`, `6f4960e`, `fd1308c`

**3. [Rule 2 - Missing critical] A burst inconsistency fails the budgets**
- **Found during:** Task 3
- **Issue:** the plan records `burstConsistent` but scores only taps and loads, so an engine that loses a count under a burst could still score PASS, against the Core Value (never lose a count).
- **Fix:** when the burst leaves `partsFound` different from the sum of found (or a tap returns a different stored value than asked), the set's `error` is set, which the scorecard already treats as a failure of both budgets.
- **Files modified:** `app/src/spike/bench.ts`
- **Committed in:** `fd1308c`

---

**Total deviations:** 3 auto-fixed (1 bug, 1 blocking, 1 missing critical)
**Impact on plan:** None added a dependency, a route or an interface the later plans depend on. The extra files are spike-only and are deleted with the loser's code after plan 02-07.

## Verification environment notes

- **Port 8100 collision.** The committed `playwright.config.ts` uses `reuseExistingServer`, and a sibling worktree executor (plan 02-04) runs the same config on port 8100 at the same time. One early run of mine hit another build and reported "Unmatched Route" for `/spike`. I ran every Playwright command with an uncommitted copy of the config on port 8117 (same specs, `reuseExistingServer: false`) and removed the copy afterwards. The orchestrator should run the final `npm run e2e` serially after merging, or the config should read its port from an environment variable (not changed here, it belongs to plan 02-01).
- **`export:test` needs a data directory.** In a fresh worktree `out/v1` does not exist, so `npm run export:test` fails with "The data directory ... out/v1 does not exist". I ran it as `RUMMAGE_DATA=fixture npm run export:test`. CI presumably provides this; flagging it because the plan's verify command does not.
- **Stray static server on port 8101.** I started `node scripts/serve-export.mjs` on 8101 for a debugging probe and was not permitted to kill it (the process is PID 174718, cwd inside this worktree). It serves only the static export and is harmless; kill it by hand if you see it.
- **Shipped code.** `src/app/spike.tsx` imports the page statically, so Dexie, expo-sqlite and the spike page are in every web export as a lazy route chunk (about 111 KB for the route, plus the sqlite wasm asset), even when the page shows only "not part of this build". This disappears when the losing engine and the spike are deleted after the pick.

## Issues Encountered

- Several Bash commands combining a heredoc or `cat` with other commands were refused by the worktree guard; I used the Write tool and single plain commands instead. No effect on the result.
- The first full Playwright run per session takes about 2.3 minutes on this WSL machine (browser start); test time itself is seconds.

## User Setup Required

None - no external service configuration required.

## Known Stubs

None. The "Since launch" panel prints "no stored set yet" until a spike set has been recorded; that is the empty state, not a stub.

## Threat Flags

None beyond the plan's register. T-02-08 is mitigated and unit-tested (`parseSets` keeps only `isValidSetNum` values and de-duplicates them, `parseCount` caps taps at 1000 and warm at 100 and ignores anything that is not a positive integer). T-02-09 is accepted as planned: all spike databases are named `rummage-spike*` and Clear all data needs two taps (e2e covers it). No new network endpoint or auth path.

## Next Phase Readiness

- Plans 02-06 and 02-07 can deploy this build and run it on the iPhone and iPad: open `/spike` (or Settings, Storage spike), type the device, Run benchmark, Record taps, close and reopen the app, Offline check, Copy as Markdown.
- The page reads its sets from `?sets=` (default `31388-1,SYNTH1500-1`), which need the spike data from plan 02-03 on the spike host.
- Open for the user at the pick: if the default-journal SQLite misses 16 ms on the device, the `journal_mode=MEMORY` variant carries the documented corruption trade-off (RESEARCH Open Question 4); the harness reports both and decides nothing.
- Async-only expo-sqlite worked in Chromium without COOP/COEP headers. Safari is the open question.

## Self-Check: PASSED

- Files: all 22 created files and the modified `settings.tsx` exist (checked below).
- Commits `63af141`, `bd4304b`, `ee430e1`, `680f8e3`, `6f4960e` and `fd1308c` are ancestors of HEAD; `git rev-list --count c5cb090..HEAD` gave 6 before this file.
- Gates re-run after the last code commit: `npm run lint`, `npm run typecheck`, `prettier --check .`, `npm test` (6 suites, 116 tests), `RUMMAGE_DATA=fixture npm run export:test`, full Playwright suite on port 8117 (21 passed: 9 spike, 12 earlier).
- Acceptance greps: `tapP95Ms: 16` 1, `Data: Rebrickable` in SpikeScreen 1, `navigator` in SpikeScreen 0, `Sync(` in SqliteEngine 0, `journal_mode=MEMORY` 1, `user_version` 3, the Dexie compound index string 1, `export const SPIKE_VARIANTS` 1.

---
*Phase: 02-app-skeleton-and-storage-spike*
*Completed: 2026-11-28*
