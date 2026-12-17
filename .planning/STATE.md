---
gsd_state_version: "1.0"
current_phase: 06
current_phase_name: Sync
status: executing
stopped_at: "Paused in IN-03 fast task: waiting on user's uploadClampBound body in app/src/sync/syncEngine.ts"
last_updated: "2026-12-17T12:58:30.575Z"
last_activity: 2026-12-17
last_activity_desc: Completed quick task 261217-fr4 (CR-01 merge fix)
state_head: 472a0b0eec846630510ccce456867a22b619fb65
progress:
  total_phases: 8
  completed_phases: 5
  total_plans: 54
  completed_plans: 54
  percent: 63
milestone: null
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-02)

**Core value:** Pile-by-pile sorting that is fast and never loses a count.
**Current focus:** Phase 06 — Sync

## Current Position

Phase: 06 (Sync) — EXECUTING
Plan: 13 of 15
Status: Executing Phase 06
Last activity: 2026-12-17 — Completed quick task 261217-fr4: CR-01 merge fix (blank set never overwrites saved counts)

Progress: [██████░░░░] 63%

## Performance Metrics

**Velocity:**
- Total plans completed: 51
- Average duration: - min
- Total execution time: 0.0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01 | 5 | - | - |
| 2 | 8 | - | - |
| 03 | 10 | - | - |
| 04 | 7 | - | - |
| 5 | 9 | - | - |

**Recent Trend:**
- Last 5 plans: none yet
- Trend: -

*Updated after each plan completion*
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase 01 P01 | 10 min | 3 tasks | 19 files |
| Phase 01 P03 | 7 min | 3 tasks | 18 files |
| Phase 01 P02 | 25min | 3 tasks | 11 files |
| Phase 01 P04 | 5 min | 2 tasks | 10 files |
| Phase 01 P05 | 4 min | 3 tasks | 7 files |
| Phase 02 P01 | 11 min | 3 tasks | 31 files |
| Phase 02 P02 | 24 min | 3 tasks | 25 files |
| Phase 02 P03 | 23 min | 3 tasks | 7 files |
| Phase 04 P02 | n/a | 3 tasks | 8 files |
| Phase 04 P05 | live session | 3 tasks | 6 files |
| Phase 04 P06 | live session | 3 tasks | 22 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: One phase per spec milestone, in the spec's order (8 phases, above the usual standard range because the spec's milestones are deliberate)
- [Roadmap]: Requirements placed where first needed end-to-end: SETS-01/03 in Phase 2, SETS-02 in Phase 3, SETS-04/05 in Phase 5, SETT-01 in Phase 6
- [Infra]: The edge proxy is Traefik v3.7 (verified); deployment is image-based through the `hetzner-deployment` repo's reusable workflow, with no SSH or rsync from this repo
- [Phase 01]: CSV error line numbers come from the record index (header = line 1) because the csv crate's Position::line() is one low on CRLF dumps
- [Phase 01]: Server CI (fmt, clippy -D warnings, test --locked) added in Phase 1 using actions/checkout@v7; Phase 4 still owns app lint and web-export jobs
- [Phase 01]: Fetch uses an HTTPS-only ureq agent with redirects off and a 600 s timeout; a CDN redirect fails loudly instead of being followed
- [Phase 01]: Fixture sliced with --subset-spares fold; facts in fixture_facts.json come from an independent Python expansion (plan 01-04 re-slices with drop if the user chooses that)
- [Phase 01]: Family ids are the proposed short ids (reds ... no-color), locked by families_ids_are_the_confirmed_contract
- [Phase 01]: A2 approved: is_trans colours map to Transparent automatically
- [Phase 01]: A3 approved: spares inside minifig and sub-set inventories fold into the set's spares, multiplied
- [Phase 01]: A4 approved: dangling reference is a hard error naming set and key; non-numeric element id skipped and counted in a warning
- [Phase 01]: A3 fold and A4 hard error implemented as the user answered; DanglingInventory names the parent inventory's set and the missing key
- [Phase 01]: Zero-quantity rows are dropped in expansion; conflicting image URLs keep the lexicographically smallest
- [Phase 01]: Set-number pattern ^[A-Za-z0-9][A-Za-z0-9.-]*$ (1-64 chars, case-insensitively unique); Phase 6 sync validator must accept it
- [Phase 01]: Per-row lookup errors (part, colour, category, image host) surface in the write pass before swap::commit, so the live output stays untouched
- [Phase 01]: A comma directly after a dimension is punctuation for sizeKey: 306 real part names such as 'Plate Special 1 x 2, Top Clip' parse instead of giving null
- [Phase 01]: Full real-data build: 21,387 listed sets, 21,391 files, 449 MB, index 2.37 MB raw / 420 KB gzipped (within D-07), 6.4 s, about 220-265 MB peak memory
- [Phase 02]: /data/v1/ is served by one shared middleware (Metro + test server), directory chosen by RUMMAGE_DATA fixture|real|spike or RUMMAGE_DATA_DIR
- [Phase 02]: Settings shows EXPO_PUBLIC_BUILD_ID (dev when unset) as the build stamp for the app-update survival test
- [Phase 02]: @types/node is used for tests through the hoisted transitive copy, not declared; user to decide whether to declare it
- [Phase 02]: Add set modal keeps presentation fullScreenModal: it covers the tab bar on web (verified in Playwright), so 'modal' is not needed
- [Phase 02]: createRepositories.web.ts returns the in-memory repositories until the user picks a storage engine (02-07); the 12-case contract in app/src/data/contract is what every engine must pass
- [Phase 02]: Part rows order by plain string comparison of partNum then colorId in every implementation ('10' < '3001' < '9'); pinned by the contract
- [Phase 02]: 02-03: spike deployed via the infra repo's image + dispatch route at rummage-spike.infinite-sidequests.dev; spike data committed in plan 02-06
- [Phase 02]: 02-03: COEP is require-corp only (credentialless unsupported on Safari); ?coi=off drops COOP/COEP for one comparison run
- [Phase 02]: 02-07: storage engine is Dexie (IndexedDB), user pick after rounds 1 and 2 tied on every criterion; spares are not stored locally
- [Phase 02]: 02-07: COOP/COEP stay as optional hardening (not a storage requirement): Phase 4 keeps them on the host, Phase 5's service worker passes them through; drop COEP first if cross-origin images conflict
- [Phase 04]: 04-02: Uptime Kuma monitors deferred to 04-06 (production does not answer until first Promote)
- [Phase 04]: 04-02: compose/rummage.yml uses no YAML anchors so deploy.sh find_tag_var reads literal image lines; check-infra.py guards it
- [Phase 04]: 04-05: sets whose inventory names an unknown part/colour or has a dangling minifig/sub-set are skipped with a warning in the build (supersedes Phase 1 A4 for the build)
- [Phase 04]: 04-05: Traefik backend network set once via --providers.docker.network=hetzner-deployment_edge; services must not set traefik.docker.network
- [Phase 04]: 04-06: DATA_RETENTION_MODE left unset (dry-run); Uptime Kuma monitors deferred by the user (DEPL-04 partial)
- [Phase 04]: 04-06: production serves the staging tags via Promote (no rebuild), X-Robots-Tag noindex
- [Phase 04]: 04-07: DATA_RETENTION_MODE set to apply on 2026-11-30 (user instruction during 04 UAT, confirmed by gh variable list at 17:04:25Z), superseding the 04-06 "left unset (dry-run)" entry; D-07 amended to keep the 2 newest data versions plus the four alias tags (G-04-2)
- [Phase 05]: Service worker uses skipWaiting false; a new build waits for the user's Reload in the update banner (D-10), verified on device in UAT 9
- [Phase 05]: Part images are cached when a set is added, image cache has no expiry; offline start fetches nothing and Retry is the only retry path
- [Phase 05]: Installed iOS top padding is max(floor, inset + 44) via useScreenTopPadding (topClearance tokens); browser and native keep inset + 12 (G-05-3, WebKit 301994)

### Pending Todos

- [2026-11-30] [ui] Part detail modal on card tap — [todo file](.planning/todos/pending/2026-11-30-part-detail-modal-on-card-tap.md)
- [2026-11-30] [ui] Pile sort options (by parts left) — [todo file](.planning/todos/pending/2026-11-30-pile-sort-options-by-parts-left.md)
- [2026-11-30] [ui] "Recent changes: undo should remove the step, not add a history entry" — [todo file](.planning/todos/pending/2026-11-30-recent-changes-undo-limited-and-missing-from-history.md)

### Blockers/Concerns

- [Phase 4]: Deferred to backlog: Uptime Kuma monitors (999.1, DEPL-04 monitor part) and spike leftovers cleanup (999.2)

Open questions that need the user:

- [Phase 1]: CR-01 residual: `build --input X/.v1.old --output X/v1` deletes the input because swap::begin removes `.old` unconditionally (contrived misuse); close before Phase 4 automation

- [Phase 3]: SORT-09 real-iPhone fling-scroll of the biggest pile is unverified (deferred UAT test 1); staging is live now, run it there. The grid uses a virtualised FlatList, not FlashList
- [Phase 3]: Review info items IN-01 to IN-04 and IN-07 open in 03-REVIEW-DISPOSITION.md (none blocking)
- [Phase 5]: Advisory review items open (none blocking): code review WR-01 (readTopInset probe div leaks if getComputedStyle throws) and WR-02 (screenTop.ts and statusBarBand.web.ts import each other) in 05-REVIEW-DISPOSITION.md; UI review: no ErrorBoundary, no loading state on Sets or the set screen, Storage spike row visible in staging (settings.tsx EXPO_PUBLIC_SPIKE check)
- [Phase 6]: Changes to the shared Traefik `edge` stack affect other apps on the server; ask first
- [Phase 7]: Data definition of "gone through every pile at least once" is not in the spec's data model

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 261129-e6j | Spike page Back control and Settings Rebrickable footnote (UI review blockers) | 2026-11-29 | 9ee8783 | [261129-e6j-fix-spike-back-control-and-settings-rebr](./quick/261129-e6j-fix-spike-back-control-and-settings-rebr/) |
| 261130-cg8 | Fix Phase 03 review warnings WR-01 (disposed store move timer) and WR-02 (useSortingSet stuck loading) | 2026-11-30 | cbbcf04 | [261130-cg8-fix-phase-03-review-warnings-wr-01-dispo](./quick/261130-cg8-fix-phase-03-review-warnings-wr-01-dispo/) |
| 261205-uxz | Sync server abuse protection: invite code for new keys and global key/storage caps | 2026-12-05 | bfcba17 | [261205-uxz-sync-server-abuse-protection-global-caps](./quick/261205-uxz-sync-server-abuse-protection-global-caps/) |
| 4 | Pin cross-spawn to 7.1.2 (npm override) to clear the critical npm audit finding | 2026-12-06 | 1c352db | — |
| 5 | Fix VPS commands in docs/operations.md (rootful podman socket, prefixed names, sudo restic) | 2026-12-06 | 8443173 | — |
| 261217-fr4 | Fix Phase 06 CR-01: a set with no progress never overwrites saved counts in the sync merge (option-g: pile stored from first count) | 2026-12-17 | d15da46 | [261217-fr4-fix-phase-06-cr-01-a-set-with-no-progres](./quick/261217-fr4-fix-phase-06-cr-01-a-set-with-no-progres/) |

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| *(none)* | | | | |

## Session Continuity

Last session: 2026-12-17T12:58:29.873Z
Stopped at: Paused in IN-03 fast task: waiting on user's uploadClampBound body in app/src/sync/syncEngine.ts
Resume file: None
