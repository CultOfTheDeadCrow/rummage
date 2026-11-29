---
phase: 03-sorting-screen
verified: 2026-11-29T22:10:00Z
status: human_needed
score: 8/8 must-haves verified (code and browser); 3 device-only items outstanding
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
  - "app/src/sorting/flatten.ts"
  - "app/src/sorting/scrollRetry.ts"
  - "app/src/sorting/store.ts"
  - "app/src/sorting/useSortingSet.ts"
  - "app/src/sorting/writeQueue.ts"
covered_digest: "v4:sha256:f3acab715012bf6929dd8f5af368eb1463be8488a70e288cbba63b55977ca856"
behavior_unverified: 3
re_verification:
  previous_status: gaps_found
  previous_score: 8/10
  gaps_closed:
    - "Found counts are never lost: a failed write is kept and can be retried (writeQueue CR-01)"
    - "SORT-05: the stepper's 'found / required' is readable at phone widths (stacked stepper)"
  gaps_remaining: []
  regressions: []
behavior_unverified_items:
  - truth: "SORT-09: the largest pile of a 1,500-part set scrolls smoothly in Safari on a mid-range iPhone"
    test: "On an iPhone, open the synthetic 1,500-part set, go to the biggest pile and fling-scroll top to bottom"
    expected: "No blank rows or visible stutter; taps still land at once while scrolling"
    why_human: "Virtualisation is verified in code and by a Playwright window-bound test (re-run here, passes), but smoothness on real Safari cannot be checked here. FlashList is not installed (documented fallback)."
  - truth: "Taps feel instant (under 16 ms per write) and the count updates on the same frame on a mid-range iPhone"
    test: "Hammer + on one part and tap across several parts on a real iPhone"
    expected: "The shown count moves on the same frame; no double-tap zoom or text selection; the stepper's buttons are comfortable to hit with Larger Text on an iPhone 14"
    why_human: "Optimistic synchronous display and per-part queue are verified in code and tests; real Safari timing and touch-action behaviour need a device"
  - truth: "SORT-08: iPad and notched-iPhone layout (side rail in landscape, 4-6 columns, rotation, split view, landscape safe-area padding), Larger Text chip wrapping, recent-changes sheet slide/scrim, native back gesture"
    test: "On an iPad (A16) and an iPhone 14: rotate (notched landscape), enter split view, set Larger Text, open Recent changes, swipe back"
    expected: "Content, banner and footer start right of the notch inset; column count and rail follow the window; chips wrap without clipping; sheet slides and dims; back gesture returns to Sets"
    why_human: "Layout logic is unit-tested (inset arithmetic, padding render tests) and Playwright-checked at desktop widths; real device behaviour is not"
human_verification:
  - test: "Biggest-pile fling scroll on iPhone (SORT-09)"
    expected: "Smooth, no blank rows"
    why_human: "Real Safari rendering performance"
  - test: "Tap latency, no double-tap zoom, stepper touch comfort with Larger Text on iPhone 14"
    expected: "Count updates on the same frame; stacked stepper buttons easy to hit"
    why_human: "Real device timing, touch behaviour and dynamic type"
  - test: "Notched-iPhone landscape look; iPad rotation / split view / side rail; sheet slide; back gesture"
    expected: "As described in the behavior-unverified list"
    why_human: "Real device layout and gestures"
---

# Phase 3: Sorting Screen Verification Report

**Phase Goal:** Users can sort a set pile by pile, tapping counts that feel instant and are never lost.
**Verified:** 2026-11-29
**Status:** human_needed
**Re-verification:** Yes, after gap closure (plans 03-07 to 03-10)

## Summary

Both gaps from the first verification are closed, checked against the code and in a browser, not from the SUMMARY files:

1. **Never lost (was CR-01).** `writeQueue.ts` now keeps one `Entry` per failed change. A stored write removes only its own entry (a replay) or the same key's entries that are not being replayed. I re-ran the original reproduction with a throwaway jest test (deleted afterwards): part A fails, part B is stored, and A is still on `failures()`. A second `retry()` pressed while the first runs replays nothing twice (A reached storage once). When A's replay fails while B's succeeds, A stays listed. Playwright `save-failure.spec.ts` proves it in the browser (passes).
2. **Readable count (was SORT-05 gap).** `Stepper.tsx` is now stacked: a full-width count button ("found / required" over the status line, no `numberOfLines`) on top, and the - and + buttons (44 px) on a row below. I rebuilt `export:test` and ran `stepper-fit.spec.ts`: at 320 px and 390 px, for 3-digit ("0 / 350") and 4-digit ("0 / 1,500") quantities, before and after fill, no node has scrollWidth > clientWidth, no text is wider than its node, nothing leaves the tile, all three controls are at least 44 x 44 and do not overlap. The spec measures real DOM geometry (Range widths and rectangles), so it is evidence, not presence. Both widths pass.

The remaining open items are device-only and could not be proven here, so the status is `human_needed`, not `passed`. There are no gaps, no blockers.

Gate evidence run here, on current `main`: `npm run typecheck` clean, `npm run lint` clean, `npx jest` 20 suites / 459 tests pass; fresh `RUMMAGE_DATA=fixture npm run export:test`, then Playwright `stepper-fit`, `save-failure`, `catalog-stall`, `layout`, `big-pile` 7/7 pass. I did not re-run the full 57-test Playwright suite or server `cargo test`; those rest on the orchestrator's report. No `TBD/FIXME/XXX` markers in `app/src` or `app/e2e`. The working tree has no changes apart from the two untracked planning paths that were already there (`dist/` is ignored).

## Observable Truths

| #   | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1   | SC1: one pile at a time; header, rail chips with ring/name/"N left"/"Done", unfinished first, selected highlighted; opens on last-worked or fullest pile | VERIFIED | Unchanged from first verification (`piles.ts`, `PileRail`, `piles.spec.ts`); jest and layout spec still pass, no regression |
| 2   | SC2: pile name, "N to find · M found", Hide found switch, tiles with image/name/colour/part number and stepper with 44 px buttons and a readable "found / required"; complete part disables +, gets border, moves to end / hides; category then size | VERIFIED | Stepper stacked and measured at 320/390 px with 3- and 4-digit counts (`stepper-fit.spec.ts` passes); `stepper.test.tsx` pins labels and disabled states; move/hide covered by `sorting.spec.ts` and store tests |
| 3   | SC3: footer "N left in <pile>", shopping-list note, "Next: <pile>"; Sets card shows pile in progress + parts left or "Ready to build"; ring percentage | VERIFIED | `FooterBar.tsx`, `SetCard.tsx`, `cardState.test.ts`, `sets-list.spec.ts`. Shopping-list count pill deferred to Phase 7 by the roadmap note (below) |
| 4   | SC4: column count from window width, recalculates on rotation/split view, side rail on iPad landscape; landscape notch insets honoured | VERIFIED (code, desktop) | `columnsFor`, live-resize `layout.spec.ts` (re-run, passes). New: `gridSidePadding(insets)` in `flatten.ts` is the single source used by `[setNum].tsx` (grid, banner) and `FooterBar.tsx`, and by `contentWidthFor`; `gridLayout.test.tsx` and `flatten.test.ts` pin the arithmetic. Real device landscape is in the human list |
| 5   | SC5: biggest pile scrolls smoothly in Safari; accessible labels; colour names as text; no status by colour alone | PRESENT_BEHAVIOR_UNVERIFIED | Virtualised FlatList; `big-pile.spec.ts` (re-run, passes) asserts a bounded mounted window top to bottom. Stepper keeps aria-label / aria-valuetext / "All found" text. Smoothness on Safari is a device check |
| 6   | Counts survive reload: a tap is stored durably in one transaction (part, set totals, pile totals, history) | VERIFIED | `DexieEngine.applyChange`; `sorting.spec.ts` reload and ten-fast-clicks tests; unchanged by the gap closure |
| 7   | A tap shows at once and is written in tap order per part | VERIFIED (logic) | Per-key promise chain in `writeQueue.ts`; optimistic store; `store.test.ts`. Device timing is a human item |
| 8   | Never lost: a failed write reverts the screen, stays on the failure list until its own change is stored, and the banner stays | VERIFIED | Reproduced and passing: A fails, B stored, A still listed; double retry replays once; replay of A failing while B succeeds keeps A. `store.test.ts` (cases at 213, 271, 289), `save-failure.spec.ts` in Chromium. See "Judgement of WR-01 / WR-02" below for the one lifecycle edge |
| 9   | Storage v2 with tested v1 upgrade, cached families/categories; a stored set opens without the network | VERIFIED | `schema.ts`, `DexieEngine.test.ts`, `upgrade.spec.ts`; new: catalog downloads bounded by `CATALOG_TIMEOUT_MS` (10 s, `fetchJson` `timeoutMs`), `catalog-stall.spec.ts` (both cases pass: set opens, Add set finishes with a stalled catalog) |
| 10  | Recent changes sheet with Undo | VERIFIED | `RecentChangesSheet.tsx`, `history.spec.ts`, `recentChanges.test.tsx` (no regression) |

**Score:** 8/8 truths verified at code and browser level (SC5 counted as the device-only item, truths 1-4 and 6-10 verified); 3 present but behavior-unverified items on device. No FAILED truth.

### Deferred Items

| # | Item | Addressed In | Evidence |
| --- | ---- | ------------ | -------- |
| 1 | SETS-02 third state: number of parts on the shopping list | Phase 7 | ROADMAP Phase 3 notes and Phase 7 notes: "This phase also completes SETS-02 by adding the third set-card state" |

## Required Artifacts

| Artifact | Status | Details |
| -------- | ------ | ------- |
| `app/src/sorting/writeQueue.ts` | VERIFIED | Per-entry failure list with `replaying` flag; used by `createSorting` and the failure banner; behavior reproduced |
| `app/src/sorting/store.ts` | VERIFIED | `settle`/`revert` call `startMoveTimerIfIdle` (moved-back parts return to their category without a further tap) |
| `app/src/sorting/useSortingSet.ts` | VERIFIED | `createSorting` built once per load in the load effect, disposed by an effect on replacement/unmount |
| `app/src/components/Stepper.tsx` | VERIFIED | Stacked layout; 44 px controls; testIDs `stepper-count`, `stepper-status`; imported by `PartTile` |
| `app/src/sorting/flatten.ts` (`gridSidePadding`, `contentWidthFor`) | VERIFIED | Used by the screen, the grid and the footer |
| `app/src/sorting/scrollRetry.ts` | VERIFIED | Bounded, clamped retry; wired in `SortingGrid` |
| `app/src/catalog/fetchJson.ts`, `loadCatalog.ts` | VERIFIED | Deadline over response and body; set index/set file downloads keep no deadline |
| `app/e2e/stepper-fit.spec.ts`, `save-failure.spec.ts`, `catalog-stall.spec.ts` | VERIFIED | Exist, substantive, all pass when run here |

## Key Link Verification

| From | To | Status |
| ---- | -- | ------ |
| Stepper onPlus/onMinus/onFill to store (optimistic) then writeQueue then `progress.applyChange` | WIRED |
| writeQueue failures to `SaveFailureBanner` and `queue.retry` (reapply through the store) | WIRED, no longer clearable by another key's success |
| `[setNum].tsx` and `FooterBar` to `gridSidePadding` | WIRED |
| `useSortingSet` to `loadCatalog` (bounded) and `createSorting` | WIRED |
| `SortingGrid` `onScrollToIndexFailed` to `createScrollRetry` | WIRED |

## Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Unit suite | `npx jest` | 20 suites, 459 tests pass | PASS |
| Types / lint | `npm run typecheck`, `npm run lint` | no output | PASS |
| Failure of A survives B's success; double retry replays once; A's failed replay survives B's replay | throwaway jest test (deleted) | all assertions held | PASS |
| Stepper count readable at 320 / 390 px, 3- and 4-digit | Playwright `stepper-fit` on a fresh export | 2/2 | PASS |
| Failed write survives another part; banner retry stores it | Playwright `save-failure` | pass | PASS |
| Stored set opens, Add set finishes with a stalled catalog | Playwright `catalog-stall` | 2/2 | PASS |
| Column/rail follow width; 1,500-part pile virtualised | Playwright `layout`, `big-pile` | pass | PASS |

## Probe Execution

SKIPPED: the phase declares no probe scripts.

## Requirements Coverage

All 11 phase IDs appear in PLAN frontmatter (SORT-01 in 03-02/04/09; SORT-02/03/07 in 03-04; SORT-04 in 03-03; SORT-05 in 03-02/05/07/10; SORT-06 in 03-03/07; SORT-08 in 03-02/04/06/08; SORT-09 in 03-02/03/06; SORT-10 in 03-01 to 03-06/10; SETS-02 in 03-01) and in REQUIREMENTS.md. No orphans.

| Requirement | Status | Evidence |
| ----------- | ------ | -------- |
| SORT-01 | SATISFIED | Header and ring; the screen opens offline within the catalog deadline |
| SORT-02 | SATISFIED | Rail chips, ordering, highlight |
| SORT-03 | SATISFIED | `initialPile` + `currentPile` |
| SORT-04 | SATISFIED | Pile summary and `role="switch"` |
| SORT-05 | SATISFIED | Stacked stepper: full count and status line at 320/390 px (measured), 44 px buttons |
| SORT-06 | SATISFIED | Disabled +, border, Found section, Hide found, category order; moved-back parts return after a failed write |
| SORT-07 | SATISFIED | Footer text, hint, Next |
| SORT-08 | SATISFIED in code; device check outstanding | `columnsFor`, resize, side rail, safe-area padding |
| SORT-09 | NEEDS HUMAN | Virtualised and bounded; Safari smoothness unproven; FlashList not installed (documented fallback) |
| SORT-10 | SATISFIED | Labels unchanged by the restack, colour names as text, "All found"/"Done" text states |
| SETS-02 | SATISFIED for Phase 3 scope | Two of three card states; shopping-list count state is Phase 7 by roadmap |

REQUIREMENTS.md bookkeeping: its traceability table still reads "Gaps Found" for SETS-02, SORT-02/03/04/07/09, and the checkbox list marks SORT-02, 03, 04, 07, 09 and SETS-02 as unchecked. That is stale relative to this verification (SETS-02 stays open until Phase 7; SORT-09 until the device check). The orchestrator should update the tracking after the human step.

## Anti-Patterns Found

| File | Line | Pattern | Severity |
| ---- | ---- | ------- | -------- |
| `app/src/sorting/store.ts` | 225-229, 311-323 | A late settle/revert on a disposed store can arm a move timer (review WR-01) | WARNING, does not block |
| `app/src/sorting/useSortingSet.ts` | 62-101 | A throw in the `.then` success callback is not routed to the `failed` handler (review WR-02) | WARNING, does not block |
| `app/src/sorting/useSortingSet.ts` | 141 | Unreachable `failed` branch, duplicate store disposal in the screen (IN-01/02, necessity) | INFO |

No debt markers. 03-REVIEW-DISPOSITION.md lists WR-01, WR-02, IN-01 to IN-04 as `open` (6 open); it was recorded by the review step after 03-10, so the plan-10 truth "no finding left open" describes the earlier review. The newer review's findings are carried as open items.

## Judgement of WR-01 / WR-02 (do they block the phase goal?)

- **WR-01 (timer armed on a disposed store): does not block.** It is reachable only after the screen has been left (or another set loaded) while a write is still in flight. The write itself still reaches storage; the only effect is a 1.15 s timer that mutates an unobserved store. Nothing on screen reads it, no count is lost, and counts and tap latency are unaffected. The cost is a leaked timer, test hygiene (fake timers) and a minor cleanliness issue. The review's suggested one-flag fix is cheap; recommend including it in the next small fix batch.
- **WR-02 (throw in the load success callback gives a permanent spinner): does not block.** The reviewer could not construct an input that makes `createSortingStore` throw, and rows come from validated Dexie data. It is a robustness gap for a future bug, not a defect in any path the goal covers. The fix is a one-line `.catch`. Recommend fixing it together with WR-01, but it does not gate the phase.

Neither affects "tapping counts that feel instant and are never lost".

## Human Verification Required

### 1. Biggest-pile scroll (SORT-09)

**Test:** On an iPhone, open the synthetic 1,500-part set, go to the biggest pile and fling-scroll top to bottom.
**Expected:** No blank rows or visible stutter; taps still register while scrolling.
**Why human:** Real Safari rendering performance; FlashList is not installed so the fallback virtualised FlatList is what runs.

### 2. Tap latency and stepper comfort

**Test:** On an iPhone 14, hammer + on one part and tap across several parts; repeat with Larger Text on.
**Expected:** The count changes on the same frame, no double-tap zoom or text selection; the stacked count / - / + controls are comfortable to hit and nothing clips at the larger size.
**Why human:** Real device timing, touch-action and dynamic type.

### 3. Notched-iPhone landscape and iPad layout

**Test:** Rotate an iPhone with a notch to landscape; on an iPad rotate and use split view; open Recent changes; swipe back.
**Expected:** Pile content, save banner and footer start beside the notch inset and tiles fill the space exactly; 4-6 columns and the side rail follow the window; chips wrap with Larger Text; the sheet slides and dims; the back gesture returns to Sets.
**Why human:** Real device insets and gestures; only inset arithmetic and desktop widths are testable here.

## Gaps Summary

No gaps. Both previously failed truths (failure list wiped by another key's success; clipped "found / required") are fixed and proven by independent reproduction and browser measurement. The phase moves to `human_needed` solely for the three device checks above, which no automated check here can substitute.

---

_Verified: 2026-11-29_
_Verifier: Claude (gsd-verifier)_
