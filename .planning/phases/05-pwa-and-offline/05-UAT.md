---
status: testing
phase: 05-pwa-and-offline
source: [05-VERIFICATION.md]
started: 2026-12-01T13:38:34Z
updated: 2026-12-01T15:31:15Z
---

## Current Test

number: 9
name: Step 9: push a later commit, wait for Deploy, bring the installed app to the foreground online without relaunching; open a set on a non-first pile; tap Reload (this is also the CR-01/WR-01 check)
expected: |
  'A new version is ready - Reload' appears within a minute; Reload lands on the same set and pile at the top; Settings shows the new build id
awaiting: user response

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
result: [pending]

## Summary

total: 9
passed: 7
issues: 1
pending: 1
skipped: 0
blocked: 0

## Gaps

- gap_id: G-05-3
  truth: "Final amber ring icon, readable status-bar text on dark, nothing under the notch or home indicator, tab bar clears the home indicator, no install tip (OFFL-01)"
  status: failed
  reason: "User reported: still slightly blurred on the very top"
  severity: cosmetic
  test: 3
  artifacts: []
  missing: []
