---
phase: 02-app-skeleton-and-storage-spike
verified: 2026-11-29T12:00:00Z
status: human_needed
score: 5/5 must-haves verified
covered_files:
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-01-PLAN.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-01-SUMMARY.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-02-PLAN.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-02-SUMMARY.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-03-PLAN.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-03-SUMMARY.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-04-PLAN.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-04-SUMMARY.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-05-PLAN.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-05-SUMMARY.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-06-PLAN.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-06-SUMMARY.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-07-PLAN.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-07-SUMMARY.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-08-PLAN.md"
  - ".planning/phases/02-app-skeleton-and-storage-spike/02-08-SUMMARY.md"
  - "app/e2e/perf-guard.spec.ts"
  - "app/e2e/persistence.spec.ts"
  - "app/eslint.config.js"
  - "app/src/app/(tabs)/_layout.tsx"
  - "app/src/app/(tabs)/index.tsx"
  - "app/src/app/add.tsx"
  - "app/src/catalog/fetchIndex.ts"
  - "app/src/catalog/searchIndex.ts"
  - "app/src/components/ProgressRing.tsx"
  - "app/src/components/SetCard.tsx"
  - "app/src/data/RepositoriesProvider.tsx"
  - "app/src/data/createRepositories.web.ts"
  - "app/src/data/engines/dexie/DexieEngine.ts"
  - "app/src/data/engines/dexie/schema.ts"
  - "app/src/data/repositories.ts"
  - "docs/storage-spike.md"
covered_digest: "v4:sha256:71dc8697db47569fd0c7398bbd86db8d4097fc8cadf2a5e8bf65bc0c8aff247c"
behavior_unverified: 0
overrides_applied: 1
overrides:
  - must_have: "dark mode first with light mode supported (ROADMAP criterion 1, APP-05)"
    reason: "Light mode was deferred to backlog/v2 in discuss-phase ('Light mode now?': themable tokens, dark only; where light goes: backlog / v2). Recorded as 02-CONTEXT D-09 and D-10. DESIGN.md says 'dark only for the MVP'. The theme is an object, so a light palette is one more entry in `themes`."
    accepted_by: "user (discuss-phase answers, 02-DISCUSSION-LOG.md)"
    accepted_at: "2026-11-28"
human_verification:
  - test: "Deploy the current main to the spike host (deploy/spike/README.md, 'Spike deploy' action). On the installed iPhone 14 app: add 31388-1 through Add set, swipe the app away, reopen it, then run the Dexie benchmark on /spike (Settings > Storage spike)."
    expected: "31388-1 is still on the Sets tab after reopening. The scorecard shows PASS for tap (p95 under 16 ms) and load (under 300 ms) on 31388-1 and SYNTH1500-1 for the adopted build."
    why_human: "Only the real installed iPhone shows the APP-04 budgets and close/reopen behaviour of the final build. All device data so far comes from builds bd7a923 and 90c18a9, which pre-date the adopted `rummage` database wiring (22764f1) and the review fixes (CR-01, WR-01, WR-02, which changed DexieEngine). This is the open `<human-check>` of plan 02-08, task 3."
---

# Phase 2: App Skeleton and Storage Spike Verification Report

**Phase Goal:** The app runs as a static web export, users can find a set and add it into local storage, and the storage engine is picked from real-device measurements rather than guesswork.
**Verified:** 2026-11-29
**Status:** human_needed
**Re-verification:** No, initial verification

## Summary

Every code-level and automated check passes against the working tree at HEAD `c5a0c5c`. The storage decision was made by the user from recorded iPhone 14 and iPad A16 measurements, and only after that was Dexie adopted (pick commit `58dfd1f` 09:25:58, adoption commit `22764f1` 09:30:46, both 2026-11-29). One item remains open and was planned as a human check: the final adopted build has not been run on a real device. No blocker was found.

Commands run by this verifier, all from the working tree:

| Command | Result |
| --- | --- |
| `npm run -s lint` (app) | exit 0, no output |
| `npm run -s typecheck` (app) | exit 0, no output |
| `npx jest` (app) | 8 suites, 159 tests passed |
| `RUMMAGE_DATA=fixture npm run -s export:test` | `Exported: dist` |
| `RUMMAGE_DATA=fixture npm run -s e2e` | 29 passed (2.5m), including persistence, perf-guard, add-set, sets-list, shell and the spike specs |
| `cargo test --locked` (server) | 130 passed, 0 failed (unit tests; the phase did not touch the server) |
| `npm ls expo-sqlite` | empty (package gone) |
| grep for `TBD`, `FIXME`, `XXX`, `TODO`, `HACK` in app/src, e2e, scripts, deploy, .github | none |

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP success criterion) | Status | Evidence |
| --- | --- | --- | --- |
| 1 | The Expo web export builds as a static single-page app with Sets, Shopping list and Settings tabs, dark mode first and light mode supported, following DESIGN.md | PASSED (override) for light mode; VERIFIED for the rest | `app.json` has `web.output: "single"`; `export:test` produced `dist/` with `index.html` and `manifest.webmanifest`. `(tabs)/_layout.tsx` declares Sets, Shopping list and Settings; `shell.spec.ts` "home shows the title and the three tabs in order" passes. Dark theme is wired through `ThemeProvider` and tokens, and a lint rule bans hex literals outside `src/theme`. Light mode is NOT implemented: `ThemeProvider` always returns `themes.dark`. Accepted by the user in discuss-phase (D-09/D-10); see override and Warning W1 |
| 2 | User can search the index by number or name, add a set, see it in the Sets list with name, set number, part count and a progress ring, and it is still there after closing and reopening | VERIFIED | `add.tsx` loads the index (`fetchIndex.ts`), searches (`searchIndex.ts`, folded substring of number and name, 50-result cap), calls `fetchSetFile` then `sets.addSet`. `SetCard.tsx` renders name, `setNum · N parts`, and `ProgressRing` (text percentage plus `progressbar` role and label, so not colour only). Data flows from `listSets()` on Dexie, not a static value. `persistence.spec.ts` adds Racing Leopard, closes a persistent Chromium profile, reopens it and finds "Racing Leopard" and "1403-1 · 3 parts"; it passes. `add-set.spec.ts` and `sets-list.spec.ts` pass |
| 3 | All data access goes through `SetsRepository`, `ProgressRepository` and `SyncStateRepository`, with platform code in `*.web.ts` / `*.native.ts`, so the engine can be swapped without touching screens | VERIFIED | `repositories.ts` defines the three interfaces and `Repositories`. `createRepositories.web.ts` returns `createDexieRepositories('rummage')`; `.native.ts` throws "not implemented yet" (native is out of scope; the seam exists); `.d.ts` types the seam. Screens get storage only from `useRepositories()`. The ESLint `no-restricted-imports` config bans `dexie` and `expo-sqlite` outside `src/data/engines` and `src/spike`; a grep found no such import in screens. The memory and Dexie engines run the same shared contract (`describeRepositoryContract`, 12+ cases) in Jest, and `spike.spec.ts` runs it in a real browser |
| 4 | `/docs/storage-spike.md` records `expo-sqlite` on web against Dexie, measured on a real installed iPhone and iPad, and the user has chosen one before it is adopted | VERIFIED (device data is recorded, not re-run) | The doc has Decision, Question, Method, Devices, Round 1, Round 2, Scorecard, Headers, Trade-offs, Desktop baseline and What was removed. The pasted Markdown runs name `iPhone 14` and `iPad A16` (installed Home Screen app, `standalone: yes`) with all three variants (dexie, sqlite-default, sqlite-memory). The user's reply "dexie, spares: not stored" is quoted in 02-07-SUMMARY. The pick (`58dfd1f`) is earlier than the adoption commit (`22764f1`). Evidence-quality caveats are in W2 |
| 5 | The chosen storage writes a tap in under 16 ms, loads a 1,500-part set in under 300 ms, and keeps data across closing the app, rebooting and an app update | VERIFIED on recorded device evidence of the spike build; final build pending a human check | Device numbers (installed apps, SYNTH1500-1 with 1,500 rows): iPhone 14 Dexie tap p95 1.4 ms, cold load 7.7 ms; iPad A16 Dexie tap p95 0.9 ms, cold load 5.1 ms. Round 2: update build `90c18a9` and a device restart left the fingerprint unchanged (`df2e7042`) on both devices. The spike used the same `createDexieEngine` code, on `rummage-spike*` databases. In this tree, `perf-guard.spec.ts` (tap p95 under 32 ms, 1,500-row load under 600 ms, twice the device budgets) passes. The `rummage` database with the final code path (post-review fixes) has not been run on a device: see Human Verification |

**Score:** 5/5 truths verified (1 via accepted override for the light-mode part of truth 1; 0 present but behaviour-unverified).

The behaviour-dependent invariant in the Dexie engine (single-flight reopen after a lost connection, CR-01) is backed by a named Jest case, "20 parallel `setFound` calls after `engine.db.close()`", which passes inside the 159-test run. The review fixer recorded that this case fails against the old `guarded`.

### Deferred Items

None. Light mode is in the backlog (v2), not in a later numbered phase of this milestone, so it is handled by the override, not by deferral.

### Required Artifacts

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `app/src/data/createRepositories.web.ts` | Adopted engine behind the seam | VERIFIED | Calls `createDexieRepositories('rummage')`, wired through `RepositoriesProvider` in `_layout.tsx` |
| `app/src/data/engines/dexie/DexieEngine.ts` | Full three-repository Dexie engine | VERIFIED | One transaction per add and per tap; reopen on lost connection; non-finite counts rejected. Not a stub |
| `app/src/data/engines/dexie/schema.ts` | Append-only migration list | VERIFIED | `DEXIE_VERSIONS` plus `applyVersions`; Jest test opens a v1 database holding a set under a test-only v2 and finds the set intact |
| `app/e2e/persistence.spec.ts` | Close and reopen persistence | VERIFIED | Passes in the e2e run |
| `app/e2e/perf-guard.spec.ts` | Desktop regression budgets | VERIFIED | Passes in the e2e run |
| `docs/storage-spike.md` | Final record containing `## Decision` | VERIFIED | `grep -c '^## Decision$'` prints 1; has the Decision, Round 2, Phase 4 COOP/COEP conclusion and What was removed |
| `app/src/data/engines/sqlite/` (loser) | Deleted | VERIFIED | Directory absent, `expo-sqlite` absent from `npm ls`, ESLint still lists both package names as restricted |
| `deploy/spike/` data and Dockerfile | Spike host build inputs | VERIFIED (exists; live host was checked by `check-headers.sh` in 02-06, not re-run here) | Six committed data files present per 02-06 |

### Key Link Verification

| From | To | Via | Status | Details |
| --- | --- | --- | --- | --- |
| `createRepositories.web.ts` | `repositories.ts` | returns `Repositories` from `createDexieRepositories` | WIRED | Pattern present; type-checks |
| `persistence.spec.ts` | `createRepositories.web.ts` | `launchPersistentContext` close and reopen reads `listSets()` | WIRED | Test passes |
| `RepositoriesProvider` | root layout | wraps `RootStack` in `_layout.tsx` | WIRED | Screens use `useRepositories()` |
| `add.tsx` | storage | `fetchSetFile` then `sets.addSet(file, nowIso)` | WIRED | Failure paths named in the UI and tested |
| `(tabs)/index.tsx` | `SetsList` and `SetCard` | `sets.listSets()` on focus | WIRED | Has a read-failure state with retry (WR-04 fix) |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| --- | --- | --- | --- | --- |
| `SetCard` / `ProgressRing` | `set.partsFound`, `set.partsRequired` | Dexie `sets` rows via `listSets()` | Yes, persisted rows | FLOWING |
| `add.tsx` results | `entries` | `/data/v1/sets/index.json` fetch plus shape guard | Yes | FLOWING |
| Set screen | `result.set` | `sets.getSet(setNum)` | Yes | FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| --- | --- | --- | --- |
| Set survives browser close and reopen | `persistence.spec.ts` in the e2e run | pass | PASS |
| Tap p95 and 1,500-row load within doubled budgets (desktop) | `perf-guard.spec.ts` | pass | PASS |
| Full repository contract in a real browser | `spike.spec.ts` "dexie passes every repository contract case" | pass | PASS |
| Parallel writes survive a lost connection | Jest `DexieEngine.test.ts` CR-01 case | pass (inside 159) | PASS |
| Migration v1 to v2 keeps data | Jest `DexieEngine.test.ts` migration case | pass | PASS |

### Probe Execution

Not applicable. The phase declares no `probe-*.sh` scripts; `deploy/spike/check-headers.sh` is a live-host check recorded in 02-06 and needs the deployed host.

### Requirements Coverage

All seven phase requirement IDs are claimed by at least one plan's `requirements:` frontmatter, and none is orphaned: REQUIREMENTS.md maps exactly APP-01..05, SETS-01 and SETS-03 to Phase 2 (SETS-02 is Phase 3, SETS-04 and SETS-05 are Phase 5).

| Requirement | Source Plan(s) | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| APP-01 | 02-01, 02-02 | Expo Router app with three tabs builds as a static SPA web export | SATISFIED | `export:test` succeeds; `app.json` `output: single`; shell e2e passes |
| APP-02 | 02-02, 02-05, 02-08 | All data access through the three repositories; platform code in `*.web.ts` / `*.native.ts` | SATISFIED | Truth 3 |
| APP-03 | 02-03, 02-05, 02-06, 02-07 | Spike on a real iPhone and iPad, recorded in `/docs/storage-spike.md`, user picks before adoption | SATISFIED | Truth 4; see W2 for evidence quality |
| APP-04 | 02-05, 02-06, 02-07, 02-08 | Tap under 16 ms, 1,500-part load under 300 ms, data kept across close, reboot and update | SATISFIED on spike-build device evidence; final build pending the human check | Truth 5 |
| APP-05 | 02-01, 02-04 | UI follows DESIGN.md, dark mode first, light mode supported | SATISFIED for dark; light part deferred by the user (override) | Truth 1; see W1 |
| SETS-01 | 02-02, 02-04, 02-08 | Sets with name, number, part count and progress ring with percentage | SATISFIED | `SetCard`, `ProgressRing`, `sets-list.spec.ts` |
| SETS-03 | 02-02, 02-08 | Search all sets by number or name and add one | SATISFIED | `add.tsx`, `searchIndex.ts`, `add-set.spec.ts` |

### Anti-Patterns Found

None blocking. No debt markers. The only "not implemented" text is `createRepositories.native.ts`, which is intentional (native builds are a later phase) and not reachable on web. The unresolved review INFO items (IN-01 to IN-09) are non-blocking and stay in `02-REVIEW.md`; of them, IN-03 ("Clear all data" does not remove SQLite files left on devices by the spike builds) and IN-09 (reopen after an intentional close) touch storage, but neither threatens a found count.

### Human Verification Required

#### 1. Final adopted build on the iPhone 14 (plan 02-08 `<human-check>`)

**Test:** Deploy current main to the spike host (README "Spike deploy"; the build uses `EXPO_PUBLIC_SPIKE=1`, so both the Add set flow and /spike are present). On the installed iPhone 14 app, add 31388-1 through Add set, swipe the app away, reopen it, then run the Dexie benchmark on /spike.
**Expected:** 31388-1 is still on the Sets tab. The benchmark shows PASS for tap (p95 under 16 ms) and load (under 300 ms) on 31388-1 and SYNTH1500-1.
**Why human:** It needs the real installed device and a deploy. The device rounds ran builds `bd7a923` and `90c18a9`; the `rummage` database wiring and the review fixes to `DexieEngine` landed after them. The instruction from the caller states this check was not run and the Dexie-only build is not deployed.

## Gaps Summary

No gaps, no blockers. Status is `human_needed` only because the plan's own final device check is still open.

### Warnings (non-blocking)

- **W1: Documents still say "light mode supported".** ROADMAP criterion 1 and REQUIREMENTS APP-05 keep that wording, and REQUIREMENTS marks APP-05 "Complete". The user deferred light mode to backlog/v2 (D-10), and D-10 said to adjust the wording at phase transition; that has not been done. Suggested fix at transition: reword APP-05 to "dark mode first, themable" and add a v2 requirement for the light palette, or APP-05 will read as complete when it is not.
- **W2: Device evidence is user-reported and has gaps, all recorded honestly in the doc.** One benchmark Markdown per device instead of two; the iPad close/relaunch/background steps are "reported green" without numbers; the iPad `?coi=off` run and step-7 checksum were not pasted; the iPhone update-build stamp was implied, not quoted; the iPhone update-time fingerprint was inferred from the deterministic result. None changes the pick: both engines tied on the measured criteria by a wide margin (worst Dexie tap p95 1.6 ms against 16 ms; worst cold load 7.7 ms against 300 ms). One watch item: Dexie on SYNTH1500-1 had a single 15.6 ms tap max on the iPhone (p95 1.4 ms).
- **W3: Planning bookkeeping is stale.** ROADMAP shows plans 02-06, 02-07 and 02-08 unchecked and "5/8 plans executed", and REQUIREMENTS leaves APP-02, APP-03, APP-04, SETS-01 and SETS-03 as Pending, although all eight plans have SUMMARY files and the code backs these requirements. Update at phase completion.
- **W4: Fix 5 (WR-05) static-branch check.** The e2e run may have reused an older `serve-export.mjs`; the orchestrator's live check in 02-REVIEW-FIX (`/%00` returns 400) is the evidence for that branch. Not re-run here.

---

_Verified: 2026-11-29_
_Verifier: Claude (gsd-verifier)_
