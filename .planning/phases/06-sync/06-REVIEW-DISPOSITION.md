---
phase: 06
review: 06-REVIEW.md
titles: json
findings:
  - id: CR-01
    severity: critical
    disposition: fixed
    title: "A newly added set (zero counts, updatedAt = now) beats an older synced entry with real counts, so adding a set before entering the key wipes its saved progress"
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "Server caps only the incoming document; the merged stored document can grow without limit"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "Rate limiters key on the full IPv6 address (a /64 rotates past them); invite code can be 1 character"
  - id: WR-03
    severity: warning
    disposition: fixed
    title: "Local writes do not keep updatedAt above the row's current value after a clock-ahead remote apply"
  - id: WR-04
    severity: warning
    disposition: accepted
    title: "Per-set last-write-wins drops one device's counts on concurrent edits of the same set, silently (accepted spec model)"
  - id: IN-01
    severity: info
    disposition: fixed
    title: "keepalive push silently dropped above 60 KB"
  - id: IN-02
    severity: info
    disposition: fixed
    title: "Access-log comment says key= only on success; it is logged for any well-formed key"
  - id: IN-03
    severity: info
    disposition: open
    title: "Upload clamp makes a no-op apply repeat every sync while a remote clock is ahead"
  - id: IN-04
    severity: info
    disposition: fixed
    title: "Sync Dockerfile pins base images by tag, not digest"
---

# Phase 06 code review disposition

All findings open as of 2026-12-17 except CR-01. CR-01 was confirmed by the orchestrator against
`app/src/data/fromSetFile.ts:37` (toSetRecord sets updatedAt = now, found empty) and
`app/src/sync/merge.ts:57` (remoteWins compares updatedAt first). The 06-15 device check did not
exercise it because the iPad was freshly installed with no sets.

CR-01 was fixed by quick 261217-fr4 in commits 8f7a003 (merge rule, fixtures 30-31, contract cases,
key-adoption e2e), 04bc68c (never-counted sets store no pile) and 6af6a62 (fixtures 32-35, pair-order
proofs, PROJECT.md merge rules). The rule, identical in `server/sync/src/merge.rs` and
`app/src/sync/merge.ts`: a live entry with no progress (no counts, not on the shopping list, no
current pile) never replaces a live entry with progress and always loses to it, whatever `updatedAt`
says; everything else keeps the updatedAt-then-tie-break order. Decision (user, 2026-12-17, option g,
"save pile on first count"): a set that has never been counted stores no current pile and its first
count stores the counted part's pile, so a set opened before the key is entered stays blank. This
deviates from Phase 3 D-14 for never-counted sets only (such a set reopens on its biggest pile). The
order is complete and antisymmetric pair by pair but not transitive in one pattern: counts at T1, a
removal at T2, then a blank re-add at T3 (documented in both merge files and pinned by tests).

## Fix pass 2026-12-17 (06-REVIEW-FIX.md)

- WR-01 fixed c475782, WR-02 fixed be27151, WR-03 fixed 9ac1e4c, IN-01 fixed c4ead05 (documented limit),
  IN-02 fixed 780710d (comment), IN-04 fixed c7a8da2.
- WR-04 accepted: per-set last-write-wins kept by design, recorded as D-24 in 06-CONTEXT.md (fdbff8d).
- IN-03 open: shares its cause with the D-21 upload clamp (uploaded updatedAt clamped to the device's now);
  needs a user decision on D-21.
