---
phase: 03-sorting-screen
plan: 05
subsystem: ui
tags: [react-native, modal, bottom-sheet, undo, history, playwright, jest]

requires:
  - phase: 03-sorting-screen
    provides: "progress.listChanges, applyChange with change log, actions.undo, queue.subscribeStored and failures, Banner, SortingHeader (plans 03-02 and 03-04)"
provides:
  - "history.ts: entryText, relativeTime, undoChange (opposite delta clamped, disabled when nothing would change)"
  - "RecentChangesSheet: transparent-Modal bottom sheet listing the last 10 changes of a set, newest first, each with Undo"
  - "SortingHeader onHistory / historyButtonRef: 44x44 history button labelled Recent changes"
  - "PrimaryButton variant 'secondary' and accessibilityLabel; AppText accepts ref and a web tabIndex; focusNode helper"
affects: [phase verification, 06 sync (history is local only and must not be assumed to sync)]

plan_head_before: 9e21d1e3b86998b00a8f0931fd5a43cc67a6f1ae
plan_head_after: 834a8b5d8d2ec350e4be58ceea20e12431b043de

actuals:
  tokens: 11800
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Sheet content is a separate component mounted only while the sheet is open, so each opening starts from the header alone and reads storage again (no reset-in-effect)"
    - "Undo re-evaluates against the live store through useSyncExternalStore(subscribeTotals); the list is re-read after every subscribeStored event with a latest-read-wins guard"
    - "focusNode(ref): focus() on web, AccessibilityInfo.setAccessibilityFocus on native"

key-files:
  created:
    - app/src/sorting/history.ts
    - app/src/components/RecentChangesSheet.tsx
    - app/src/components/focusNode.ts
    - app/src/sorting/__tests__/history.test.ts
    - app/src/components/__tests__/recentChanges.test.tsx
    - app/e2e/history.spec.ts
  modified:
    - app/src/components/SortingHeader.tsx
    - app/src/components/PrimaryButton.tsx
    - app/src/components/AppText.tsx
    - "app/src/app/set/[setNum].tsx"

key-decisions:
  - "SheetBody is mounted only while visible (Modal children conditional) instead of resetting state in an effect, which the react-hooks/set-state-in-effect lint rule rejects and which also guarantees header-only-until-loaded on every opening"
  - "The scrim is a non-accessible, non-focusable Pressable (testID recent-changes-scrim): Close is the single labelled way out, so the accessible name 'Close recent changes' stays unique"
  - "AppText gets a typed ref and a web-only tabIndex (-1 | 0) so the sheet title can take focus from code; React 19 passes ref as an ordinary prop and react-native-web forwards tabIndex"
  - "RNW Modal already calls onRequestClose on Escape (keyup listener in ModalContent), so no extra keydown listener was added (RESEARCH A6 confirmed)"
  - "History stays local: nothing in this plan reads or writes anything outside progress.listChanges and the existing write queue"

patterns-established:
  - "Entries are worded by their applied delta (to - from), so an undo reads like any step"
  - "Day comparisons in relativeTime use local calendar days, so a daylight-saving change cannot turn Yesterday into a date"

requirements-completed: [SORT-05, SORT-10]

coverage:
  - id: D1
    description: "Recent changes button in the sorting header (44x44, history icon, label 'Recent changes') opens a sheet with the last 10 changes, newest first, loaded from storage"
    requirement: SORT-05
    verification:
      - kind: e2e
        ref: "app/e2e/history.spec.ts#the sheet lists the last taps, Undo adds an entry, and the list survives a reload"
        status: pass
      - kind: e2e
        ref: "app/e2e/history.spec.ts#twelve taps show the newest ten rows and the footnote"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/recentChanges.test.tsx#shows exactly 10 of 12 stored changes, newest first, with the footnote"
        status: pass
    human_judgment: false
  - id: D2
    description: "Entry wording (+1, U+2212 -1, Filled a-to-b, undo worded by delta) and time (Just now, min, h, Yesterday, d Mon), independent of time zone"
    requirement: SORT-05
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/history.test.ts#entryText and #relativeTime (also run under TZ=Pacific/Auckland and America/Los_Angeles)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Undo applies the opposite delta clamped to 0..required through the same store and queue as a tap, is recorded as a new top entry, never restores an absolute value, and is disabled when nothing would change"
    requirement: SORT-05
    verification:
      - kind: unit
        ref: "app/src/sorting/__tests__/history.test.ts#undoChange"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/recentChanges.test.tsx#applies the opposite delta on Undo and records it as a new top entry; keeps later taps; disables Undo when the opposite delta changes nothing"
        status: pass
      - kind: e2e
        ref: "app/e2e/history.spec.ts#the sheet lists the last taps, Undo adds an entry, and the list survives a reload"
        status: pass
    human_judgment: false
  - id: D4
    description: "Sheet states: empty, populated, partial, single row without divider, loading header-only, failed-undo banner above the list with the sheet kept open"
    requirement: SORT-05
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/recentChanges.test.tsx#RecentChangesSheet"
        status: pass
      - kind: e2e
        ref: "app/e2e/history.spec.ts#a set with no changes says so"
        status: pass
    human_judgment: false
  - id: D5
    description: "Close paths (Close button, scrim, Escape, back gesture) and focus: title on open, history button on close; 44x44 targets; level-2 heading; secondary PrimaryButton without accent"
    requirement: SORT-10
    verification:
      - kind: e2e
        ref: "app/e2e/history.spec.ts#focus moves to the sheet title on open and back to the history button on close"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/recentChanges.test.tsx#closes from the Close button and from the scrim; #makes every pressable at least 44 by 44; #PrimaryButton variants"
        status: pass
    human_judgment: false
  - id: D6
    description: "Sheet slide-in over 200 ms and its look (scrim at 70% bg, rounded top corners, 70% max height with scrolling list, row wrapping to 2 lines) on a real iPhone and iPad; the system back gesture on native"
    verification: []
    human_judgment: true
    rationale: "No test measures animation timing or rendered glyph wrapping, and the native back gesture is not exercised by Jest or Chromium (Escape stands in for it on web)"
  - id: D7
    description: "History is local only: nothing sends it off the device or adds it to a sync payload"
    requirement: SORT-05
    verification: []
    human_judgment: true
    rationale: "Prohibition verified by judgment: the plan adds no network call and reads history only through progress.listChanges; Phase 6 must decide whether it syncs"

duration: 45min
completed: 2026-11-29
status: complete
---

# Phase 3 Plan 05: Recent changes sheet Summary

**A "Recent changes" bottom sheet over a transparent RN Modal lists the last 10 stored steps of a set, newest first, with Undo that applies the opposite delta (clamped, optimistic, recorded as a new top entry), opened from a 44x44 history button in the sorting header.**

## Performance

- **Duration:** about 45 min (start time was not captured at launch; estimated from the first commit)
- **Completed:** 2026-11-29T16:19:00Z
- **Tasks:** 3
- **Files modified:** 10 (6 created, 4 modified)

## Accomplishments

- `history.ts` pins the copy and the rule: `entryText` (U+2212, U+2192, undo worded by applied delta), `relativeTime` (local calendar days, en-GB `<d> <Mon>`), `undoChange` (opposite delta, clamped, disabled when nothing changes).
- `RecentChangesSheet` loads `progress.listChanges` on open and after every stored write, shows the failure banner above the list, slides in over 200 ms (none under reduced motion), moves focus to its title on open and back to the history button on close, and closes by Close, scrim, Escape and the system back gesture.
- `PrimaryButton` gains the secondary variant and an `accessibilityLabel` (Phase 2 review item); Undo uses it with the label `Undo: <entry text>`.
- Tracer: after Task 1, `typecheck`, `export:test` and `e2e history.spec.ts piles.spec.ts` passed (list, undo to a new `-20` row and `0 / 20` tile, four rows after reload, Escape and Close).

## Task Commits

1. **Task 1: End-to-end history (tracer)** - `40e58ee` (feat)
2. **Task 2: Entry wording, relative time and the undo rule, pinned by unit tests** - `d641d3b` (test)
3. **Task 3: Sheet states, slide, focus and secondary button** - `834a8b5` (test)

**Plan metadata:** committed with this SUMMARY (docs: complete plan)

## Tracer gate

Tracer verified end-to-end, expanding: auto mode off, `human_verify_mode` end-of-phase and the `<verify>` is automated-only, so the gate re-ran `typecheck`, `export:test` and the two Playwright specs (4 tests passed) and continued without a checkpoint.

## Files Created/Modified

- `app/src/sorting/history.ts` - wording, time and undo rule (pure)
- `app/src/components/RecentChangesSheet.tsx` - Modal sheet, rows, footnote, empty and failure states, slide and focus
- `app/src/components/focusNode.ts` - web `focus()` / native accessibility focus
- `app/src/components/SortingHeader.tsx` - `onHistory` button and `historyButtonRef`
- `app/src/components/PrimaryButton.tsx` - `variant` and `accessibilityLabel`
- `app/src/components/AppText.tsx` - typed `ref` and web `tabIndex`
- `app/src/app/set/[setNum].tsx` - opens the sheet, returns focus to the history button on close
- `app/src/sorting/__tests__/history.test.ts` (17 tests), `app/src/components/__tests__/recentChanges.test.tsx` (18 tests), `app/e2e/history.spec.ts` (4 tests)

## Decisions Made

See `key-decisions` in the frontmatter. In short: the sheet body mounts only while open, the scrim is outside the accessibility tree, `AppText` carries a ref and web `tabIndex`, and RNW's Modal already handles Escape.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] AppText had no way to take a ref or a tabIndex**
- **Found during:** Task 3 (focus moves to the sheet title)
- **Issue:** The plan asks for a focusable title (`tabIndex={-1}`), but `AppTextProps` is `TextProps`, which declares neither `ref` nor `tabIndex`, so typecheck failed.
- **Fix:** Added `ref?: Ref<ComponentRef<typeof Text>>` (React 19 passes it as a normal prop) and a documented web-only `tabIndex?: 0 | -1` to `AppTextProps`.
- **Files modified:** `app/src/components/AppText.tsx`
- **Verification:** typecheck, lint, and the e2e focus test (`toBeFocused` on the title, then on the history button)
- **Committed in:** 834a8b5

**2. [Rule 1 - Bug] Resetting the entries in an effect trips the lint rule**
- **Found during:** Task 1 (first lint run)
- **Issue:** `setEntries(null)` inside the open/close effect fails `react-hooks/set-state-in-effect`.
- **Fix:** Split the open sheet into `SheetBody`, mounted only while `visible`, so state starts fresh on every opening; `listChanges` is read in an effect with a latest-read-wins guard.
- **Files modified:** `app/src/components/RecentChangesSheet.tsx`
- **Committed in:** 40e58ee

**3. [Process - TDD] Tasks 2 and 3 have no separate RED commit**
- **Found during:** Tasks 2 and 3
- **Issue:** The plan orders the implementation (Task 1, and in Task 3 the sheet) before the behavior tests, so each new test passed on its first run; there is no failing-test evidence to record, and none was fabricated.
- **Fix:** Tests committed as `test(03-05)`. To show they are not vacuous, `undoChange` was temporarily given the wrong sign: 8 tests failed; the file was restored before committing.
- **Committed in:** d641d3b, 834a8b5

**4. [Plan choice kept] Slide and title focus were added in Task 3, not Task 1**
- Task 1's sheet is functional without them; the plan assigns both to Task 3 step 2.

---

**Total deviations:** 4 (1 blocking, 1 bug, 1 process note, 1 ordering note)
**Impact on plan:** No scope change. No package added or changed.

## Issues Encountered

- The worktree had no `node_modules`; `npm ci` from the committed lockfile fixed that.
- The shell guard refuses compound git commands in this worktree, so commit steps were issued as separate plain commands.
- First e2e runs take about 2.5 minutes (the suite includes the 1,500-row perf guard and the spike benchmark).

## User Setup Required

None - no external service configuration required.

## Known Stubs

None.

## Threat Flags

None - no new endpoints, auth paths or schema changes. History stays in the local `change_log` and is read through the existing `progress.listChanges`; nothing here sends it anywhere (D-07).

## Next Phase Readiness

- Phase 3 now has all five plans; the phase can go to verification.
- Needs a visual check on a device: the 200 ms slide, the scrim at 70%, a 2-line entry at Larger Text, and the system back gesture on native (Escape covers web).
- Phase 6 must decide whether the change history syncs; this plan assumes it does not.

## Self-Check: PASSED

- Created files exist: `history.ts`, `RecentChangesSheet.tsx`, `focusNode.ts`, `history.test.ts`, `recentChanges.test.tsx`, `history.spec.ts` (found on disk).
- Commits 40e58ee, d641d3b and 834a8b5 are on HEAD (`git rev-list --count` from the base is 3).
- Plan verification: `npm run lint`, `npm run typecheck`, `npm test` (409 tests) and `prettier --check` pass; `export:test` plus the full Playwright suite (46 tests) pass.
- Acceptance greps: `listChanges` 1, `secondary` 6, footnote 1, "No changes yet." 1, `en-GB` 1.

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*
