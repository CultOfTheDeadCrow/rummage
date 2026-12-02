---
phase: 05-pwa-and-offline
reviewed: 2026-12-02T00:00:00Z
depth: standard
files_reviewed: 18
files_reviewed_list:
  - app/e2e/status-bar-band.spec.ts
  - app/src/app/(tabs)/index.tsx
  - app/src/app/(tabs)/settings.tsx
  - app/src/app/(tabs)/shopping.tsx
  - app/src/app/add.tsx
  - app/src/app/set/[setNum].tsx
  - app/src/app/spike.tsx
  - app/src/components/BackButton.tsx
  - app/src/components/SortingHeader.tsx
  - app/src/spike/SpikeScreen.tsx
  - app/src/theme/__tests__/screenTop.test.tsx
  - app/src/theme/screenTop.ts
  - app/src/theme/statusBarBand.d.ts
  - app/src/theme/statusBarBand.native.ts
  - app/src/theme/statusBarBand.web.ts
  - app/src/theme/tokens.ts
  - docs/design/DESIGN.md
  - docs/operations.md
findings:
  critical: 0
  warning: 2
  info: 3
  total: 5
status: issues_found
---

# Phase 5: Code Review Report (gap closure 05-08 / 05-09, G-05-3)

**Reviewed:** 2026-12-02
**Depth:** standard
**Files Reviewed:** 18
**Status:** issues_found

## Summary

Incremental review of the shared top-clearance rule (`useScreenTopPadding`, `screenTopPadding`, `topClearance`, the `statusBarBand` platform split) and its adoption on every screen, plus the Playwright spec and docs. `tsc`, ESLint and `jest src/theme` (51 tests) are clean. The arithmetic is correct and well pinned (NaN, negative and infinite insets fall back to 0; the browser-tab numbers 60 and 54/59 are unchanged; the installed numbers are 91 at inset 47). All former `HEADER_TOP` and `insets.top + space.l` uses are gone. No security issues. Remaining findings are a DOM leak on an error path, a real (tool-invisible) import cycle, and minor quality items.

The necessity reference was not loaded for this pass, so no `necessity:` count is emitted.

## Warnings

### WR-01: `readTopInset` leaves its probe element in the DOM when `getComputedStyle` throws

**File:** `app/src/theme/statusBarBand.web.ts:19-30`
**Issue:** `probe` is appended to `document.body` inside the `try`, but `probe.remove()` only runs on the success path. If `window.getComputedStyle` (or `parseFloat`) throws, the `catch` returns 0 and the hidden fixed-position div stays in the body for the life of the page. This function runs on mount of every screen and on every window-size change in the installed app, so a persistently failing browser accumulates one leaked element per call. The "a browser that throws counts as 0" test only checks the return value, not the cleanup.
**Fix:**
```ts
const probe = document.createElement('div');
try {
  // ...style setup...
  document.body.appendChild(probe);
  const inset = Number.parseFloat(window.getComputedStyle(probe).paddingTop);
  return Number.isFinite(inset) && inset >= 0 ? inset : 0;
} catch {
  return 0;
} finally {
  probe.remove();
}
```
(`remove()` on a detached node is a no-op.) Add `expect(probe.remove).toHaveBeenCalled()` to the throwing-browser test.

### WR-02: `screenTop.ts` and `statusBarBand.web.ts` import each other (circular dependency)

**File:** `app/src/theme/statusBarBand.web.ts:2`, `app/src/theme/screenTop.ts:15`
**Issue:** On web, `screenTop.ts` imports `readSystemStatusBarBand` / `readTopInset` from `./statusBarBand` (resolves to `.web.ts`), and `statusBarBand.web.ts` imports `systemBandApplies` from `./screenTop`. It works today only because both sides use the imports lazily inside function bodies; any future top-level use, or a bundler/ordering change, would see `undefined`. The `.d.ts` / `.native.ts` variants do not form the cycle, so `madge --circular` reports clean and the cycle goes unnoticed. The seam was meant to be a leaf platform module, like `offline/installState`.
**Fix:** Move `systemBandApplies` (it only needs the `InstallEnvironment` type) into the platform-neutral `offline/installBanner.ts` or a small `theme/systemBand.ts`, and import it from both places. `screenTop.ts` can re-export it so the tests keep their import.

## Info

### IN-01: DOM probe (layout-forcing read plus mutation) runs inside `useMemo` during render

**File:** `app/src/theme/screenTop.ts:58-60`
**Issue:** `readTopInset()` appends and removes a node and forces style recalculation from within render. Under StrictMode or concurrent rendering this can run more than once per commit, and render is meant to be free of DOM side effects. The `eslint-disable react-hooks/exhaustive-deps` comment papers over the fact that width/height are not real dependencies of the computation, only a re-measure cue.
**Fix:** Optional: keep the value in state and re-measure in a `useEffect` keyed on `[systemBand, width, height]`. This also makes the first render return the provider-only value, so only do it if the first-frame jump is acceptable. Otherwise leave as is.

### IN-02: Playwright spec exports helpers and constants nothing imports; tab case cannot tell the two browser modes apart

**File:** `app/e2e/status-bar-band.spec.ts:15-23, 59, 78-83`
**Issue:** `BROWSER_TAB_FLOOR`, `BROWSER_HEADER_FLOOR`, `BROWSER_GAP`, `INSET`, `BAND_DEPTH`, `setMode` and `checkScreen` are exported, but no other file imports them. Importing a spec file from another spec is also discouraged by Playwright, so the exports invite misuse. Separately, for the three tab screens `browserReadsInset` is `true`, but with floor 60 and inset 47 the expected shift is `max(60, 59) - 60 = 0` either way, so check (b) does not actually verify that the browser tab ignores or honours the inset for tabs (an inset of 62 would).
**Fix:** Drop the `export` keywords, or move shared pieces to `e2e/helpers.ts`. For tabs, add a case with a larger stubbed inset (for example 62) so the browser-tab branch is distinguished.

### IN-03: Import order in `add.tsx` breaks the surrounding convention

**File:** `app/src/app/add.tsx:18-19`
**Issue:** `../theme/screenTop` is placed after `../theme/ThemeProvider`; every other touched file puts `screenTop` before `ThemeProvider`.
**Fix:** Swap the two lines.

---

_Reviewed: 2026-12-02_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
