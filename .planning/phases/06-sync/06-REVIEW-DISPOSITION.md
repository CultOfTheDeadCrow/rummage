---
phase: 06
review: 06-REVIEW.md
titles: json
findings:
  - id: CR-01
    severity: critical
    disposition: open
    title: "A newly added set (zero counts, updatedAt = now) beats an older synced entry with real counts, so adding a set before entering the key wipes its saved progress"
  - id: WR-01
    severity: warning
    disposition: open
    title: "Server caps only the incoming document; the merged stored document can grow without limit"
  - id: WR-02
    severity: warning
    disposition: open
    title: "Rate limiters key on the full IPv6 address (a /64 rotates past them); invite code can be 1 character"
  - id: WR-03
    severity: warning
    disposition: open
    title: "Local writes do not keep updatedAt above the row's current value after a clock-ahead remote apply"
  - id: WR-04
    severity: warning
    disposition: open
    title: "Per-set last-write-wins drops one device's counts on concurrent edits of the same set, silently (accepted spec model)"
  - id: IN-01
    severity: info
    disposition: open
    title: "keepalive push silently dropped above 60 KB"
  - id: IN-02
    severity: info
    disposition: open
    title: "Access-log comment says key= only on success; it is logged for any well-formed key"
  - id: IN-03
    severity: info
    disposition: open
    title: "Upload clamp makes a no-op apply repeat every sync while a remote clock is ahead"
  - id: IN-04
    severity: info
    disposition: open
    title: "Sync Dockerfile pins base images by tag, not digest"
---

# Phase 06 code review disposition

All findings open as of 2026-12-17. CR-01 was confirmed by the orchestrator against
`app/src/data/fromSetFile.ts:37` (toSetRecord sets updatedAt = now, found empty) and
`app/src/sync/merge.ts:57` (remoteWins compares updatedAt first). The 06-15 device check did not
exercise it because the iPad was freshly installed with no sets.
