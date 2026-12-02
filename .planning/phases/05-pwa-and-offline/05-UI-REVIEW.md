# Phase 5 — UI Review

**Audited:** 2026-12-02
**Baseline:** `05-UI-SPEC.md` (approved 2026-11-30), with `05-CONTEXT.md` D-01 to D-15
**Screenshots:** not captured (no dev server answered on localhost:3000, 5173 or 8080). Visual pillars are scored on code evidence only.
**Interaction captures:** off (`workflow.ui_interaction_capture` is false)

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Contract strings present verbatim; the Settings "Storage spike" row is visible in the staging export build |
| 2. Visuals | 3/4 | Focal-point rules are implemented in code, but no render was checked; no loading affordance anywhere |
| 3. Color | 4/4 | Accent limited to the install share icon and the progress bar fill; danger limited to Remove set and its dialog; no hex outside `theme/` |
| 4. Typography | 3/4 | New surfaces use only the contracted roles (section, body, tileTitle, meta); the app-wide scale still has 14 variants in use, and the 640 px and 320 px checks are unverified |
| 5. Spacing | 3/4 | No raw spacing numbers in the new components; the 320 px install-banner and set-card backstops are unverified |
| 6. Experience Design | 2/4 | No route-level error boundary and no loading state on the Sets or set screens; state handling for the new flows is otherwise thorough |

**Overall: 18/24**

No pillar scores 1, so no BLOCKER is raised. Every pillar below 4 has a WARNING.

---

## Top 3 Priority Fixes

1. **No error boundary on any route** — a render exception in the sorting screen takes the whole app down, which puts the "never loses a count" core value at risk with no recovery path. Fix: export an `ErrorBoundary` from `app/src/app/_layout.tsx` (expo-router) that shows a recovery message and a "Try again" control, and keep the saved-count queue flushed before it re-renders.
2. **No loading state on the Sets tab or the set screen** — grep finds no `ActivityIndicator`, skeleton or "loading" copy in `app/src/app/(tabs)/index.tsx` or `app/src/app/set/[setNum].tsx`, so a slow read on a cold start shows a blank screen. Fix: render a short muted line (for example "Loading your sets…") while the first read is pending, and confirm on device that the first paint is never empty.
3. **Developer "Storage spike" row can ship to the staging build** — `app/src/app/(tabs)/settings.tsx:18` gates the row with `EXPO_PUBLIC_SPIKE === '1' || __DEV__`, and `app/package.json` `export:test` sets `EXPO_PUBLIC_SPIKE=1`. Testers on staging see an internal spike page in Settings, and the row is not in UI-SPEC. Fix: gate the row on `__DEV__` only, or move the spike behind a route that is not linked from Settings, before the next staging deploy.

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)

Verified present as exact strings (each found once in `app/src`, outside tests):
- Install banner: "Add Rummage to your Home Screen", the why line, the generic title and body, and the dismiss label "Dismiss install tip".
- Update banner: "Saving your counts…" and the failed-save line "Couldn't save your counts. Retry saving, then reload.", plus "Dismiss update notice".
- Set card: "Saving for offline", "Waiting to save for offline", "images not saved for offline" and "No connection. Try again when you're online.".
- Confirm dialog: title `Remove ${setNum} ${name}?`, the found > 0 and found = 0 bodies ("This can't be undone."), "Removing…" and the failure line.
- Settings Storage row: "Checking whether your data is protected.", "Kept by the browser", "Installing to the Home Screen helps.", "hasn't granted protected storage", "can't say whether your data is protected" and "Unknown".
- Sets empty state: "No sets yet. Add one to start sorting." is still present.

Findings:
- `app/src/app/(tabs)/settings.tsx:116-120`: a "Storage spike" row with an `accessibilityLabel` of "Storage spike" is a developer-facing label that the contract does not declare. It reaches users in any build with `EXPO_PUBLIC_SPIKE=1` (see Top Fix 3).
- Typographic apostrophes are not used in app strings, which matches the contract's straight-apostrophe rule.
- No emoji, no exclamation marks in the phase strings, and no "LEGO" in `app/src` or `app/public/manifest.webmanifest`.

### Pillar 2: Visuals (3/4)

- The contract's focal-point rules are implemented as code: the install banner's accent share icon is first in the `InstallBanner` column, the dialog opens focused on Cancel, and the update banner sits in the bottom slot.
- The "…" trigger has `aria-label="More actions"` and `aria-haspopup="menu"` (`OverflowMenu.tsx:86-92`).
- The Retry button carries an explicit label "Retry saving images for <set name>" (`SetOfflineStatus.tsx:113-114`).
- No loading affordance exists (see Pillar 6). A visible loading state would also strengthen the hierarchy on first paint.
- Not verified on any render: the install banner at 320 px with Larger Text (contract backstop), the 1,142 / 1,380 line beside the 64 px ring, and the dialog at 80% height in landscape. These need the device check that plan 05-07 carries.

### Pillar 3: Color (4/4)

- Accent uses are exactly the three the contract allows: `InstallBanner.tsx:62` (share icon), `SetOfflineStatus.tsx:74` (progress fill). The keyboard focus outline is global.
- `Banner.tsx:29` states that the info tone has no accent, and `UpdateBanner`, `OverflowMenu` and `ConfirmDialog` use no accent token.
- Danger is used only for the Remove set item and its dialog button and the failure line.
- Grep for hex literals outside `app/src/theme/` returned nothing.
- Status is words in every case: Storage value text, "Saving for offline" with the bar, and "N images not saved" with Retry.

Note: 60/30/10 was checked against the token table, not against a render.

### Pillar 4: Typography (3/4)

- New surfaces use the contracted roles: `section` for the dialog title, `body` for banner titles and buttons, `tileTitle` for the Storage value and `meta` for install, update, offline and sub lines.
- The app-wide `variant=` usage counts are: body 29, meta 25, secondary 6, caption 5, tileTitle 4, section 4, screenTitle 3, title 2, number 2, cardTitle 2, micro 1, destructive 1, chipName 1, bodySmall 1. The phase's own surfaces stay within the contract. The `caption` tab-bar label in `app/src/app/(tabs)/_layout.tsx:69` is a raw `type.caption.size` read, not a new size.
- The tabular figures on the progress count (`fontVariant: tabular-nums`) were not located in the offline components; confirm them before sign-off.

Deduction: the app now uses 14 type variants. The contract forbids adding sizes for this phase, and it was not violated, but the total has grown over phases and no size or weight audit confirms the Phase 5 subset.

### Pillar 5: Spacing (3/4)

- Grep of the new components (`InstallBanner`, `UpdateBanner`, `OverflowMenu`, `ConfirmDialog`, `SetOfflineStatus`, `Banner`, `SetCard`, `settings.tsx`) found no raw numeric padding, margin or gap values. The only numeric entries are `top/right/bottom/left: 0` for overlays.
- `offline.*` constants (barHeight 4, menuMinWidth 220, dialogMaxWidth 400, progressThrottleMs 250) are in `app/src/theme/tokens.ts`, not inside `space` or `size`, as specified.
- `screenTop.ts` keeps the top-clearance numbers (60, 54, 12, 44) in a separate `topClearance` group, which matches the contract's exception rule.
- The install banner's 320 px fit, the set card's wrapping at Larger Text and the dialog's stacked buttons below 280 px are unverified.

### Pillar 6: Experience Design (2/4)

Covered well:
- Destructive action: the confirm dialog opens on Cancel, both buttons disable during removal, Escape and back cancel, and the scrim is inert while removing (`ConfirmDialog.tsx`, `removeSet.test.tsx`).
- Retry safety: the Retry button is a sibling of the card's pressable (`SetCard.tsx:54-55`), so a Retry tap cannot open the set.
- Offline: the downloader stops at once when `navigator.onLine` is false (`imageDownloader.ts`), and the card shows the "No connection" line rather than an error colour.
- Update flow: the app does not reload on its own, a failed save blocks the reload, and the banner has a session-only dismiss (`applyUpdate.ts`).
- Progress: `progressbar` roles carry min, max and now, and the bar updates at most every 250 ms.

Gaps:
- **No error boundary.** `grep -rn ErrorBoundary app/src/app` returns nothing. A render exception in any route has no fallback (Top Fix 1).
- **No loading state.** Grep for `ActivityIndicator`, `Skeleton` and `isLoading` in `app/src` returns nothing for the Sets or set screens. The phase's own "Checking…" copy is the only pending-state text in the app, and it covers only the Storage row (Top Fix 2).
- **Dev-only UI in a test build.** The Storage spike row is reachable on staging (Top Fix 3).
- **Interaction not captured.** The Retry tap, the "…" menu open and close, and the update banner tap are code-derived only (the interaction capture was off). The e2e suites cover them, per the plan summaries.

Registry Safety: skipped. `components.json` is absent, so shadcn is not initialised.

---

## Recommendations (not priority)

- Run the Phase 5 device checks in `docs/operations.md` ("Offline device check") before sign-off. The contract marks six backstop items as "Needs a visual check" or "Needs the on-device check".
- Add a `grep -rn "tabular-nums"` assertion to the Jest suite so the progress count keeps its tabular figures.
- Consider a `sortingReady` / `setLoaded` state flag so the set screen can show the set name in the header while the piles load.

---

## Files Audited

- `.planning/phases/05-pwa-and-offline/05-UI-SPEC.md`
- `.planning/phases/05-pwa-and-offline/05-CONTEXT.md`
- `.planning/phases/05-pwa-and-offline/05-01-SUMMARY.md` to `05-09-SUMMARY.md`
- `app/src/components/InstallBanner.tsx`, `UpdateBanner.tsx`, `OverflowMenu.tsx`, `ConfirmDialog.tsx`, `SetOfflineStatus.tsx`, `SetCard.tsx`, `SortingHeader.tsx`, `Banner.tsx`
- `app/src/app/(tabs)/index.tsx`, `(tabs)/settings.tsx`, `(tabs)/_layout.tsx`, `set/[setNum].tsx`, `add.tsx`
- `app/src/offline/*.ts` (install, persistence, storage status, update, downloader, bootstrap)
- `app/src/theme/tokens.ts`, `app/src/theme/screenTop.ts`
- `app/package.json` (export scripts)
