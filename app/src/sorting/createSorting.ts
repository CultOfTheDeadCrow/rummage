import type { ApplyResult, Change, SetPartRecord } from '../data/types';
import { writesFrozen } from './queueRegistry';
import { createSortingStore, type SortingStore } from './store';
import { createWriteQueue, type WriteQueue } from './writeQueue';

/** What the screen calls on a tap. Each shows the count at once and writes in the background. */
export interface SortingActions {
  step(key: string, delta: 1 | -1): void;
  fill(key: string): void;
  /** False when nothing was undone (writes are frozen, or the count would not change). */
  undo(key: string, delta: number, entryId: number): boolean;
}

export interface Sorting {
  store: SortingStore;
  queue: WriteQueue;
  actions: SortingActions;
}

/**
 * Wires the store, the write queue and the tap actions of one set. `apply` stores one change (in
 * the app: progress.applyChange). A tap changes the shown count first and queues the write; a
 * failed write puts the last stored count back (D-02); a retry re-applies the failed changes
 * through the store again, so what is shown always follows what is queued.
 */
export function createSorting(
  parts: SetPartRecord[],
  apply: (part: SetPartRecord, change: Change) => Promise<ApplyResult | null>,
): Sorting {
  const store = createSortingStore(parts);

  function show(key: string, change: Change): Change | null {
    switch (change.kind) {
      case 'step':
        return store.step(key, change.delta);
      case 'fill':
        return store.fill(key);
      case 'undo':
        return store.undo(key, change.delta, change.entryId);
    }
  }

  const queue = createWriteQueue({
    apply: (key, change) => apply(store.part(key), change),
    onSettled: (key, found, idle) => store.settle(key, found, idle),
    onFailed: (key) => store.revert(key, store.getStored(key)),
    reapply: show,
  });

  // While an update is about to reload (CR-01) a tap changes nothing, on screen or in storage: a
  // count shown now could not be stored before the page unloads.
  const actions: SortingActions = {
    step(key, delta) {
      if (writesFrozen()) return;
      const change = store.step(key, delta);
      if (change) queue.enqueue(key, change);
    },
    fill(key) {
      if (writesFrozen()) return;
      const change = store.fill(key);
      if (change) queue.enqueue(key, change);
    },
    undo(key, delta, entryId) {
      if (writesFrozen()) return false;
      const change = store.undo(key, delta, entryId);
      if (!change) return false;
      queue.enqueue(key, change);
      return true;
    },
  };

  return { store, queue, actions };
}
