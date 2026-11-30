---
created: 2026-11-30T17:40:34.557Z
title: "Recent changes: undo should remove the step, not add a history entry"
area: ui
severity: minor
files:
  - app/src/components/RecentChangesSheet.tsx:274
  - app/src/sorting/history.ts:16
  - app/src/sorting/history.ts:48
  - app/src/sorting/store.ts:311
  - app/src/data/changes.ts:28
  - app/src/data/types.ts:85
---

## Problem

User feedback (2026-11-30):
- History only lets you undo recent steps (the sheet shows "the last 10 changes for this set").
- Undo behaves confusingly.

Current behaviour: an undo is stored as its own history entry (ChangeKind 'undo', written through
toEntryWithoutId in data/changes.ts). The sheet words it like a normal step ("+1 …" for an undone −1,
history.ts:16), so it appears as a new row that can itself be undone. Meanwhile the original step stays in
the list as if nothing happened.

**User decision (2026-11-30): undo must NOT be stored in history.** Undo entries that can themselves be undone
("undo the undo") are confusing. Undoing a step should take that step out of the history (or at least mark it
as undone and no longer undoable). It must never add a new entry.

## Solution

TBD. Revisit D-05 to D-07 (Phase 3 scope addition, 03-05-PLAN).
- **The undo action:** applies the opposite delta to the count (keep D-07: delta-based and clamped, never
  restore an absolute value, so it stays sync-safe for Phase 6). It then deletes or marks the original
  history entry in the same transaction, instead of appending an 'undo' entry.
- **The 'undo' ChangeKind:** decide whether it is still needed as a non-history change kind. Decide what
  happens to existing stored 'undo' entries: hide them, or migrate them away.
- **The 10-step limit:** decide whether to page or extend it so older steps can be reached and undone.
- **Sync (Phase 6):** a removed or marked entry must sync consistently between iPhone and iPad.
