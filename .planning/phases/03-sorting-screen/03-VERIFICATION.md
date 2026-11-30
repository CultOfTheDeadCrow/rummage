---
phase: 03-sorting-screen
verified: 2026-11-30T09:00:00Z
status: passed
score: 10/10 must-haves verified (1 by accepted override: SORT-09 device smoothness)
covered_files:
  - ".planning/phases/03-sorting-screen/03-01-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-01-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-02-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-02-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-03-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-03-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-04-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-04-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-05-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-05-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-06-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-06-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-07-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-07-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-08-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-08-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-09-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-09-SUMMARY.md"
  - ".planning/phases/03-sorting-screen/03-10-PLAN.md"
  - ".planning/phases/03-sorting-screen/03-10-SUMMARY.md"
  - "app/src/catalog/fetchJson.ts"
  - "app/src/catalog/loadCatalog.ts"
  - "app/src/components/FooterBar.tsx"
  - "app/src/components/SortingGrid.tsx"
  - "app/src/components/Stepper.tsx"
  - "app/src/sorting/__tests__/store.test.ts"
  - "app/src/sorting/__tests__/useSortingSet.test.tsx"
  - "app/src/sorting/flatten.ts"
  - "app/src/sorting/scrollRetry.ts"
  - "app/src/sorting/store.ts"
  - "app/src/sorting/useSortingSet.ts"
  - "app/src/sorting/writeQueue.ts"
covered_digest: "v4:sha256:fc465cbb4272f220802d41d6e4a5dceaafe20c870b39ccb53ac1a08092e5b301"
behavior_unverified: 0
overrides_applied: 1
overrides:
  - must_have: "SORT-09: the largest pile of a 1,500-part set scrolls smoothly in Safari on a mid-range iPhone (real-device fling scroll)"
    reason: "Real iPhone Safari needs an HTTPS deployment, which does not exist until Phase 4 staging. Virtualisation is verified in code and by a passing Playwright window-bound test. The user chose to close Phase 3 and run the fling-scroll check on Phase 4 staging (03-UAT.md test 1, skipped as a deferred follow-up)."
    accepted_by: "user (recorded in 03-UAT.md)"
    accepted_at: "2026-11-30"
re_verification:
  previous_status: human_needed
  previous_score: "8/8 code and browser; 3 device items outstanding"
  gaps_closed: []
  gaps_remaining: []
  regressions: []
---

# Phase 3: Sorting Screen Verification Report

**Phase Goal:** Users can sort a set pile by pile, tapping counts that feel instant and are never lost.
**Verified:** 2026-11-30
**Status:** passed (with one user-accepted deferral, see "Read this first")
**Re-verification:** Yes. The previous report went stale because quick task 261130-cg8 changed `store.ts` and `useSortingSet.ts` after it was written; the human UAT has since completed.

## Read this first

`passed` here does NOT mean SORT-09 is proven on a real iPhone. It is not. The fling-scroll check on iPhone Safari was skipped in the UAT (`03-UAT.md` test 1) on the user's explicit decision to close Phase 3 and run it once Phase 4 staging is live. I carried that truth as `PASSED (override)` using that recorded decision. The override accepts the deferral; it does not make the smoothness claim verified. SORT-09 should stay unchecked in REQUIREMENTS.md until the staging check is done. The roadmap's Phase 4 section does not mention this follow-up, so it is tracked only in `03-UAT.md` under "Deferred Follow-Ups"; it should be added to Phase 4's checks.

Also soft: UAT test 2 (tap latency, stepper comfort) was answered "probablöy pass". I counted it as a pass because the user recorded `result: pass`, but the wording is hedged.

## What changed since the last report

Quick task 261130-cg8 (commits c0e2ede, 58431d4, 101374b, 9f75ae3, f364fea) fixed review warnings WR-01 and WR-02. I read the code, not the summary:

- **WR-02.** `useSortingSet.ts` load chain is `Promise.all(...).then(success).catch(failure)` (lines 64-97). A throw while building the sorting (`createSorting`) now reaches the single `failed` handler (`error: true`) instead of leaving the screen on "loading". The `cancelled` guard is kept in both stages. The hook test "a throw while building the sorting shows failed" exists and passes.
- **WR-01.** `store.ts` has a `disposed` flag (line 111). `startMoveTimerIfIdle` returns at once when it is set (line 234), `dispose()` sets it (365), and `setActivePile` (336, before the same-pile early return) and `setReducedMotion` (360) clear it, so a StrictMode remount revives the store. Counts are not gated: `settle` and `revert` still update stored and shown counts on a disposed store, so no count is lost. The tap path stays ungated on purpose. Four new store tests cover late settle, late revert and both revive routes.

Neither change touches the write path, the failure list or the optimistic count. I found no regression of CR-01 (failed change kept until its own change is stored); `save-failure.spec.ts` and the writeQueue tests still pass.

## Observable Truths

| #   | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1   | SC1: one pile at a time; header, rail chips (ring, name, "N left"/"Done"), unfinished first, selected highlighted; opens on last-worked or fullest pile | VERIFIED | `piles.ts`, `PileRail`, `piles.spec.ts`; jest 464/464, layout spec passes |
| 2   | SC2: pile summary, Hide found switch, tiles with image/name/colour/part number, stepper with 44 px buttons and readable "found / required"; complete part disables +, gets border, moves to end or hides; category then size | VERIFIED | Stacked stepper measured at 320/390 px in the previous report (`stepper-fit.spec.ts`; `Stepper.tsx` unchanged by 261130-cg8); `sorting.spec.ts` (4 tests, re-run, pass) covers fill, reload, ten fast clicks, Found section, Hide found remembered, category heading order |
| 3   | SC3: footer "N left in <pile>", shopping-list note, "Next: <pile>"; Sets card pile-in-progress / "Ready to build" | VERIFIED | `FooterBar.tsx`, `SetCard.tsx`, `cardState.test.ts`, `sets-list.spec.ts`. Shopping-list count state is Phase 7 by roadmap |
| 4   | SC4: columns follow window width, recalculation on rotation/split view, side rail on iPad landscape, notch insets honoured | VERIFIED | `columnsFor`, `gridSidePadding` in `flatten.ts` (single source for screen, grid, footer), `layout.spec.ts`; UAT test 3 passed on device (notched iPhone landscape, iPad rotation, split view, side rail, sheet, back gesture) |
| 5a  | SC5: accessible labels, colour names as text, no status by colour alone | VERIFIED | Stepper aria-label / aria-valuetext / "All found" text; `stepper.test.tsx`, `a11y.spec.ts` |
| 5b  | SC5 / SORT-09: biggest pile scrolls smoothly in iPhone Safari | PASSED (override) | Override: user-accepted deferral to Phase 4 staging (03-UAT.md test 1, skipped). Code evidence only: virtualised FlatList (FlashList not installed, documented fallback); `big-pile.spec.ts` re-run, passes, asserts a bounded mounted window top to bottom. Smoothness on real Safari remains UNPROVEN |
| 6   | Counts survive reload: a tap is stored in one transaction (part, set totals, pile totals, history) | VERIFIED | `DexieEngine.applyChange`; `sorting.spec.ts` reload and ten-fast-clicks tests (re-run, pass) |
| 7   | A tap shows at once and is written in tap order per part | VERIFIED | Per-key chain in `writeQueue.ts`, optimistic store, `store.test.ts`; UAT test 2 on device (hedged "probablöy pass") |
| 8   | Never lost: a failed write reverts the screen, stays listed until its own change is stored, banner stays | VERIFIED | `store.test.ts`, writeQueue tests, `save-failure.spec.ts` (re-run, pass); WR-01 fix does not gate count updates |
| 9   | Storage v2 with tested v1 upgrade, cached catalog; stored set opens offline | VERIFIED | `schema.ts`, `DexieEngine.test.ts`, `upgrade.spec.ts`; `catalog-stall.spec.ts` (2/2, re-run, pass) |
| 10  | Recent changes sheet with Undo | VERIFIED | `RecentChangesSheet.tsx`, `history.spec.ts`, `recentChanges.test.tsx`; sheet slide checked on device in UAT test 3 |

**Score:** 10/10 (9 verified, 1 passed by override). No FAILED truth. Behavior-unverified count is 0 only because of the override; strictly, truth 5b is present-and-wired but not device-proven.

### Deferred Items

| # | Item | Addressed In | Evidence |
| --- | ---- | ------------ | -------- |
| 1 | SETS-02 third state: parts on the shopping list | Phase 7 | ROADMAP Phase 3 notes: "completed in Phase 7" |

(The SORT-09 device check is not listed here because no later roadmap phase names it; it is an accepted override tracked in 03-UAT.md.)

### Required Artifacts

| Artifact | Status | Details |
| -------- | ------ | ------- |
| `app/src/sorting/store.ts` | VERIFIED | `disposed` gating of settle/revert timers, revive in two setters; tests pin it |
| `app/src/sorting/useSortingSet.ts` | VERIFIED | `.then(success).catch(failure)`; sorting built once per load, disposed by effect |
| `app/src/sorting/writeQueue.ts` | VERIFIED | Per-entry failure list, replay flag; unchanged |
| `app/src/components/Stepper.tsx` | VERIFIED | Stacked layout, 44 px controls; unchanged |
| `app/src/sorting/flatten.ts`, `scrollRetry.ts`, `SortingGrid.tsx`, `FooterBar.tsx` | VERIFIED | Used by the screen; unchanged |
| `app/src/catalog/fetchJson.ts`, `loadCatalog.ts` | VERIFIED | Bounded catalog download; `catalog-stall.spec.ts` passes |
| `app/e2e/*.spec.ts` (sorting, save-failure, big-pile, catalog-stall, stepper-fit, layout, ...) | VERIFIED | Exist and pass |

### Key Link Verification

| From | To | Status |
| ---- | -- | ------ |
| Stepper handlers to store (optimistic) to writeQueue to `progress.applyChange` | WIRED |
| writeQueue failures to `SaveFailureBanner` and `queue.retry` | WIRED |
| `useSortingSet` to `loadCatalog` and `createSorting`; failure to `failed` state | WIRED |
| `[setNum].tsx` setReducedMotion / setActivePile effects to store revive | WIRED |
| `SortingGrid` `onScrollToIndexFailed` to `createScrollRetry` | WIRED |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Full unit suite | `npx jest` (app) | 20 suites, 464 tests pass | PASS |
| Sorting unit suites | `npx jest src/sorting` | 7 suites, 165 tests pass | PASS |
| Types and lint | `npm run typecheck`, `npm run lint` | clean | PASS |
| Browser flows on a fresh export | `RUMMAGE_DATA=fixture npm run export:test`, then `npx playwright test sorting save-failure big-pile catalog-stall` | 8/8 pass | PASS |

I did not re-run the full Playwright suite or server `cargo test` (174/174 per the orchestrator's latest gate report).

### Probe Execution

SKIPPED: the phase declares no probe scripts.

### Requirements Coverage

All 11 phase IDs appear in PLAN frontmatter (SORT-01: 03-02/04/09; SORT-02/03/07: 03-04; SORT-04: 03-03; SORT-05: 03-02/05/07; SORT-06: 03-03/07; SORT-08: 03-02/04/06/08; SORT-09: 03-02/03/06; SORT-10: 03-01 to 03-06; SETS-02: 03-01) and in REQUIREMENTS.md. No orphans.

| Requirement | Status | Evidence |
| ----------- | ------ | -------- |
| SORT-01 | SATISFIED | Header and ring; opens offline within the catalog deadline; failed load reaches `failed` state, not a permanent spinner |
| SORT-02 | SATISFIED | Rail chips, ordering, highlight |
| SORT-03 | SATISFIED | `initialPile` and `currentPile` |
| SORT-04 | SATISFIED | Pile summary, `role="switch"` |
| SORT-05 | SATISFIED | Stacked stepper, 44 px buttons |
| SORT-06 | SATISFIED | Disabled +, border, Found section, Hide found, category order |
| SORT-07 | SATISFIED | Footer text, hint, Next |
| SORT-08 | SATISFIED | Code, browser and device (UAT test 3) |
| SORT-09 | SATISFIED IN CODE; DEVICE CHECK DEFERRED | Virtualised and bounded; iPhone Safari smoothness unproven, deferred by the user to Phase 4 staging |
| SORT-10 | SATISFIED | Labels, colour names as text, "All found"/"Done" |
| SETS-02 | SATISFIED for Phase 3 scope | Two of three card states; shopping-list state is Phase 7 |

REQUIREMENTS.md bookkeeping is stale: SETS-02, SORT-02/03/04/07/09 are unchecked and its traceability table reads "Gaps Found" for them. From this verification, SORT-02/03/04/07 can be marked complete; SORT-09 should stay open until the staging fling-scroll check; SETS-02 stays open until Phase 7.

### Anti-Patterns Found

| File | Line | Pattern | Severity |
| ---- | ---- | ------- | -------- |
| `app/src/app/set/[setNum].tsx` / `useSortingSet.ts` | 126 / 106-109 | Duplicate disposal of the same store (review IN-01, necessity) | INFO |
| `app/src/sorting/useSortingSet.ts` | ~141 | Unreachable `failed` branch (IN-02, necessity) | INFO |
| `app/src/sorting/store.ts` | 336, 360 | Revive of a disposed store as a side effect of two unrelated setters (IN-07) | INFO |

No TBD/FIXME/XXX markers in `app/src` or `app/e2e`. Review `03-REVIEW.md` (re-review of the quick task) reports 0 critical, 0 warnings, 5 info. `03-REVIEW-DISPOSITION.md`: WR-01, WR-02, CR-01, WR-03, WR-04 fixed; IN-05 and IN-06 deferred; IN-01 to IN-04 and IN-07 open (info only, none blocks the goal).

## Human Verification Required

None outstanding. UAT is complete (`03-UAT.md`): test 2 pass (hedged wording), test 3 pass, test 1 skipped as an accepted deferral.

Follow-up (not a gate): on Phase 4 staging, fling-scroll the biggest pile of the synthetic 1,500-part set in iPhone Safari (expect no blank rows or stutter, taps still land), then tick SORT-09.

## Gaps Summary

No gaps. The WR-01/WR-02 fixes are present in the code, tested, and do not disturb the "never lost" path. Status is `passed` because the only remaining item is an explicit, recorded user decision to defer the SORT-09 device check; that decision is a judgement call the caller may overrule by setting the status back to `human_needed`.

---

_Verified: 2026-11-30_
_Verifier: Claude (gsd-verifier)_
