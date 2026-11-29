# Phase 02 — UI Review

**Audited:** 2026-11-29
**Baseline:** 02-UI-SPEC.md (approved 2026-11-28)
**Screenshots:** captured (fixture export on :8198, 390x844: `/`, `/add`, `/settings`, `/shopping`, `/set/99999-1`, `/spike`; 1024x1366: `/add`). The images are kept in the session scratchpad, not in the repo. The populated card state was not captured because the fixture starts with no sets; card findings come from the code.
**Interaction captures:** off (workflow.ui_interaction_capture is false). All interaction findings come from reading the code.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 2/4 | The Rebrickable / non-affiliation footnote is missing from Settings, and the spike and Sets-error strings differ from the contract |
| 2. Visuals | 2/4 | The spike page has no Back control and renders every action as a primary amber button. The search icon renders very small |
| 3. Color | 2/4 | Accent appears outside its five allowed uses: "Try again", all spike buttons, and "Clear all data" in amber instead of `danger` |
| 4. Typography | 3/4 | The `type.ringValue` token was never added (literal 16 instead). The spike title uses `screenTitle` 30 instead of `title` 22, and spike buttons use `cardTitle` |
| 5. Spacing | 3/4 | Screens mostly use tokens. Settings and Shopping lack the 640 px iPad cap, the spike route uses a literal 80 top padding, and the chevron is 20 instead of 16 |
| 6. Experience Design | 2/4 | The spike page is a dead end in standalone PWA mode (no Back). No secondary button variant exists. No web keyboard-focus outline is implemented |

**Overall: 14/24**

---

## Top 3 Priority Fixes

1. **BLOCKER: the spike page has no Back control** (`src/spike/SpikeScreen.tsx`, `src/app/spike.tsx`). In the installed home-screen app there is no browser chrome and no tab bar on this stack route, so a user who taps Settings > Storage spike cannot leave without killing the app. The spike UAT runs on exactly that device. **Fix:** add the same Back pressable as `set/[setNum].tsx` (icon 20 + `Back`, 44x44, `router.canGoBack() ? back() : replace('/')`). Use the `Math.max(54, insets.top + space.l)` header padding instead of `paddingTop: 80` in `spike.tsx:15`.
2. **Accent and destructive colour misuse on the spike page and the Sets error state.** The spike `Button` (`SpikeScreen.tsx:78`) fills every action with `accent`, including `Clear all data`, which the contract requires as a secondary button with a `danger` label. `index.tsx:400` uses an amber `PrimaryButton` for "Try again", which gives the screen two amber fills. Users cannot tell the one primary action from the rest, and the destructive action looks like the main call to action. **Fix:** add `variant: 'primary' | 'secondary'` to `PrimaryButton` as the spec requires (transparent, 1 px `borderStrong`, `text` label). Use it for every spike action except `Run benchmark`, for Sets "Try again", and for add-modal "Retry" (now an inline duplicate at `add.tsx:135-152`). Give `Clear all data` the `danger` label colour.
3. **The Settings footnote is missing.** The spec requires `Set and part data from Rebrickable. Rummage isn’t affiliated with or endorsed by any brick manufacturer.` (`caption`, `textMuted`, `space.xl` below the card). It is absent from `settings.tsx`. This is a project licence and trademark constraint, not polish. **Fix:** add the AppText below the card. Also wrap the Settings column in the `layout.contentMax` centred container, and make it a ScrollView so the footnote wraps and scrolls at 320 px.

---

## Detailed Findings

### Pillar 1: Copywriting (2/4)
- WARNING (fix #3): the Settings footnote is missing entirely (`app/(tabs)/settings.tsx`). `grep affiliated src` returns nothing.
- WARNING: the Sets load error at `app/(tabs)/index.tsx:398-400` reads `Couldn't read your sets. Your data is not deleted. Try again.` with a `Try again` button. The contract (E1 error) requires the storage error `Couldn't open local storage.` plus the message. The new copy is arguably better, but it is undeclared and has no spec entry.
- WARNING: spike copy drifts from the contract.
  - `SpikeScreen.tsx:697` says `Tap again to delete all spike data`; the contract says `Tap again to clear all spike data`.
  - `:713` says `Measurement only: data on this page is not kept and never moves to the real app.`; the contract says `Measurement only. Data on this page never moves to the real app.`
  - The screenshot also shows an extra paragraph, "This page measures storage on this device…".
- Minor: `add.tsx:113` adds an undeclared `Couldn't save <name> on this device.` for non-network failures. It is reasonable, but the contract should record it.
- Minor: `set/[setNum].tsx:583` adds an undeclared read-failure line.
- Pass: the Add modal strings (placeholder, hint, loading, no-match, cap line, Added, Adding…, both index errors, download error), the empty state, the card meta and accessible labels, and the placeholder copy all match exactly (verified against the screenshots and `add.tsx`).

### Pillar 2: Visuals (2/4)
- BLOCKER (fix #1): the spike page has no Back control. The screenshot shows the title at the top with nothing to tap, and `grep -i back` in the spike files finds no control.
- WARNING: the spike page hierarchy is flat. Request persistent storage, Run benchmark and Run contract checks are all full-width amber blocks (screenshot `spike.png`), so the "one primary action" focal rule is lost.
- WARNING: the search icon in the Add field renders very small in the 390 px capture (`add.png`: about 8 px visually against the 16 px spec). Check that `Icon size={16}` reaches the lucide component on web. It may be shrunk by the flex row without `flexShrink: 0`.
- Pass: the Sets focal point is correct (amber Add set is the only accent; the empty line is muted). The placeholder Back + message layout matches the spec.

### Pillar 3: Color (2/4)
- WARNING: accent is used outside its five allowed uses.
  - `index.tsx:400`: "Try again" is a `PrimaryButton` (accent fill). This produces a second amber fill on Sets.
  - `SpikeScreen.tsx:78`: every spike button is accent (Request persistent storage, Run contract checks, Clear all data, and others). The spec allows accent only on `Run benchmark`.
- WARNING: the destructive `Clear all data` is rendered amber/`onAccent` instead of a secondary button with a `danger` label.
- Pass: no hex literals outside `src/theme/`. Ring track `border` / fill `accent` / `success` only at completion. The search focus border is `accent`. Errors in the Add modal use `danger`. Status is always text ("Not started", "Added" + check icon, "n%").

### Pillar 4: Typography (3/4)
- WARNING: `type.ringValue` was never added to `tokens.ts` (only `input` exists, `tokens.ts:47`). `ProgressRing.tsx:805` uses `variant="number"` and overrides it with a literal `fontSize: 16 / 14`. This is the token bypass the spec's executor rule forbids.
- WARNING: the spike title uses `screenTitle` (30) (`SpikeScreen.tsx:437`); the spec says `title` (22).
- WARNING: spike buttons use `cardTitle` 17/600 for labels (`:81`); the spec says `body` 600.
- Minor: multi-line text is missing a pixel `lineHeight`. This applies to the SetCard name (`SetCard.tsx:639`, 2 lines), the placeholder `title` name (`set/[setNum].tsx:590`, wraps fully) and the empty-state and error lines.
- Pass: the input is 16 px (`type.input`), so iOS does not zoom on focus. Every other role matches the table.

### Pillar 5: Spacing (3/4)
- WARNING: Settings (`settings.tsx:433`) and Shopping (`shopping.tsx:11`) have no `layout.contentMax` centred column. On the iPad the Settings card stretches full width, which contradicts the Layout section.
- WARNING: `app/spike.tsx:15` uses a literal `paddingTop: 80` and ignores the safe-area insets. The spike button padding is `space.xxl`; the spec says `space.xl`.
- Minor: the Settings chevron is 20 px (`settings.tsx:474`); the spec says 16. Settings is a plain View, not a ScrollView, so it relies on content being short.
- Pass: the Sets, Add and placeholder screens use `screenX`, `screenTop` / `Math.max(54, …)`, `section` gaps, the 48 px field, 56 px rows and 44 px touch minimums as specified.

### Pillar 6: Experience Design (2/4)
- BLOCKER: the spike page is a dead end in standalone mode (see fix #1).
- WARNING: there is no web keyboard-focus outline. The spec requires a 2 px accent outline with 2 px offset on every pressable. Nothing in `src` sets a focus style, so Pressables fall back to browser defaults (or none, depending on react-native-web).
- WARNING: the required `PrimaryButton` `variant` is missing. The secondary look is hand-rolled in `add.tsx` and absent everywhere else, which drives the colour issues above.
- WARNING: the spike page puts its "Data: Rebrickable" attribution and its measurement note at the bottom (`:710-713`), not at the top as the spec says.
- Pass:
  - The load and empty states have no flash on Sets, the placeholder and the RepositoriesProvider.
  - The index error has Retry and keeps the query.
  - The download failure banner clears on the next keystroke or tap.
  - Rows are disabled during a download, with no pressed state, and Cancel stays enabled.
  - Stored rows carry `accessibilityState.disabled` and the label ", already added".
  - The ring has role `progressbar` with a label and value.
  - Clear all data uses a two-tap disarm with a timer.
  - Deep-link close falls back to `/`.

Registry audit: skipped (no `components.json`; React Native stack).

---

## Files Audited
- app/src/app/add.tsx
- app/src/app/(tabs)/index.tsx, settings.tsx, shopping.tsx
- app/src/app/set/[setNum].tsx
- app/src/app/spike.tsx
- app/src/spike/SpikeScreen.tsx
- app/src/components/SetCard.tsx, SetsList.tsx, PrimaryButton.tsx, ProgressRing.tsx, Icon.tsx
- app/src/data/RepositoriesProvider.tsx
- app/src/theme/tokens.ts
