---
created: 2026-11-30T17:40:34.557Z
title: "Recent changes: undo is limited and missing from history"
area: ui
severity: minor
files:
  - app/src/components/RecentChangesSheet.tsx:274
  - app/src/sorting/history.ts:48
  - app/src/sorting/store.ts:311
  - app/src/data/changes.ts:13
---

## Problem

User feedback (2026-11-30): history only lets you undo recent steps (the sheet shows "the last 10 changes for this set"), and undoing a step does not show up in history, which feels really weird. The user expects every action, including an undo, to appear in the history, and expects to reach older changes.

Note: 'undo' already exists as a ChangeKind (data/types.ts:85) and data/changes.ts handles it, so check whether undo entries are written but filtered out of the sheet, or never persisted. Undo applies the opposite delta, clamped (D-07, history.ts:48).

## Solution

TBD. Revisit D-05 to D-07 (Phase 3 scope addition, 03-05-PLAN). Options: record undo as its own entry ("Undid +1 …"), mark the undone row, and page or extend the list beyond 10. Keep undo delta-based (never restore an absolute value) so it stays correct with sync later (Phase 6).
