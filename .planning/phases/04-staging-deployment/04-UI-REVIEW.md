# Phase 04 — UI Review

**Audited:** 2026-11-30
**Baseline:** Abstract 6-pillar standards plus the project constraints in `.claude/CLAUDE.md`. No UI-SPEC exists for this phase (infrastructure phase, planned with `--skip-ui`). Phase 3 UI-SPEC is used only as the contract for `PartImage`.
**Screenshots:** not captured (no dev server on localhost:3000, 5173 or 8080). Code-only audit. Device observations come from the 04-05 SUMMARY user report (iPhone 14 and iPad, installed from the Home Screen, build `cb8dc7d`).
**Interaction captures:** off (`workflow.ui_interaction_capture` is false)

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Error, empty and retry copy is specific and actionable; the 40-character raw build sha is shown with no label or truncation. |
| 2. Visuals | 3/4 | Placeholder and image hierarchy is sound; the add-set field sits in the iOS status-bar blur band on device (open defect). |
| 3. Color | 3/4 | No hardcoded hex in audited files; "Added" and error states pair colour with text and an icon. 60/30/10 cannot be verified without screenshots. |
| 4. Typography | 3/4 | Text goes through `AppText` variants; lineHeight values are literals (18, 20, 21) that bypass the tokens. |
| 5. Spacing | 2/4 | The add screen uses a 54 pt top inset while the other top-level screens use 60 pt, and the on-device overlap shows the inset is wrong on the device; literal spacing values appear (minHeight 56, paddingBottom 24). |
| 6. Experience Design | 3/4 | Loading, error, retry, empty, no-match, placeholder and failed-image states all exist; SORT-09 passed on device. The add-set overlap and the unbounded build string are the gaps. |

**Overall: 17/24**

No pillar scored 1, so no finding is a BLOCKER under the pillar rule. The add-set overlap does not stop a task (the field is usable and does not overlap the clock), so it is a WARNING.

---

## Top 3 Priority Fixes

1. **Add-set field sits in the iOS status-bar blur band** — the search field and its label are blurred on the iPhone 14 Home Screen install, which looks broken on the screen a user opens to add a set — Measure first, then fix. Add a temporary on-device readout of `insets.top`, `window.innerHeight` and `env(safe-area-inset-top)` on the add screen. The code arithmetic does not explain the overlap by itself (see the add-screen analysis below), so do not patch the number blindly.
2. **Inconsistent top inset across screens** — add uses `HEADER_TOP` (54), the Sets, Settings and Shopping tabs use `space.screenTop` (60), and the sorting header uses `HEADER_TOP` (54) — a 6 pt rhythm break that makes the add screen the most exposed top edge — Pick one top-inset source for every full-screen view (`Math.max(HEADER_TOP, insets.top + space.l)` everywhere a Back or Cancel sits) and move the literal values into `tokens.ts`.
3. **Raw 40-character build sha in Settings** — the Build row shows the full commit sha at body size with no truncation or wrap rule, so on a narrow iPhone it may wrap awkwardly or push the row — Show the 7-character short sha in the row (`BUILD_ID.slice(0, 7)`) and keep the full sha in a long-press or accessible label, or set `numberOfLines={1}` with `ellipsizeMode="middle"`.

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)

Strengths, verified in code:
- `add.tsx` line 115-117: "Couldn't download {name}. Check your connection and try again." and "Couldn't save {name} on this device." name the failing set and the next action.
- `add.tsx` line 29-31: index errors separate damaged data ("The set list looks damaged. Try again later.") from connection failure.
- `add.tsx` line 164: "No sets match “{query}”" echoes the query.
- `(tabs)/index.tsx` line 87: "Couldn't read your sets. Your data is not deleted. Try again." reassures before it asks for a retry.
- `settings.tsx` line 71-73: attribution "Set and part data from Rebrickable. Rummage isn't affiliated with or endorsed by any brick manufacturer." contains no LEGO trademark text, which satisfies the branding constraint.

Findings:
- `settings.tsx` line 43-46: the Build row renders `BUILD_ID` (the full sha) with no label beyond "Build". Users cannot read it as a version and it is not a useful string in this form. (WARNING)
- `add.tsx` line 177: "Showing the first 50 of {total} matches" hard-codes "50" in the string and separately in `RESULT_LIMIT` (line 26). The comment notes they must stay equal; a future change to one value silently breaks the copy. (Minor)

### Pillar 2: Visuals (3/4)

Strengths:
- `PartImage.tsx` (line 43-47): the part number is the placeholder and is replaced by the image on load, with no layout change, so the tile does not jump.
- `add.tsx` line 91-102 and 152-156: Back and Cancel controls have labels, and the Retry button uses a visible border and a 44 pt minimum target.
- `SortingHeader.tsx` line 96-97 and `BackButton.tsx` line 32: icon-only buttons carry `accessibilityLabel` ("Recent changes", "Back to sets").

Findings:
- **Device defect (open, from 04-05 SUMMARY):** on the installed iPhone 14 app (status bar `black-translucent`, `viewport-fit=cover` in `app/public/index.html` line 5 and 7), the add-set search field and its label sit inside the iOS status-bar blur band. Not overlapping the clock, but blurred. (WARNING)
- Analysis of the suspected cause:
  - If `insets.top` reads 0 on web, `add.tsx` line 243 gives `paddingTop = max(54, 0 + 16) = 54`. On iPhone 14 the status-bar inset is about 47 pt, so 54 pt should clear the band. A zero inset alone therefore does not explain the overlap.
  - If `insets.top` reads 47, the result is `max(54, 63) = 63`, which clears the band by a wide margin.
  - Conclusion: the arithmetic in the current code should place the field below the band in both cases. The overlap points to one of three things, none confirmed: the screen's layout origin is not the viewport top (for example a modal or sheet presentation offset), the standalone chrome is taller than 47 pt, or the device was on an older build. The 04-05 SUMMARY does not state which build was on the device for this observation (it names `cb8dc7d` for images and `fb7608e` for the first stamp).
  - Recommended check: confirm which build the observation was on, then add a temporary readout (see Priority Fix 1) before changing numbers.
- `(tabs)/index.tsx` line 63 and the Settings and Shopping screens use `space.screenTop` (60) while `add.tsx` uses 54. The two values are both valid under DESIGN.md "Layout rules", but the add screen has the smallest top margin in the app, so any band overlap shows first there.

### Pillar 3: Color (3/4)

Strengths:
- No hardcoded hex colours in audited `src` files outside `theme/`, `spike` and tests. Colours come from `useTheme()` tokens (`color.surfaceRaised`, `color.textSoft`, `color.borderStrong`, `color.danger`, `color.accent`).
- `PartImage.tsx` placeholder: part number in text on `surfaceRaised`, no colour-only status.
- `add.tsx` line 211-224: the "Added" state uses a check icon plus the text "Added", and "Adding…" is text. Status is not conveyed by colour alone (CLAUDE.md accessibility rule).
- `add.tsx` line 189: `accessibilityState={{ disabled }}` exposes the disabled state to assistive tech.
- The focus indicator on the search field (`add.tsx` line 14) uses `color.accent` as a border, which is paired with the text cursor and placeholder.

Findings:
- The 60/30/10 split cannot be verified without screenshots. Accent usage is limited to the tab bar active tint (`(tabs)/_layout.tsx` line 24) and the search focus border in the audited files, which looks restrained, but this is not evidence of the full distribution. Score held at 3 until a screenshot pass is possible.

### Pillar 4: Typography (3/4)

Strengths:
- Text uses `AppText` variants (`screenTitle`, `section`, `title`, `body`, `meta`, `caption`, `cardTitle`, `number`), so sizes come from the type scale.
- `add.tsx` line 153 uses `fontFamily('body', 600)` for the Retry label, consistent with `BackButton.tsx` line 62.

Findings:
- `add.tsx` line 127, 136, 176, and `(tabs)/settings.tsx` line 71 use literal `lineHeight` values (18, 20, 21). They are not tokens, so line-height rhythm can drift from the type scale. (Minor)
- The Settings Build value (40-character sha) is set at body size. This increases the visual weight of a debug string next to the "Build" label. (See Priority Fix 3.)
- No `fontSize` literals were found in `src/components` or `src/app`, which is good.

### Pillar 5: Spacing (2/4)

Strengths:
- The shared top-inset expression `Math.max(HEADER_TOP, insets.top + space.l)` is used consistently across add, SortingHeader, set screen and spike.
- `PartImage` uses `space.tight` for inset and `radius.small` for the surface, both tokens.

Findings:
- **Inconsistent top inset:** `add.tsx` and `set/[setNum].tsx` and `SortingHeader.tsx` use `HEADER_TOP` (54). `(tabs)/index.tsx`, `(tabs)/settings.tsx`, `(tabs)/shopping.tsx` use `space.screenTop` (60). Both come from `tokens.ts` (`screenTop: 60`), while `HEADER_TOP` is a separate constant in `BackButton.tsx` line 11. Two sources for one rule is how the 6 pt drift arose. (WARNING)
- Literal spacing values bypass tokens: `add.tsx` line 193 `minHeight: 56`, line 177 `marginTop: space.xxl` is fine but line 245 `paddingBottom: insets.bottom` is correct, `(tabs)/index.tsx` line 64 `paddingBottom: 24`. Only the 24 pt value is a bare literal. (Minor)
- The on-device status-bar overlap on the add screen is the user-visible symptom of this spacing drift (see Pillar 2 analysis).

### Pillar 6: Experience Design (3/4)

State coverage, verified in code:
- Loading: `add.tsx` line 160 "Loading sets…"; Sets tab renders nothing until the first load so the empty state never flashes (`(tabs)/index.tsx` line 83).
- Error with recovery: `add.tsx` line 133-158 (index error, Retry button); `(tabs)/index.tsx` line 84-90 (load failure, "Try again").
- Empty and no-match: `add.tsx` line 161-164.
- Stored-set handling: "Added" state and disabled row, `add.tsx` line 183-189.
- Concurrent-add guard: `add.tsx` line 101 `if (adding) return;`, and rows are disabled while an add is in flight (line 184).
- Image load: `PartImage.tsx` line 22-26 covers loading placeholder, load error fallback (D-18) and no retry loop. The `state` is keyed per tile by `PartTile key={partKey}` (`SortingGrid.tsx` line 72), so recycled rows do not reuse another part's load state.
- Deep link: the 04-05 device check confirmed `/set/75419-1` opened in Safari shows the "this set isn't on this device" screen rather than an error page.
- Sorting: SORT-09 fling-scroll of the 285-row light-grays pile passed on iPhone 14, with no blank rows, and counts survived an app swipe-away (04-05 SUMMARY, user report).
- Back navigation: `BackButton.tsx` line 26 falls back to the Sets tab when there is no history, so a deep link never traps the user.

Findings:
- Failed part images never retry (`PartImage.tsx` line 54). This is the intended D-18 design and not a defect, but with no timeout the placeholder can stay on screen indefinitely on a slow cellular link. (Minor, noted for Phase 5.)
- The Settings Build row shows the raw sha with no fallback label when `EXPO_PUBLIC_BUILD_ID` is unset ("dev"). This is acceptable for a debug row. (Minor)
- The add-set status-bar overlap is an experience issue as well as a visual one: the search field is the first control a user touches on this screen. (WARNING, see Pillar 2)

---

## Registry Safety

Not applicable. `components.json` is not present (no shadcn), so the registry audit was skipped.

---

## Constraint Check (from .claude/CLAUDE.md)

| Constraint | Status |
|------------|--------|
| Never show status by colour alone | Pass for audited files ("Added" is icon plus text; placeholder is text) |
| Colour names always in text | Not verified in the audited files (PartTile colour name not in scope here) |
| Accessible labels on steppers and progress rings | Pass for audited controls (Back, Cancel, Recent changes, rows); the ring and stepper were out of scope |
| Dark mode first | Not verified without screenshots |
| No "LEGO" in app name, icon, manifest or branding | Pass for audited text (attribution names Rebrickable only) |
| Rebrickable attribution in About/Settings | Pass (device check: attribution present, 04-05 SUMMARY) |

---

## Files Audited

- `app/src/components/PartImage.tsx`
- `app/src/components/PartTile.tsx` (consumer)
- `app/src/components/SortingGrid.tsx` (key usage)
- `app/src/components/SortingHeader.tsx`
- `app/src/components/BackButton.tsx`
- `app/src/app/add.tsx`
- `app/src/app/(tabs)/index.tsx`
- `app/src/app/(tabs)/settings.tsx`
- `app/src/app/(tabs)/_layout.tsx`
- `app/src/app/_layout.tsx`
- `app/src/theme/tokens.ts`
- `app/src/sorting/devImages.ts`
- `app/public/index.html` (viewport and status-bar meta)
- `.planning/phases/04-staging-deployment/04-05-SUMMARY.md`, `04-06-SUMMARY.md`, `04-CONTEXT.md`
- `.planning/phases/04-staging-deployment/04-05-PLAN.md`

Not audited: the spike screens, `set/[setNum].tsx` beyond its header call, the Shopping tab body, and the Phase 3 UI-SPEC contract for `PartImage` (`03-UI-SPEC.md` exists; only the `PartImage` section was in scope and was not re-read in full).
