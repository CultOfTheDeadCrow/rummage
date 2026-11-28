---
phase: 01
review: 01-REVIEW.md
titles: json
findings:
  - id: CR-01
    severity: critical
    disposition: fixed
    title: "`swap::commit` deletes any existing target directory, including the build's own input"
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "Declared MSRV (`rust-version = \"1.85\"`) is wrong"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "`fetch` swaps in downloads it never sanity-checks, replacing the last good dumps"
  - id: WR-03
    severity: warning
    disposition: fixed
    title: "CI workflow has no permissions, timeout or concurrency settings"
  - id: IN-01
    severity: info
    disposition: open
    title: "Stale and false comments"
  - id: IN-02
    severity: info
    disposition: open
    title: "`rewrite_img` only blocks literal `..` segments"
  - id: IN-03
    severity: info
    disposition: open
    title: "Data-version validation accepts impossible dates"
  - id: IN-04
    severity: info
    disposition: open
    title: "A set numbered `index` would collide with `sets/index.json`"
  - id: IN-05
    severity: info
    disposition: open
    title: "Dead production code"
  - id: IN-06
    severity: info
    disposition: open
    title: "`FamilyMap::family_of` panics if `validate` was skipped"
open: 6
total: 10
recorded: 2026-11-28T11:28:57.504Z
---

# Phase 01: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| CR-01 | critical | fixed | 01-REVIEW-FIX.md |
| WR-01 | warning | fixed | 01-REVIEW-FIX.md |
| WR-02 | warning | fixed | 01-REVIEW-FIX.md |
| WR-03 | warning | fixed | 01-REVIEW-FIX.md |
| IN-01 | info | open | - |
| IN-02 | info | open | - |
| IN-03 | info | open | - |
| IN-04 | info | open | - |
| IN-05 | info | open | - |
| IN-06 | info | open | - |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
