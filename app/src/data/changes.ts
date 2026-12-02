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
