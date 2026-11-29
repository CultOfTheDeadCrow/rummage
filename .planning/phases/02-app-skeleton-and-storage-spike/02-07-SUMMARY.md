---
phase: 02-app-skeleton-and-storage-spike
plan: 07
subsystem: storage-spike
tags: [storage-spike, dexie, expo-sqlite, device-results, decision]
requires:
  - phase: 02-app-skeleton-and-storage-spike
    provides: "02-06 round-1 device results, 02-05 desktop run and spike harness"
provides:
  - "docs/storage-spike.md: question, method, devices, round-1 results per device, scorecard, headers finding, trade-offs, desktop baseline"
affects: [02-08]
actuals:
  tokens: 6990
  tasks: 1
  commits: 1
plan_head_before: 783e2a7c49ecc5bf9e5f69b7b6bb7fbbfeaaf728
plan_head_after: ec64c1a5c7185f8e3f1d64cfe6f061c8178efc02
key-files:
  created:
    - docs/storage-spike.md
requirements-completed: [APP-03]
key-decisions:
  - "Engine: Dexie (IndexedDB) on the web, picked by the user after round 2 (tie on every criterion; secondary factors: no header dependency, no wasm/worker, smaller attack surface)"
  - "Spares: not stored locally (RESEARCH A12); re-read from the set file when needed"
  - "COOP/COEP stay as optional hardening, not a storage requirement: Phase 4 keeps them on the real host, Phase 5 passes them through the service worker; dropping COEP is the fallback if cross-origin images get in the way"
status: complete
---

# Phase 2 Plan 07: Storage spike record and engine pick

**All three tasks are done: `docs/storage-spike.md` records round 1, round 2 (update build `90c18a9`, then a device restart) passed on both devices with no lost count, and the user picked Dexie with spares not stored. Plan 02-08 adopts it.**

## Task 1 results

Doc commit: `ec64c1a5c7185f8e3f1d64cfe6f061c8178efc02` (`docs(02-07): record storage spike round 1 results`), file `docs/storage-spike.md`.

This commit is the D-07 update build. Its short SHA `ec64c1a` differs from the round-1 build stamp `bd7a9234deeecb6b0fcc9b3fa316967d57bb2aeb` (short `bd7a923`) that both devices showed in round 1. Note for round 2: the stamp the installed apps show is the SHA of whatever commit the spike deploy builds (README "Update deploy (D-07)"). After the orchestrator merges and pushes, the deployed stamp may be a later commit than `ec64c1a`; any commit other than `bd7a923` works as the update build.

### What the doc contains

Sections, in the order the plan specifies: Question, Method, Devices, Round 1 results, Scorecard, Headers, Trade-offs, Desktop baseline (not device data), plus a short "What happens next". The first line after the title is `Status: device rounds in progress, awaiting the user's pick`.

- Round 1 had one benchmark Markdown per device, not two; the doc says so plainly. The iPhone has three pasted runs (installed app, the `?coi=off` Safari tab run, and a non-installed Safari baseline). The iPad has the installed run only.
- iPad steps 5 to 10 were reported as "all done and green" with no pasted numbers. The scorecard marks the iPad survival, rapid relaunch and background columns as "yes (reported)", and the doc notes that the iPad `?coi=off` numbers and step-7 checksum were not pasted; the iPhone `?coi=off` run is the evidence for the headers finding.
- Scorecard columns match the plan; update and reboot read "round 2". `sqlite-memory` is "not tested" in the survival columns because the survival panel only runs `dexie` and `sqlite-default`.
- Headers finding (from the iPhone `?coi=off` run): both SQLite variants failed 0/7 with "The object is in an invalid state." without cross-origin isolation, while `dexie` was unaffected. This contradicts the desktop Chromium finding and answers RESEARCH Open Question 7: choosing SQLite makes COOP/COEP a permanent requirement.
- Trade-offs cite the journal-mode corruption risk, +641 KB wasm and +138 KB worker, the native-build angle, and what the devices showed for Pitfalls 5 and 6.
- Every number in the doc comes from 02-05-SUMMARY.md, 02-06-SUMMARY.md or the RESEARCH baseline table. Sources were pasted verbatim; derived values are only the "worst of two sets" figures and ranges in the scorecard and trade-offs table, taken from those pasted tables.

### Verification

- Plan `<verify>` python check: prints `doc ok`.
- `grep -c '^## Scorecard$' docs/storage-spike.md`: prints `1`. Three pasted device and desktop Markdown blocks contain their own `## Scorecard` heading, so those three are included as indented code instead of fenced code (text unchanged); the doc says so.
- Prettier: not run. The repo's prettier config is `app/.prettierrc` and `app/.prettierignore`, which cover `app/` only; `docs/` is outside it and no dependency was added.

## Deviations from Plan

- [Rule 3 - Blocking] The pasted Markdown blocks that include `## Scorecard` are indented rather than fenced, so the acceptance check `grep -c '^## Scorecard$'` equals 1. Content is unchanged.
- The plan's ledger file for the commit count (protocol 0c) could not be written from inside the isolated worktree; `plan_head_before` was taken from the dispatch base `783e2a7` instead.

## Known Stubs

None in this plan. `docs/storage-spike.md` still reads "round 2" in its update/reboot columns and has the round-1 status line; plan 02-08 writes round 2 and the pick into the doc when it adopts Dexie.

## Device round 2

Update build: `90c18a91f7cc036b8e230b074f381dfb69e424c5`, deployed via Actions "Spike deploy" after the user pushed main (`bd7a923..90c18a9`). Live check before asking: `check-headers.sh` all PASS including the unchanged wasm path `/assets/node_modules/expo-sqlite/web/wa-sqlite/wa-sqlite.5e61fe84c4a4f49e0b1a33661b45c791.wasm`; the stamp `90c18a91f7cc036b8e230b074f381dfb69e424c5` was found in the live chunks.

### iPad (A16)

User replies, verbatim: "checksum ipad 459286bb", then "build confirmed, i didnt tap on 7, after tapping it shows b2c0be71".

| Step | Answer |
| --- | --- |
| 0 | Baseline before the round-2 check: `459286bb`, equal to round 1 after two Record taps. Round-1 step 7 had no Record taps on the iPad ("i didnt tap on 7"), so no write was lost |
| 1 | New build shown: yes ("build confirmed", `90c18a9`) |
| 2 | Fingerprint after the update equals the baseline: yes (`459286bb`) |
| 4 | Record taps after the update works: yes, now `b2c0be71` (equal to the iPhone after the same number of taps) |
| 3 | Reboot: one more Record taps gave `df2e7042` (user: "fingerprint now df2e7042 on both devices", "after tapping"); after a device restart still `df2e7042` (user: "both df2e7042 after reboot, both devices") |

### iPhone 14

User replies, verbatim: "fingerprint now df2e7042 on both devices", "after tapping", "both df2e7042 after reboot, both devices".

| Step | Answer |
| --- | --- |
| 1 | New build `90c18a9` running: implied (the Record taps that produced `df2e7042` ran on the update build, and the user confirmed the build on the iPad; the iPhone stamp was not quoted separately) |
| 2 | Survives the update: yes. The write after the update started from `b2c0be71` (the round-1 step-7 value) and gave `df2e7042`, the same result as the iPad from the same start |
| 4 | Record taps after the update works: yes (`df2e7042`) |
| 3 | Reboot: after a device restart still `df2e7042` |

The iPhone's pre-tap reading of `b2c0be71` after the update was not quoted; it is inferred from the deterministic result (same start, same taps, same checksum as the iPad).

### Round 2 result

Both devices: new build running, counts survived the update, Record taps works after it, and the counts (`df2e7042`, both engines) survived a device restart. No write was lost on either device in rounds 1 or 2.

## Checkpoint decisions

User reply, verbatim: "dexie, spares: not stored"

Engine: dexie
Spares: not stored

Context the user gave before the pick (verbatim): "Dexie sounds better, with optional coop/coep activated". Recorded as: COOP and COEP remain as optional hardening (Phase 4 host, Phase 5 service worker), not as a storage requirement.

## Self-Check: PASSED

- `docs/storage-spike.md` exists and is committed in `ec64c1a`, an ancestor of HEAD.
- `ec64c1a` differs from the round-1 stamp `bd7a923`.
