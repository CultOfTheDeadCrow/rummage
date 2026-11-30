---
phase: 04
review: 04-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: open
    title: "Retention apply can race a concurrent Promote and delete the version being promoted"
  - id: WR-02
    severity: warning
    disposition: open
    title: "The \"pause pruning\" snippet in the docs ends with apply when pasted as a block"
  - id: IN-01
    severity: info
    disposition: open
    title: "Break-glass text still implies older tags are available to roll back to"
  - id: IN-02
    severity: info
    disposition: open
    title: "Wording and layout nits in the changed lines"
open: 4
total: 4
recorded: 2026-11-30T17:40:02.594Z
---

# Phase 04: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | open | - |
| WR-02 | warning | open | - |
| IN-01 | info | open | - |
| IN-02 | info | open | - |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
