---
phase: 03-sorting-screen
plan: 06
subsystem: ui
tags: [react-native-web, flatlist, virtualisation, accessibility, playwright, focus-visible]

requires:
  - phase: 03-sorting-screen
    provides: SortingGrid over FlatList, PartTile, PileRail, Stepper, SwitchRow, header ring (plans 03-02 to 03-05)
provides:
  - first-visible-row anchor in SortingGrid across column-count changes
  - WebGlobalStyles (one injected :focus-visible outline and touch-callout rule from the theme; native twin renders null)
  - routeSyntheticIndex e2e helper
  - layout, big-pile and a11y Playwright specs
affects: [03-verification, 04-sync, device-check]

actuals:
  tokens: 14000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Freeze the first visible row in a layout effect keyed on columns, restore it with scrollToIndex in a passive effect"
    - "Platform split .d.ts / .web.tsx / .native.tsx for web-only global CSS"

key-files:
  created:
    - app/src/components/WebGlobalStyles.d.ts
    - app/src/components/WebGlobalStyles.web.tsx
    - app/src/components/WebGlobalStyles.native.tsx
    - app/e2e/layout.spec.ts
    - app/e2e/big-pile.spec.ts
    - app/e2e/a11y.spec.ts
  modified:
    - app/src/components/SortingGrid.tsx
    - app/src/app/_layout.tsx
    - app/e2e/synthetic.ts

key-decisions:
  - "Anchor on the first visible ROW, not only a tile: a tile row is remembered by its first part key (survives re-cutting into rows), a heading or spacer by its own row key; no anchoring at scroll offset 0 so the pile header stays in view"
  - "The anchor is frozen in useLayoutEffect on [columns], not during render: the project's react-hooks/refs lint rule forbids reading or writing refs in render, and a layout effect still runs before viewability reports the new layout"
  - "The focus rule is limited to role button/switch/tab/link, a and button, so the search field keeps its own accent-border focus indicator and the scroll container gets no ring"
  - "No list dependency added: FlatList kept, FlashList remains the documented fallback pending the device check"

patterns-established:
  - "Resize tests re-read the first visible tile before each resize and assert that same tile after it (the anchor is the first part of the first visible row, so it drifts by design across successive resizes)"
  - "Virtualisation guard: scroll in fixed steps until the bottom is in view AND the content height has stopped growing (FlatList content height is measured as rows render)"

requirements-completed: [SORT-08, SORT-09, SORT-10]

coverage:
  - id: D1
    description: "Column count (2 / 4 / 6) and the rail (horizontal below 1000 px, side column from it) follow the window width live"
    requirement: SORT-08
    verification:
      - kind: e2e
        ref: "app/e2e/layout.spec.ts#column count and rail follow the window width, and a resize keeps the part at the top"
        status: pass
    human_judgment: false
  - id: D2
    description: "A column-count change keeps the first visible part in the first visible row (scrollToIndex with onScrollToIndexFailed fallback)"
    requirement: SORT-08
    verification:
      - kind: e2e
        ref: "app/e2e/layout.spec.ts#column count and rail follow the window width, and a resize keeps the part at the top"
        status: pass
    human_judgment: false
  - id: D3
    description: "The largest pile of the 1,500-row synthetic set stays virtualised: at most 120 tiles mounted, a tile always in view, every part reached"
    requirement: SORT-09
    verification:
      - kind: e2e
        ref: "app/e2e/big-pile.spec.ts#the largest pile of 1,500 parts mounts a bounded window of tiles from top to bottom"
        status: pass
    human_judgment: false
  - id: D4
    description: "Smooth fling-scrolling of the largest pile in Safari on a mid-range iPhone, and rotation / split view on the installed iPad"
    requirement: SORT-09
    verification: []
    human_judgment: true
    rationale: "Scroll smoothness, zoom behaviour, VoiceOver output, Larger Text layout and rotation on iOS Safari cannot be measured in desktop Chromium; the end-of-phase device checklist in 03-06-PLAN.md Task 3 covers it"
  - id: D5
    description: "Keyboard focus shows a 2 px solid accent outline with a 2 px offset; the stepper has touch-action manipulation"
    requirement: SORT-10
    verification:
      - kind: e2e
        ref: "app/e2e/a11y.spec.ts#keyboard focus on a stepper control shows a 2 px accent outline"
        status: pass
      - kind: e2e
        ref: "app/e2e/a11y.spec.ts#roles, states, headings and text labels in the DOM"
        status: pass
    human_judgment: false
  - id: D6
    description: "DOM semantics: Hide found is a switch with aria-checked, rings are progressbars with a percent label and value, chips have aria-pressed, h2 pile heading and h3 category headings, colour named in text, Done and All found in text"
    requirement: SORT-10
    verification:
      - kind: e2e
        ref: "app/e2e/a11y.spec.ts#roles, states, headings and text labels in the DOM"
        status: pass
      - kind: e2e
        ref: "app/e2e/a11y.spec.ts#a pile of 4535-1 groups its parts under level 3 category headings"
        status: pass
    human_judgment: false
  - id: D7
    description: "With prefers-reduced-motion a completed part still waits about 1,000 ms and then moves into Found (1), without the fade"
    requirement: SORT-10
    verification:
      - kind: e2e
        ref: "app/e2e/a11y.spec.ts#under reduced motion a completed part still waits, then moves without the fade"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-11-29
status: complete
plan_head_before: da7612ee45c5cbffc8846871f15d04945074acf5
plan_head_after: 01d941049fcdd2b4159b8cce999d09c528e06876
commits: 3
---

# Phase 3 Plan 06: Responsive anchor, virtualisation guard and accessibility Summary

**SortingGrid keeps the first visible row in place when the column count changes (layout-effect freeze plus scrollToIndex with an onScrollToIndexFailed fallback), a one-element global `:focus-visible` outline from the theme, and three Playwright specs that prove the column counts, the 120-tile virtualisation bound over a 1,500-part pile and the DOM accessibility semantics.**

## Performance

- **Duration:** about 45 min
- **Tasks:** 3 (1 tracer, 2 auto)
- **Files modified:** 9 (6 created, 3 modified)

## Accomplishments

- Column count and the rail follow the window live (2 columns at 390 px, 4 at 820 px, 6 at 1180 px with the side rail); the part at the top stays at the top across 390 to 820 to 1180 to 390 resizes. A mutation check (anchor effect disabled) makes the spec fail, so the guard is real.
- The largest pile of SYNTH1500-1 (Transparent, 351 distinct parts) scrolls top to bottom with at most 120 tiles mounted and every part mounted at some point; a mutation check (`windowSize={101}`) fails the spec at 129 tiles. No dependency was added (`flash-list` count in package.json is 0).
- One global style element gives every control a 2 px accent outline with a 2 px offset on keyboard focus; the colour comes from `useTheme()`. With the component removed the focus spec fails (1 px dark outline), so it is a real guard.
- The accessibility semantics are asserted in the DOM (switch, progressbar, aria-pressed chips, h2/h3 headings, colour in text, Done / All found as text, stepper touch-action).

## Task Commits

1. **Task 1 (tracer): rotating from phone to iPad widths keeps the same part at the top** - `ca4819b` (feat)
2. **Task 2: the biggest pile stays virtualised while scrolling top to bottom** - `c9aac53` (test)
3. **Task 3: keyboard focus outline and DOM accessibility checks** - `01d9410` (feat)

**Plan metadata:** committed with this SUMMARY (docs).

## Files Created/Modified

- `app/src/components/SortingGrid.tsx` - first-visible-row anchor: stable `onViewableItemsChanged`, scroll-offset tracking, layout-effect freeze, `scrollToIndex`, `onScrollToIndexFailed`
- `app/src/components/WebGlobalStyles.{d.ts,web.tsx,native.tsx}` - injected `:focus-visible` rule and touch-callout rule (web), null (native)
- `app/src/app/_layout.tsx` - renders `<WebGlobalStyles />` inside `ThemeProvider`
- `app/e2e/synthetic.ts` - `routeSyntheticIndex(page, file)`
- `app/e2e/layout.spec.ts`, `app/e2e/big-pile.spec.ts`, `app/e2e/a11y.spec.ts` - the three new specs

## Decisions Made

See `key-decisions` above. In short: anchor by row (part key for tile rows, row key otherwise, none at offset 0), freeze in a layout effect because the lint rule forbids ref access during render, scope the focus rule to controls so the search field keeps its own indicator, FlatList kept.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Anchor frozen in a layout effect instead of during render**
- **Found during:** Task 1
- **Issue:** The plan says to freeze the first visible key "during render". The project's ESLint config (react-hooks/refs) rejects reading and writing refs during render, so the lint step of the CI order would fail.
- **Fix:** Freeze in `useLayoutEffect` keyed on `columns`. It runs in the commit that brings the new count, before viewability can report the new layout, which is the property RESEARCH Pitfall 3 needs. The restore stays in a passive effect.
- **Files modified:** app/src/components/SortingGrid.tsx
- **Verification:** layout.spec.ts passes; with the restore disabled it fails (mutation check); lint and typecheck clean.
- **Committed in:** ca4819b

**2. [Rule 1 - Bug] Anchor generalised from "first visible tile" to "first visible row"**
- **Found during:** Task 1
- **Issue:** Anchoring only on a tile key would scroll past a category heading that is the first visible row, and anchoring at scroll offset 0 would hide the pile header.
- **Fix:** Tile rows are remembered by their first part key (stable across re-cutting), headings and spacers by their own row key, and nothing is frozen at offset 0.
- **Files modified:** app/src/components/SortingGrid.tsx
- **Committed in:** ca4819b

**3. [Rule 1 - Test design] layout.spec.ts re-reads the anchor tile before each resize**
- **Found during:** Task 1
- **Issue:** The anchor is the first part of the first visible row, so an arbitrary tile of that row can end up several rows below after widening and narrowing (observed 600 px). The plan's wording ("that tile is still in the first visible row") holds for the anchored tile, not for every tile of the row.
- **Fix:** The spec picks the first visible tile before each resize and checks that tile afterwards.
- **Committed in:** ca4819b

**4. [Rule 1 - Test design] big-pile.spec.ts waits for the content height to settle at the bottom**
- **Found during:** Task 2
- **Issue:** FlatList's scroll height is measured as rows render (2,050 px initially, growing while scrolling), so the first "bottom" is not the end of the 351-part pile and a naive loop stopped after 20 tiles.
- **Fix:** The loop ends only when the bottom is in view and the height stopped growing across a 400 ms wait.
- **Committed in:** c9aac53

**5. [Rule 2 - Scope] Focus rule limited to controls**
- **Found during:** Task 3
- **Issue:** A bare `:focus-visible { outline ... !important }` would also override the search field's deliberate `outlineStyle: none` (its accent border is its focus indicator) and ring the scroll container.
- **Fix:** Selector list `[role=button|switch|tab|link], a, button`.
- **Committed in:** 01d9410

---

**Total deviations:** 5 auto-fixed (1 blocking, 3 bug/test design, 1 scope)
**Impact on plan:** All needed for lint, correctness or a reliable test. No scope creep, no new dependency.

## Issues Encountered

- The Bash tool of this sandbox refused compound git commands and heredocs; each was split into plain commands. No effect on the result.
- The measured behaviour that FlatList's content height grows while scrolling (only rendered rows plus a short spacer count) is worth knowing for the device check: the scrollbar thumb can jump as rows are measured. It is the FlatList behaviour the plan already names as the thing to judge on the iPhone; FlashList is the documented fallback if scrolling is not smooth.

## Authentication Gates

None.

## Known Stubs

None.

## Threat Flags

None. `WebGlobalStyles` injects a fixed string whose only interpolated value is a theme colour constant; it adds no endpoint, auth path, storage or trust boundary.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The whole CI order passes locally in this worktree: `npm run lint`, `npm run typecheck`, `npm test` (17 suites, 409 tests), `RUMMAGE_DATA=fixture npm run export:test`, `npm run e2e` (52 tests).
- **Still open (human check, Task 3 `<human-check>`):** the end-of-phase device check on the iPhone 14 and iPad A16 (push main, run the "Spike deploy" workflow, then items 1 to 9 of the checklist in 03-06-PLAN.md). Items 2 and 8 decide SORT-09 and the iPad half of SORT-08. If item 2 fails, stop and ask the user before installing `@shopify/flash-list ~2.3.2` (a new dependency needs the user's yes); nothing was installed here.
- This plan did not touch STATE.md or ROADMAP.md (worktree mode: the orchestrator owns them).

---
*Phase: 03-sorting-screen*
*Completed: 2026-11-29*

## Self-Check: PASSED

- Created files exist: SortingGrid.tsx (modified), WebGlobalStyles.d.ts, WebGlobalStyles.web.tsx, WebGlobalStyles.native.tsx, layout.spec.ts, big-pile.spec.ts, a11y.spec.ts, synthetic.ts (modified), _layout.tsx (modified).
- Commits `ca4819b`, `c9aac53`, `01d9410` are on the branch.
- Acceptance greps: `scrollToIndex` 3, `onScrollToIndexFailed` 2, `routeSyntheticIndex` in synthetic.ts 1, `flash-list` in package.json 0, `focus-visible` 2, `WebGlobalStyles` in _layout.tsx 2, `LEGO` under app/src 0 files.
