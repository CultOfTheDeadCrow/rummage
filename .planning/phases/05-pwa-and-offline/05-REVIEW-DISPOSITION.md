---
phase: 05
review: 05-REVIEW.md
titles: json
findings:
  - id: CR-01
    severity: critical
    disposition: fixed
    title: "Taps made after the drain and before the reload are lost"
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "The update banner can stay in \"Saving your counts…\" forever"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "In the save-failed state, tapping the update banner never retries the failed writes"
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
  - id: IN-01
    severity: info
    disposition: open
    title: "Non-200 image responses are never consumed or cancelled"
  - id: IN-02
    severity: info
    disposition: open
    title: "A rejected `caches.open` is cached for the whole session"
  - id: IN-03
    severity: info
    disposition: open
    title: "The download progress bar is hidden from assistive tech inside the card button"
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
open: 9
total: 16
recorded: 2026-12-01T13:31:12.012382Z
---

# Phase 05: Code Review Disposition

Every finding in 05-REVIEW.md starts as `open`. Change a row to `fixed`, `deferred` or `wontfix` when it is triaged.

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| CR-01 | critical | fixed | fix(05) dc945a8 (requires device verification) |
| WR-01 | warning | fixed | fix(05) b3ed690 (requires device verification) |
| WR-02 | warning | fixed | fix(05) 82d7be0 |
| WR-03 | warning | fixed | fix(05) 61c9707 |
| WR-04 | warning | fixed | fix(05) 4eac562 |
| WR-05 | warning | fixed | fix(05) 4ae4895 |
| WR-06 | warning | fixed | fix(05) b1e6fea |
| IN-01 | info | open | - |
| IN-02 | info | open | - |
| IN-03 | info | open | - |
| IN-04 | info | open | - |
| IN-05 | info | open | - |
| IN-06 | info | open | - |
| IN-07 | info | open | - |
| IN-08 | info | open | - |
| IN-09 | info | open | - |
