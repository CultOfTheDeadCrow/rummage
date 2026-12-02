---
status: complete
phase: 05-pwa-and-offline
source: [05-VERIFICATION.md]
started: 2026-12-01T13:38:34Z
updated: 2026-12-02T10:31:33.739Z
---

## Current Test

[testing complete]

## Tests

### 1. Step 0: push main (it is 54 commits ahead of origin/main), wait for the Deploy run, then run `sh deploy/check.sh --live --web https://rummage-staging.infinite-sidequests.dev --build-id <sha>`
expected: Ends with `rummage checks ok` and includes `PASS live web sw`
result: pass
source: automated
note: "deploy/check.sh --live against build 06e4151 ended with rummage checks ok; printed PASS live web /sw.js: 200, COOP, COEP, noindex, nosniff"

### 2. Steps 1-2 (iPhone Safari, iPad Safari, Mac Safari): open staging in a normal tab, check the install tip, turn Larger Text one step up, dismiss and reload
expected: iPhone shows the iPhone steps and the 7-day sentence; iPad says 'at the top right of the screen'; Mac shows no tip; the tip wraps without covering the dismiss control or 'Your sets'; the dismissal holds after reload
result: pass

### 3. Step 3 (iPhone and iPad): Share, Add to Home Screen with 'Open as Web App' on, open the icon
expected: Final amber ring icon, readable status-bar text on dark, nothing under the notch or home indicator, tab bar clears the home indicator, no install tip (OFFL-01)
result: issue
reported: "still slightly blurred on the very top"
severity: cosmetic

### 4. Step 4 (installed app, online): add the largest family set, watch the card, open another set and tap counts meanwhile; read Settings, Storage
expected: Card goes from 'Saving for offline - n / N' to nothing with no 'not saved' line left by rate limiting; taps stay instant; progress line wraps with Larger Text; Storage reads Protected or Not protected (write down which); build id shown
result: pass

### 5. Step 5: start a second set's download, then airplane mode; tap Retry; turn airplane mode off; tap Retry
expected: Card shows 'N images not saved for offline' and Retry; offline Retry says 'No connection. Try again when you're online.' and does not open the set; online Retry clears the line
result: pass

### 6. Step 6 (iPhone and iPad per step 10): airplane mode on, force-quit the installed app, reopen it
expected: Sets list, set, every pile and the tile pictures (not only part numbers) show; + and - taps both work (OFFL-06, SETS-04, ROADMAP SC 5)
result: pass

### 7. Step 7 (iPhone and iPad): with airplane mode still on, restart the device, open the icon
expected: Step 6 again, and the count tapped in step 6 is still there (survives a reboot; OFFL-06, RESEARCH A3)
result: pass

### 8. Step 8: airplane mode off, remove a set from the '...' menu, then add it again
expected: Dialog names the set and its counts; you land on Sets; re-added set starts at 0 found and its images download again (SETS-05)
result: pass

### 9. Step 9: push a later commit, wait for Deploy, bring the installed app to the foreground online without relaunching; open a set on a non-first pile; tap Reload (this is also the CR-01/WR-01 check)
expected: 'A new version is ready - Reload' appears within a minute; Reload lands on the same set and pile at the top; Settings shows the new build id
result: pass

### 10. UAT test 3 re-check, on the iPhone 14 (iOS 27.2.1) and the iPad (iPadOS 26.2): push main, wait for a green Deploy, bring the installed app to the foreground online and let the update banner reload it (or remove and re-add the icon). Open Sets, Shopping list, Settings, Add set, a set (including a missing set such as a removed one) and look at the very top
expected: Titles, Back, Cancel, the search field and the set name sit below the darkened band and are sharp; the dark background still reaches behind the clock; nothing else moved. Runbook: docs/operations.md step 3
result: pass

### 11. Judgment-tier prohibition review (05-02 and 05-04: never status by colour alone)
expected: Read the update banner, the remove menu and dialog, and the offline status line with colour vision in mind; every state is also in text
result: pass

## Summary

total: 11
passed: 10
issues: 1
pending: 0
skipped: 0
blocked: 0

## Gaps

- gap_id: G-05-3
  truth: "Final amber ring icon, readable status-bar text on dark, nothing under the notch or home indicator, tab bar clears the home indicator, no install tip (OFFL-01)"
  status: resolved
  resolved_by: 05-09-PLAN.md
  resolved_at: 2026-12-02
  reason: "User reported: still slightly blurred on the very top"
  severity: cosmetic
  test: 3
  root_cause: "iOS 27 (WebKit bug 301994, reopened, still open) draws a darkening, progressively blurred system band under the status bar in Home Screen web apps using viewport-fit=cover + black-translucent; it extends ~35 CSS px below env(safe-area-inset-top). All six screens start content only space.l (12px) below the inset (Math.max(54|60, insets.top + 12)), so on the iPhone 14 (inset 47) titles and Back/Cancel/search controls sit at y=59-68, inside the band. Phase 4 deferred this as cosmetic on the wrong assumption that the band ends at the inset."
  artifacts:
    - path: "app/src/app/(tabs)/index.tsx"
      issue: "paddingTop Math.max(space.screenTop, insets.top + space.l) puts the title inside the band (line 64)"
    - path: "app/src/app/(tabs)/shopping.tsx"
      issue: "same top padding (line 16)"
    - path: "app/src/app/(tabs)/settings.tsx"
      issue: "same top padding (line 82)"
    - path: "app/src/app/add.tsx"
      issue: "Math.max(HEADER_TOP, insets.top + space.l) puts Back and the search field inside the band (line 247)"
    - path: "app/src/app/set/[setNum].tsx"
      issue: "same header top padding (line 420)"
    - path: "app/src/components/SortingHeader.tsx"
      issue: "same header top padding (line 81)"
    - path: "app/src/components/BackButton.tsx"
      issue: "HEADER_TOP = 54 assumes the band ends at the inset (line 11)"
    - path: "app/src/theme/tokens.ts"
      issue: "space.screenTop 60 / space.l 12; no single top-clearance token"
    - path: "app/public/index.html"
      issue: "viewport-fit=cover (line 5) + black-translucent (line 8) put the page under the system band"
  missing:
    - "One shared top-clearance helper/token used by all six screens: insets.top + ~36-40 when running as an installed iOS web app (navigator.standalone), unchanged +12 elsewhere; backgrounds still extend behind the clock"
    - "Unit tests pinning the helper for standalone vs browser"
    - "Device re-check of test 3 on the iPhone 14 (iOS 27.2.1) and iPad (iPadOS 26.2)"
  debug_session: ".planning/debug/installed-pwa-top-blur.md"
