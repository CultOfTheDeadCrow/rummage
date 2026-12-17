import type { Change, ChangeEntry, SetPartRecord } from './types';

// The rules of ProgressRepository.applyChange, shared by every engine so the two cannot drift.

/** Throws a RangeError for a change the repository must not store anything for. */
export function assertChange(change: Change): void {
  if (change.kind === 'step') {
    if (change.delta !== 1 && change.delta !== -1) {
      throw new RangeError(
        `applyChange: a step delta must be 1 or -1, got ${String(change.delta)}`,
      );
    }
  } else if (change.kind === 'undo') {
    if (!Number.isInteger(change.delta)) {
      throw new RangeError(
        `applyChange: an undo delta must be a finite whole number, got ${String(change.delta)}`,
      );
    }
    if (!Number.isInteger(change.entryId) || change.entryId < 1) {
      throw new RangeError(
        `applyChange: an undo entryId must be a positive whole number, got ${String(change.entryId)}`,
      );
    }
  }
}

/** The count a change leads to from `found`, clamped to 0..required. */
export function nextCount(change: Change, found: number, required: number): number {
  const target = change.kind === 'fill' ? required : found + change.delta;
  return Math.max(0, Math.min(required, target));
}

/**
 * The `updatedAt` a local write stores on a row whose current `updatedAt` is `currentIso`: `nowIso`,
 * or one millisecond after the current stamp when `nowIso` is not later (WR-03). A row that took a
 * remote stamp from a device whose clock runs ahead would otherwise get a local edit stamped
 * before it, and the next merge would let the remote copy win and overwrite the edit. Both
 * timestamps are the fixed 24-character UTC form, so string comparison is time comparison. A
 * current stamp that does not parse is not moved past (nowIso is used).
 */
export function nextUpdatedAt(nowIso: string, currentIso: string): string {
  if (nowIso > currentIso) return nowIso;
  const current = Date.parse(currentIso);
  return Number.isFinite(current) ? new Date(current + 1).toISOString() : nowIso;
}

/** The history entry for a stored change; `id` is assigned by storage. */
export function toEntryWithoutId(
  part: SetPartRecord,
  from: number,
  to: number,
  kind: Change['kind'],
  nowIso: string,
): Omit<ChangeEntry, 'id'> {
  return {
    setNum: part.setNum,
    partNum: part.partNum,
    colorId: part.colorId,
    partName: part.name,
    colorName: part.colorName,
    from,
    to,
    kind,
    at: nowIso,
  };
}

/** True when `entry` is a history row of the given part: the only kind of row an undo may delete. */
export function isEntryOfPart(
  entry: ChangeEntry | undefined,
  setNum: string,
  partNum: string,
  colorId: number,
): entry is ChangeEntry {
  return (
    entry !== undefined &&
    entry.setNum === setNum &&
    entry.partNum === partNum &&
    entry.colorId === colorId
  );
}
