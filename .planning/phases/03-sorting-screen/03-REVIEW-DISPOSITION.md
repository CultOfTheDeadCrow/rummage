---
phase: 03
review: 03-REVIEW.md
titles: json
findings:
  - id: CR-01
    severity: critical
    disposition: fixed
    title: "A successful write for any key clears the whole failure list, so failed changes are lost without a retry"
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "A hanging catalog fetch keeps the sorting screen on \"loading\" forever"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "A part moved by a failed write or a settle is left in the wrong section with no timer running"
  - id: WR-03
    severity: warning
    disposition: fixed
    title: "The landscape safe-area inset is subtracted from the grid width but never applied as padding"
  - id: WR-04
    severity: warning
    disposition: fixed
    title: "Store, write queue and actions are created inside `useMemo`"
  - id: IN-01
    severity: info
    disposition: deferred
    title: "Undo can be applied repeatedly to the same history entry"
  - id: IN-02
    severity: info
    disposition: deferred
    title: "Unused tokens and a duplicated limit"
  - id: IN-03
    severity: info
    disposition: deferred
    title: "Misleading and ineffective render isolation in the rail"
  - id: IN-04
    severity: info
    disposition: fixed
    title: "Unbounded retry of `scrollToIndex` after a failure"
  - id: IN-05
    severity: info
    disposition: deferred
    title: "History timestamp is taken when the write runs, not when the user tapped"
  - id: IN-06
    severity: info
    disposition: deferred
    title: "Fixed sleeps and a brittle jest path mapping"
open: 0
total: 11
recorded: 2026-11-29T20:49:19.986Z
---

# Phase 03: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| CR-01 | critical | fixed | 03-07 |
| WR-01 | warning | fixed | 03-09 |
| WR-02 | warning | fixed | 03-07 |
| WR-03 | warning | fixed | 03-08 |
| WR-04 | warning | fixed | 03-07 |
| IN-01 | info | deferred | Not on the failed-write path; each Undo press is recorded as its own history entry, so nothing is hidden and − or another Undo corrects it; preventing a repeat needs a product choice (mark undone entries or disable the row) for a later polish task |
| IN-02 | info | deferred | Cosmetic: unused tokens and a duplicated constant, no behaviour change; tokens.ts and RecentChangesSheet.tsx are not touched by the gap fixes |
| IN-03 | info | deferred | Render cost only; belongs with the on-device SORT-09 scroll check, where its effect can be measured; PileRail and PileChip are not touched here |
| IN-04 | info | fixed | 03-08 |
| IN-05 | info | deferred | History times are stamped when the write runs, milliseconds after the tap in normal use; stamping at tap time changes the write queue's apply contract that 03-07 reshaped and needs a decision for retried entries (tap time or store time) |
| IN-06 | info | deferred | Test hygiene with no user-facing effect; the new specs of this round use polled assertions, and the lucide path mapping is pinned by the committed lockfile |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
