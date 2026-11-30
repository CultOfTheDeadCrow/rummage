---
phase: 03
review: 03-REVIEW.md
titles: json
findings:
  - id: IN-01
    severity: info
    disposition: open
    title: "Duplicate disposal of the same store (necessity)"
  - id: IN-02
    severity: info
    disposition: open
    title: "Unreachable `failed` branch for \"set and parts present but no sorting\" (necessity)"
  - id: IN-03
    severity: info
    disposition: open
    title: "A stalled catalog still holds the screen on \"loading\" for up to 10 s"
  - id: IN-04
    severity: info
    disposition: open
    title: "Over-long, badly wrapped doc comment"
  - id: IN-07
    severity: info
    disposition: open
    title: "Reviving a disposed store is a side effect of two unrelated setters"
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "A late write result re-arms the move timer on a disposed store"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "A throw inside the load's success callback leaves the screen on \"loading\" forever"
  - id: CR-01
    severity: critical
    disposition: fixed
    title: "A successful write for any key clears the whole failure list, so failed changes are lost without a retry"
  - id: WR-03
    severity: warning
    disposition: fixed
    title: "The landscape safe-area inset is subtracted from the grid width but never applied as padding"
  - id: WR-04
    severity: warning
    disposition: fixed
    title: "Store, write queue and actions are created inside `useMemo`"
  - id: IN-05
    severity: info
    disposition: deferred
    title: "History timestamp is taken when the write runs, not when the user tapped"
  - id: IN-06
    severity: info
    disposition: deferred
    title: "Fixed sleeps and a brittle jest path mapping"
open: 5
total: 12
recorded: 2026-11-30T08:09:53.989Z
---

# Phase 03: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| IN-01 | info | open | - |
| IN-02 | info | open | - |
| IN-03 | info | open | - |
| IN-04 | info | open | - |
| IN-07 | info | open | - |
| WR-01 | warning | fixed | quick 261130-cg8 (not in the current review) |
| WR-02 | warning | fixed | quick 261130-cg8 (not in the current review) |
| CR-01 | critical | fixed | 03-07 (not in the current review) |
| WR-03 | warning | fixed | 03-08 (not in the current review) |
| WR-04 | warning | fixed | 03-07 (not in the current review) |
| IN-05 | info | deferred | History times are stamped when the write runs, milliseconds after the tap in normal use; stamping at tap time changes the write queue's apply contract that 03-07 reshaped and needs a decision for retried entries (tap time or store time) (not in the current review) |
| IN-06 | info | deferred | Test hygiene with no user-facing effect; the new specs of this round use polled assertions, and the lucide path mapping is pinned by the committed lockfile (not in the current review) |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
