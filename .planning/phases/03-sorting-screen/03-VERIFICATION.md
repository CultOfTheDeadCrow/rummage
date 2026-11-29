---
phase: 03-sorting-screen
verified: 2026-11-29T18:30:00Z
status: gaps_found
score: 8/10 must-haves verified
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
  - "app/src/components/PartTile.tsx"
  - "app/src/components/Stepper.tsx"
  - "app/src/sorting/store.ts"
  - "app/src/sorting/writeQueue.ts"
covered_digest: "v4:sha256:8596aa5c01a5f2eb805f211b98c32150600560a1292bff951a81b82b4bd15020"
behavior_unverified: 3
gaps:
  - truth: "Found counts are never lost (phase goal; core value): a failed write is kept and can be retried"
    status: failed
    reason: "writeQueue.ts clears the whole failure list whenever ANY key's write succeeds. Reproduced with a throwaway jest test: apply() fails for part A, then succeeds for part B. After A fails the list holds [A]; after B succeeds the list is empty, A stays reverted on screen, and the 'Couldn't save. Tap to retry.' banner disappears. A's tap is silently lost."
    artifacts:
      - path: "app/src/sorting/writeQueue.ts"
        issue: "Lines 94-97: `replaced = false; if (failed.length > 0) setFailures([])` runs on every success regardless of key. The same flaw erases a second failure of A during retry() when B's replay succeeds."
    missing:
      - "On success, remove only the failures that this success resolves (same key); keep the other keys' failures"
      - "In retry(), drop an item from the list only once its own replay succeeded"
      - "Unit test: fail A, succeed B, assert A is still in failures() and the banner stays"
  - truth: "SORT-05: each part tile shows a stepper with 'found / required' (readable count) and 44x44 px buttons"
    status: failed
    reason: "The count column is flex:1 between two fixed 44 px buttons inside a ~174 px tile at 390 px width, with numberOfLines={1}. Measured in Chromium against a fresh export of the fixture: at 390 px the column is ~48 px and fits only a 2-digit total ('0 / 29' is 48 px wide). 'found / required' with a 3-digit side (about 70-85 px) cannot fit and is ellipsised; at 320 px even '0 / 29' is clipped (scrollWidth 48 > clientWidth 44). The count is the number the screen exists to show, on the exact phone-width target. Tests never use a 3-digit quantity or a phone viewport, so they pass."
    artifacts:
      - path: "app/src/components/Stepper.tsx"
        issue: "count AppText numberOfLines={1} in a flex:1 / minWidth 44 column; no wrap, shrink or stacked layout for narrow tiles"
      - path: "app/src/components/PartTile.tsx"
        issue: "tile width ~139 px (320 viewport), 174 px (390), 194 px (430), with 10 px padding and a 1.5 px border"
    missing:
      - "Stack the count full-width above the +/- row when the inner width minus the two buttons is too small (about < 96 px), or widen tiles on phones"
      - "Playwright check at 390 and 320 px that no count text has scrollWidth > clientWidth, including a fixture part with 3-digit quantity"
behavior_unverified_items:
  - truth: "SORT-09: the largest pile of a 1,500-part set scrolls smoothly in Safari on a mid-range iPhone"
    test: "On an iPhone, open the synthetic 1,500-part set, go to the biggest pile and fling-scroll top to bottom"
    expected: "No blank rows or visible stutter; taps still land at once while scrolling"
    why_human: "Virtualisation is verified in code and by a Playwright window-bound test, but smoothness on real Safari cannot be checked here. FlashList is not installed (documented fallback)."
  - truth: "Taps feel instant (under 16 ms per write) and tap latency on a mid-range iPhone"
    test: "Hammer + on one part and tap across several parts on a real iPhone"
    expected: "The shown count moves on the same frame; no double-tap zoom or text selection"
    why_human: "Optimistic synchronous display and per-part queue are verified in code and tests; real Safari timing and touch-action behaviour need a device"
  - truth: "SORT-08: iPad layout (side rail in landscape, 4-6 columns, rotation, split view), Larger Text chip wrapping, recent-changes sheet slide/scrim, native back gesture"
    test: "On an iPad (A16) and iPhone 14: rotate, enter split view, set Larger Text, open Recent changes, swipe back"
    expected: "Column count and rail follow the window, chips wrap without clipping, sheet slides and dims, back gesture returns to Sets"
    why_human: "Layout logic is unit-tested and Playwright-checked on desktop widths; real device behaviour is not"
human_verification:
  - test: "Biggest-pile fling scroll on iPhone (SORT-09)"
    expected: "Smooth, no blank rows"
    why_human: "Real Safari rendering performance"
  - test: "Tap latency and no double-tap zoom on iPhone"
    expected: "Count updates on the same frame"
    why_human: "Real device timing and touch behaviour"
  - test: "iPad rotation / split view / side rail, Larger Text chips, sheet slide, back gesture"
    expected: "As described in the behavior-unverified list"
    why_human: "Real device layout and gestures"
---

# Phase 3: Sorting Screen Verification Report

**Phase Goal:** Users can sort a set pile by pile, tapping counts that feel instant and are never lost.
**Verified:** 2026-11-29
**Status:** gaps_found
**Re-verification:** No, initial verification

## Summary

The screen is built and wired end to end: a set opens on a remembered or fullest pile, the pile rail, header, tiles, steppers, footer Next, Hide found, history sheet and Sets-card state line all exist, are connected to Dexie (one transaction per tap updates the part, set totals, pile totals and history) and are covered by 409 jest tests (re-run here: pass, typecheck and eslint clean) and Playwright specs. But two defects break the phase promise, one on each half of the goal sentence:

1. "Never lost" is not true in the failure path (CR-01, reproduced).
2. The stepper's "found / required" is clipped on phone widths, so the central number is not reliably readable (reproduced in a browser at 320/390 px).

## Observable Truths

| #   | Truth (ROADMAP success criterion) | Status | Evidence |
| --- | --------------------------------- | ------ | -------- |
| 1   | SC1: one pile at a time; header (back, name, number, parts left, ring); rail chips with ring, name, "N left"/"Done", unfinished first, finished last, selected highlighted; opens on last-worked or fullest pile | VERIFIED | `SortingHeader`, `PileRail`, `PileChip`, `piles.ts` (initialPile: remembered pile else most left), `setCurrentPile` wired in `set/[setNum].tsx:68,110`; `piles.spec.ts` (rail, Next, chip, reopen on the pile), `piles.test.ts`, `rail.test.tsx` |
| 2   | SC2: pile name, "N to find · M found", Hide found switch, tiles with image, name, colour, part number and stepper with 44 px buttons; complete part disables +, gets border, moves to end / hides; ordered by category then size | FAILED (partial) | Everything exists and is tested (`SwitchRow role="switch"`, `PartTile`, `flatten.ts`, `sorting.spec.ts` move/hide/persist, category heading test). But the stepper count "found / required" is ellipsised on phone widths (gap 2). Buttons are 44 px (`size.touch`) |
| 3   | SC3: footer "N left in <pile>", shopping-list note, "Next: <pile>" jumps to next pile with parts left; Sets card shows pile in progress + parts left or "Ready to build"; ring shows percentage | VERIFIED | `FooterBar.tsx:43,103-112`, `SetCard.tsx:24-28,71,119`, `cardState.test.ts`, `sets-list.spec.ts`, `piles.spec.ts` ("Last pile"/"All piles done"). The shopping-list pill is deferred to Phase 7 by the roadmap note |
| 4   | SC4: column count from window width (~170 px tiles; 2 on phone, 4-6 on iPad), recalculates on rotation/split view, side rail on iPad landscape | VERIFIED (code, desktop) | `columnsFor(width, target=170)` in `flatten.ts`, unit-tested at several widths; `layout.spec.ts` resizes live and keeps the first visible part; side rail from 1000 px in `piles.spec.ts`. Real iPad rotation/split view is in the human list |
| 5   | SC5: biggest pile scrolls smoothly in Safari; steppers and rings have accessible labels; colour names as text; no status by colour alone | PRESENT_BEHAVIOR_UNVERIFIED | Virtualised FlatList (`SortingGrid.tsx`), `big-pile.spec.ts` asserts a bounded mounted window top to bottom. Labels verified in `Stepper.tsx` (aria-label, aria-valuetext, "All found" text with success colour), `ProgressRing` labels, `a11y.spec.ts` DOM checks. Smoothness on Safari is a device check |
| 6   | Counts survive reload: a tap is stored durably (part, set totals, pile totals, history in one transaction) | VERIFIED | `DexieEngine.applyChange` (one `rw` transaction, clamped via `nextCount`, history pruned); `sorting.spec.ts` "survives a reload", "ten fast clicks are ten stored steps"; `readStoredCount` reads IndexedDB directly |
| 7   | Tap shows instantly and writes in tap order per part | VERIFIED (logic) | Per-key promise chain in `writeQueue.ts`; optimistic store; `store.test.ts`. Device timing is a human item |
| 8   | A failed write reverts the screen and is kept for retry (never lost) | FAILED | CR-01: failure list wiped by any other key's success (reproduced). See gap 1 |
| 9   | Storage v2 with tested v1 upgrade, cached families/categories | VERIFIED | `schema.ts`, `DexieEngine.test.ts`, `upgrade.spec.ts`, `catalog.test.ts` |
| 10  | Recent changes sheet with Undo (plan 03-05) | VERIFIED | `RecentChangesSheet.tsx`, `history.ts`, `history.spec.ts`, `recentChanges.test.tsx`. Note IN-01 (undo repeatable on one entry) is open |

**Score:** 8/10 truths verified, 3 present but behavior-unverified items on device (SC5 smoothness, tap latency, iPad/gestures).

## Required Artifacts (spot-checked, three levels)

| Artifact | Status | Details |
| -------- | ------ | ------- |
| `app/src/sorting/writeQueue.ts` | EXISTS, WIRED, DEFECTIVE | Used by `createSorting` and `SaveFailureBanner`; failure bookkeeping wrong (gap 1) |
| `app/src/components/Stepper.tsx` | EXISTS, WIRED, DEFECTIVE | Used by `PartTile`; count clipped on phones (gap 2) |
| `app/src/components/SortingGrid.tsx` | VERIFIED | Virtualised FlatList; rows from `flatten.ts` with column count as parameter |
| `app/src/sorting/store.ts`, `createSorting.ts`, `useSortingSet.ts` | VERIFIED | Store to queue to `progress.applyChange` wired |
| `app/src/data/engines/dexie/DexieEngine.ts` (`applyChange`) | VERIFIED | Real transaction, FLOWING data |
| `PileRail`, `PileChip`, `PileHeader`, `SortingHeader`, `FooterBar`, `SwitchRow`, `SetCard`, `RecentChangesSheet` | VERIFIED | Present, imported by the set screen / Sets list |
| `app/src/sorting/piles.ts` | VERIFIED | Pile order, remembered/most-left selection, card state |

## Key Links

| From | To | Status |
| ---- | -- | ------ |
| Stepper onPlus/onMinus/onFill | store (optimistic) then writeQueue then `progress.applyChange` | WIRED |
| `set/[setNum].tsx` pile change | `sets.setCurrentPile` | WIRED |
| writeQueue failures | `SaveFailureBanner` + `queue.retry` | WIRED, but failure list can be wrongly cleared (gap 1) |
| `SetsList`/`SetCard` | `piles.ts` card state from stored `piles` totals | WIRED |

## Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Full unit suite | `npx jest` | 17 suites, 409 tests pass | PASS |
| Types / lint | `tsc --noEmit`, `eslint src` | no output | PASS |
| Failure of A survives success of B | throwaway jest test on `createWriteQueue` (deleted afterwards) | `failures()` is `[]` after B succeeds, A reverted | FAIL (gap 1) |
| Stepper count not clipped | throwaway Playwright test on a fresh `export:test` build, fixture 4535-1 | 320 px: "0 / 29" scrollWidth 48 > clientWidth 44; 390 px: "0 / 29" fits at exactly 48, so 3-digit totals cannot (text of 9 chars at 17 px is wider than the ~51 px column) | FAIL (gap 2) |

The two throwaway specs were removed; the working tree is unchanged apart from the untracked planning files that were there already. I did not re-run the full Playwright suite; the orchestrator's 52/52 report was not re-checked.

## Requirements Coverage

| Requirement | Status | Evidence |
| ----------- | ------ | -------- |
| SORT-01 | SATISFIED | Header and ring, one pile shown |
| SORT-02 | SATISFIED | Rail chips, ordering, highlight |
| SORT-03 | SATISFIED | `initialPile` + `currentPile` |
| SORT-04 | SATISFIED | Pile header summary and `role="switch"` |
| SORT-05 | BLOCKED (partial) | Stepper exists with 44 px buttons, but "found / required" is truncated on phone widths |
| SORT-06 | SATISFIED | Disable +, border, move to Found section, Hide found, category order |
| SORT-07 | SATISFIED | Footer text, hint, Next states |
| SORT-08 | SATISFIED in code; device check outstanding | `columnsFor`, live resize, side rail from 1000 px |
| SORT-09 | NEEDS HUMAN | Virtualised and bounded; Safari smoothness unproven; FlashList not installed (documented fallback) |
| SORT-10 | SATISFIED | Labels, colour name text, "All found"/"Done" text states, focus outline |
| SETS-02 | SATISFIED (Phase 7 pill deferred by roadmap) | `SetCard` three states minus shopping-list pill |

All 11 IDs from the phase are accounted for in REQUIREMENTS.md (traceability table maps each to Phase 3). No orphaned requirement IDs. REQUIREMENTS.md already marks all as Complete; SORT-05 and the "never lost" part of the goal should not be treated as complete until the gaps close.

## Anti-Patterns

| File | Line | Pattern | Severity |
| ---- | ---- | ------- | -------- |
| `app/src/sorting/writeQueue.ts` | 94-97 | Global failure clear on per-key success | BLOCKER |
| `app/src/components/Stepper.tsx` | count text | `numberOfLines={1}` in a column that cannot fit 3-digit counts | BLOCKER |
| `app/src/sorting/useSortingSet.ts` | 60-65 | No timeout on catalog fetch (WR-01): screen can stay on loading | WARNING |
| set screen / grid | n/a | WR-02: part left in wrong section after a failed write or settle; WR-03 landscape safe-area inset subtracted but not applied | WARNING |
| `app/src/sorting/createSorting` hook | n/a | WR-04 store/queue created in `useMemo` | WARNING |

No TBD / FIXME / XXX markers found in `app/src` or `app/e2e`. The 03-REVIEW findings (1 critical, 4 warnings, 6 info) are all still `open` in `03-REVIEW-DISPOSITION.md`.

## Other Notes

- UI audit (`03-UI-REVIEW.md`, 16/24) is source-derived; its stepper BLOCKER is confirmed here by measurement. Its other items (no focal tile, spacing literals, "Back" label on loading states, failure banner placement) are warnings, not goal failures.
- Pending writes live in an in-memory queue; there is no flush on tab close or backgrounding. A tap written within the last few milliseconds before the app is killed is a theoretical loss window worth a device check, but it is not shown to fail here.

## Gaps Summary

Fix CR-01 in `writeQueue.ts` (per-key failure resolution, retry removes only items that replayed successfully, add the A-fails/B-succeeds test) and fix the stepper layout on narrow tiles (stack the count above the +/- row or widen phone tiles, add a 390 and 320 px no-clipping test with a 3-digit quantity). Both are small, local changes. After that the phase is in a `human_needed` state: the device checks above (Safari scroll smoothness, tap latency, iPad rotation and split view, Larger Text, sheet slide, back gesture) remain. WR-01 to WR-04 should be triaged in the same closure round, since WR-02 also touches the failed-write path.

---

_Verified: 2026-11-29_
_Verifier: Claude (gsd-verifier)_
