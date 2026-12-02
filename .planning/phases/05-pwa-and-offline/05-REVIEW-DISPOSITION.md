---
phase: 05
review: 05-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: open
    title: "`readTopInset` leaves its probe element in the DOM when `getComputedStyle` throws"
  - id: WR-02
    severity: warning
    disposition: open
    title: "`screenTop.ts` and `statusBarBand.web.ts` import each other (circular dependency)"
  - id: IN-01
    severity: info
    disposition: open
    title: "DOM probe (layout-forcing read plus mutation) runs inside `useMemo` during render"
  - id: IN-02
    severity: info
    disposition: open
    title: "Playwright spec exports helpers and constants nothing imports; tab case cannot tell the two browser modes apart"
  - id: IN-03
    severity: info
    disposition: open
    title: "Import order in `add.tsx` breaks the surrounding convention"
  - id: CR-01
    severity: critical
    disposition: fixed
    title: "Taps made after the drain and before the reload are lost"
  - id: WR-03
    severity: warning
    disposition: fixed
    title: "The start-up bootstrap can re-download the images of a set removed while it runs"
  - id: WR-04
    severity: warning
    disposition: fixed
    title: "The bootstrap sweep can delete images that a set re-added during the bootstrap relies on"
  - id: WR-05
    severity: warning
    disposition: fixed
    title: "A failed removal leaves the set's image download stopped, with no status and no Retry"
  - id: WR-06
    severity: warning
    disposition: fixed
    title: "On a stalled connection, the Add screen never falls back to the cached search index"
  - id: IN-04
    severity: info
    disposition: open
    title: "The save-failed update copy is cut off on narrow screens"
  - id: IN-05
    severity: info
    disposition: open
    title: "A removed set's JSON stays in `rummage-data-v1` forever, and is served stale on re-add"
  - id: IN-06
    severity: info
    disposition: open
    title: "No-image marks are written under a normalised key but forgotten under the raw `imgUrl`"
  - id: IN-07
    severity: info
    disposition: open
    title: "The manifest has no maskable icon"
  - id: IN-08
    severity: info
    disposition: open
    title: "The overflow menu has no menu keyboard handling"
  - id: IN-09
    severity: info
    disposition: open
    title: "An update activated from another tab leaves this tab on the old bundle with a stale banner"
open: 11
total: 16
recorded: 2026-12-02T08:53:09.191Z
---

# Phase 05: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | open | - |
| WR-02 | warning | open | - |
| IN-01 | info | open | - |
| IN-02 | info | open | - |
| IN-03 | info | open | - |
| CR-01 | critical | fixed | 05-REVIEW-FIX.md (not in the current review) |
| WR-03 | warning | fixed | 05-REVIEW-FIX.md (not in the current review) |
| WR-04 | warning | fixed | 05-REVIEW-FIX.md (not in the current review) |
| WR-05 | warning | fixed | 05-REVIEW-FIX.md (not in the current review) |
| WR-06 | warning | fixed | 05-REVIEW-FIX.md (not in the current review) |
| IN-04 | info | open | - (not in the current review) |
| IN-05 | info | open | - (not in the current review) |
| IN-06 | info | open | - (not in the current review) |
| IN-07 | info | open | - (not in the current review) |
| IN-08 | info | open | - (not in the current review) |
| IN-09 | info | open | - (not in the current review) |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
