# Phase 03 — UI Review

**Audited:** 2026-11-29
**Baseline:** `03-UI-SPEC.md` (approved 2026-11-29, with user-approved exceptions for the type scale and the non-multiple-of-4 spacing values) and `03-CONTEXT.md` D-01..D-19
**Screenshots:** not captured (no dev server on ports 3000, 5173 or 8080; a build and serve was not run). All visual pillars are scored from source. Rendered glyph widths, wrapping and clipping are unverified.
**Interaction captures:** off (`workflow.ui_interaction_capture` is false). Interaction findings are code-derived.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Every checked string matches the UI-SPEC copy table; "Back" fallback label diverges on loading and error states |
| 2. Visuals | 2/4 | The stepper count column is about 51 pt at 390 px and 16 pt at 320 px, so "found / required" truncates; the focal point the contract describes does not exist |
| 3. Color | 3/4 | Accent and success use follow the contract's explicit list; hex literals stay in the theme except a dev-only SVG; accent sits on every open tile, which dilutes the focal point |
| 4. Typography | 3/4 | Only the approved 9 sizes and 4 weights are used, each as a `type` token; no stray sizes found |
| 5. Spacing | 2/4 | Literal numbers (10, 8, 12, 11) in `PileChip`, `SetCard` and `PileRail`; the pile-view divider and its margin deviate from the spec; the stepper row cannot fit at 390 px and below |
| 6. Experience Design | 3/4 | Loading, missing, failed, empty, save-failure retry, pile-done, reduced motion, focus outline and live regions are all present; the 1,000 ms move, scroll smoothness and tap latency need the device check |

**Overall: 16/24**

---

## Top 3 Priority Fixes

1. **Stepper count is truncated on phones (BLOCKER)** — at 390 px the count column is about 51 pt (`tile 174 - padding 20 - border 3 - two 44 pt buttons - two 6 pt gaps`). At 375 px it is about 44 pt and at 320 px about 16 pt. `numberOfLines={1}` then ellipsises counts such as "120 / 350", and the "N to find" line too. The contract's claim that "up to 3 digits per side stay on one line" does not hold at these widths. **Fix:** when the tile's inner width minus the two 44 pt buttons is below about 96 pt, stack the count button full-width on its own row above the ± row (keep the 44 pt height and the same labels), or raise the 2-column threshold so phone widths get a wider tile. Verify on a 390 px and a 320 px screenshot.

2. **The focal point described in the contract is not built (WARNING, Visuals and Color)** — the contract says the eye goes first to the first unfinished tile. In the code every open tile carries the same accent "N to find" text and the same accent filled + button (`Stepper.tsx`, `PartTile.tsx`), so no tile stands out and the screen has several equal accent fills. **Fix:** either change the contract to accept uniform tiles, or make the first unfinished tile of the pile visibly different (for example a heavier border or its heading label) without adding accent to other elements. Ask the user which before changing it.

3. **Raw literals break the token rule and the spacing scale (WARNING, Spacing)** — `PileChip.tsx:66-67` uses `paddingTop: 10` and `paddingBottom: 8` (should be `space.m` and `space.s`); `SetCard.tsx` swatches use literal `width: 12`, `height: 12`, `borderWidth: 1`; `PileRail.tsx` uses `paddingRight: space.l - 1` (11, not a token). **Fix:** add the swatch size to `sorting` in `tokens.ts` (12 px) and use tokens for the padding; keep only the contract's 1.5 px border literal. This is a small change, but the contract says "never a raw number".

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)

Verified against the UI-SPEC copy table:
- Header sub line: `1403-1 · N parts still to find`, `1 part still to find`, `All parts found` (`SortingHeader.tsx` `subLineText`).
- Pile summary: `N to find · M found`, `All M parts found` (`PileHeader.tsx`).
- Footer: `N left in <pile>`, `Nothing left in <pile>`, hint `Missing parts go to your shopping list as you go` (`FooterBar.tsx`).
- Next states: `Next: <Pile>`, `Last pile`, `All piles done` (`FooterBar.tsx` `NextButton`).
- Stepper labels: `One fewer …`, `Found one more …`, `Mark all N … found`, `… all N found`, `N to find` / `All found` (`Stepper.tsx`).
- Chip: `<Name>, N left` / `<Name>, done`, `N left` / `Done` (`PileChip.tsx`).
- Pile-done banner: title `<Pile> done`, body `Everything in this pile is found. Tap Next for the next pile.` (`PileHeader.tsx` `PileDoneBanner`).
- Save failure: `Couldn't save. Tap to retry.` (`[setNum].tsx` `SaveFailureBanner`).
- Sets card: `Not started`, `Sorting <pile> · N left`, `Ready to build` (`SetCard.tsx`).
- Recent changes: `Recent changes`, `Close recent changes`, `Undo` with label `Undo: <text>`, `No changes yet.`, `Showing the last 10 changes for this set.` (`RecentChangesSheet.tsx`).

Findings:
- **WARNING:** The non-ready states in `app/set/[setNum].tsx` (loading, missing, failed, empty) render the default text `Back`, but the contract's Back control on this screen is the compact icon labelled `Back to sets`. A screen reader hears a different label between load and ready.
- **Accepted (not a finding):** Visible `Undo` is a bare verb, accepted in the contract with the accessible label `Undo: <entry text>`.
- No "LEGO" in `app/src`. No emoji or exclamation marks in UI strings.

### Pillar 2: Visuals (2/4)

- **BLOCKER (stepper count truncation):** Computed from the code, not rendered. In `PartTile` the tile is `width = (contentWidth - gap*(cols-1))/cols`, with `padding: space.m` (10) and `borderWidth: 1.5`. `Stepper` puts two 44 pt buttons and two `space.xs` (6) gaps either side of a `flex: 1` count button.

  | Window width | Columns | Tile width | Count column |
  |---|---|---|---|
  | 320 | 2 | 139 | about 16 pt |
  | 375 | 2 | 166.5 | about 43.5 pt |
  | 390 | 2 | 174 | about 51 pt |
  | 430 | 2 | 194 | about 71 pt |
  | 820 | 4 | 189.5 | about 66.5 pt |

  The count text is `AppText variant="number" numberOfLines={1}`, so "120 / 350" (about 70 pt at 17/700) is ellipsised at 390 px. The count is the number the whole screen exists to show, so this is a blocker. The width arithmetic is unverified until a screenshot exists.

- **WARNING (no focal point):** The contract asks for a focal order (pile heading, then the first unfinished tile, then Next). The code gives every open tile an identical accent "N to find" and accent + button, so the first tile is not special. See fix 2.

- **WARNING (failure banner placement):** The contract places the failure banner "in the layout flow between pile view and footer". `SaveFailureBanner` is rendered inside the pile-view container, below the `SortingGrid`. It does not cover a tile, but it sits in the scroll container's parent, not between the pile view and footer.

- **Checked, passes:** Chip ring 44 with the swatch in the centre; 64 ring at 100% shows a success check with the `100 percent found` label (`ProgressRing.tsx`); the header ring is 48; the switch is 44 × 26 with a 20 knob (`SwitchRow.tsx`); icons are 16 to 22 pt inside 44 pt targets.

### Pillar 3: Color (3/4)

- Hex literals exist only in `app/src/theme/`. The one exception is `app/src/sorting/devImages.ts:32`, an `rgba(0,0,0,0.35)` stroke inside the dev-only sample SVG. It is folded out of the normal export, per the 03-02 summary, so it does not reach production.
- Accent use matches the contract's list: + fill, "Next" fill, ring fill while incomplete, "N to find", selected chip border, switch on, focus outline.
- Success use matches the list: complete ring and check, "All found", `successBorder` on complete tiles, "Done", the pile-done banner, "Ready to build".
- Status is never colour alone: "All found", "Done", "N to find", the disabled + and `aria-pressed` all carry the state in text.
- **WARNING (accent density):** With two or more columns on a phone, each visible open tile contributes two accent items (the + fill and the "N to find" text). The contract allows it, but that is about 4 to 6 accent-filled elements on one screen before the Next button, which weakens the "one filled action" rule. See fix 2.
- **Checked, passes:** Dark theme only, through `useTheme()`. No gradients or shadows found. Complete tiles keep full opacity.

### Pillar 4: Typography (3/4)

- Each `AppText` variant maps to a `type` token in `app/src/theme/tokens.ts`. The sizes used are 22, 20, 17, 16, 15, 14, 13, 12 and 11; the weights are 400, 500, 600 and 700. That is the user-approved DESIGN.md scale from the contract, not the checker's 4-size rule.
- `lineHeight` is present in every token and applied by `AppText`.
- Numbers that change use `fontVariant: ['tabular-nums']` (stepper status, ring percentage).
- **WARNING (on-screen sizing):** The `number` token (17/700) for the count is the widest text in the tile. Its truncation is the blocker above. No font-size or weight is out of contract.
- The `variant="screenTitle"` uses (3 occurrences) are outside this phase's screens and were not audited.

### Pillar 5: Spacing (2/4)

- **BLOCKER (stepper row):** See Pillar 2. The spacing contract (two 44 pt buttons, 6 pt gaps, 10 pt tile padding) cannot leave a usable count column on a 390 px phone and it overflows below 375 px.
- **WARNING (literal numbers):**
  - `components/PileChip.tsx:66` `paddingTop: 10` and `:67` `paddingBottom: 8`. Both values exist as `space.m` and `space.s`.
  - `components/SetCard.tsx` swatch `width: 12`, `height: 12`, `borderWidth: 1`. The contract's 12 px swatch belongs in `sorting` as a named constant.
  - `components/PileRail.tsx` `paddingRight: space.l - 1` (11 pt, derived from the 1 px border). Acceptable as derived, but name it.
  - `components/PartTile.tsx` `borderWidth: 1.5`. Allowed by the contract.
- **WARNING (divider and margins):** The contract says the pile view has a 1 px `border` top line and `space.m` top margin. `app/src/app/set/[setNum].tsx` draws the divider with `marginTop: space.l` above a pile view that adds `marginTop: space.m` again, so the divider and the grid are about 10 pt further apart than specified.
- **Checked, passes:** Screen side padding is `space.xxl` in the pile view and `space.screenX` in the header and rail. Tile gaps are `space.m` both ways. Column formula matches the contract's expected values (320 → 2, 390 → 2, 430 → 2, 744 → 4, 820 → 4, 834 → 5, 1024 with side rail → 5, 1180 → 6, 1366 → 6) per `flatten.ts`; those numbers are covered by unit tests in `flatten.test.ts`.

### Pillar 6: Experience Design (3/4)

Present and reviewed in code:
- **Loading:** only Back and the background show until the set resolves (`SetScreen`). No spinner.
- **Missing, failed, empty set:** each has its contract message and Back.
- **Save failure:** the count reverts to the stored value, a tappable danger banner offers a retry, and the banner is an assertive live region (`Banner.tsx`, `writeQueue.ts`).
- **Pile done:** the screen stays on the pile, shows the banner and widens the Next button. No automatic jump (D-15).
- **Next end states:** `Last pile` and `All piles done` are disabled with clear text.
- **Reduced motion:** the fade, the switch slide and the sheet slide are skipped; the 1,000 ms pause is kept.
- **Focus:** a global `:focus-visible` outline from the theme (`WebGlobalStyles.web.tsx`); focus moves to the sheet title and returns to the history button.
- **Stored pile:** the rail order is frozen on entry and on selection.

Findings:
- **WARNING:** The history button in `SortingHeader.tsx` has no web `touchAction`/`userSelect` style, unlike the stepper and switch. The contract's "touch-action: manipulation on every stepper control" is met; this button is not a stepper, so the impact is low.
- **WARNING (device checks outstanding):** The contract's backstop rows need a device or a screenshot: the S2 chip names at Larger Text, the S3 tile at 320 px, the S7 banner at 320 px, the S9 header at large text, the S1 scroll smoothness and tap latency on a mid-range iPhone, and the sheet slide and back gesture. None of these can be asserted here.
- **Checked, passes:** every pressable in the sorting screen is 44 pt or larger (`Stepper`, `PileChip`, `SwitchRow`, the history button, Close, Undo, banner). Error copy comes from the contract. Retry is one tap.

---

## Registry Safety

Registry audit skipped: `components.json` is absent, so shadcn is not initialised, and the UI-SPEC lists no third-party registries.

---

## Files Audited

- `.planning/phases/03-sorting-screen/03-UI-SPEC.md`, `03-CONTEXT.md`, `03-01-SUMMARY.md` to `03-06-SUMMARY.md`, `.claude/CLAUDE.md`
- `app/src/app/set/[setNum].tsx`
- `app/src/components/Stepper.tsx`, `PartTile.tsx`, `PartImage.tsx`, `FooterBar.tsx`, `PileChip.tsx`, `PileRail.tsx`, `PileHeader.tsx`, `SwitchRow.tsx`, `SortingHeader.tsx`, `SortingGrid.tsx`, `Banner.tsx`, `RecentChangesSheet.tsx`, `ProgressRing.tsx`, `SetCard.tsx`, `BackButton.tsx`, `AppText.tsx`
- `app/src/sorting/flatten.ts`, `piles.ts`, `writeQueue.ts`, `devImages.ts`
- `app/src/theme/tokens.ts`
- Grep passes: hex and `rgba` outside `theme/`, `LEGO`, exclamation marks in UI strings, raw spacing and font literals, `variant=` usage, copy strings

Screenshots: `/home/reset/Coding/rummage/.planning/ui-reviews/` holds only the `.gitignore` written by the gate. No captures were taken.
