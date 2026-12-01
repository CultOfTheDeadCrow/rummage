import type { WriteQueue } from './writeQueue';

// Every live write queue, plus the one-off writes that must also be stored before a reload, so the
// update banner can wait until nothing is in flight before it activates a new version (D-10). A tab
// screen has no queue: drainAll then resolves true at once.

// Counted, because StrictMode runs an effect's setup, cleanup and setup again for one queue.
const counts = new Map<WriteQueue, number>();
const pending = new Set<Promise<unknown>>();
// Set once an update has drained and is about to reload (CR-01): a tap from then on would be shown,
// handed to IndexedDB and then lost to the reload, so the tap actions do nothing while it is set.
let frozen = false;

/** Stops new count writes until unfreezeWrites(); the update calls it before its last drain. */
export function freezeWrites(): void {
  frozen = true;
}

/** Lets count writes through again (the update was abandoned or failed). */
export function unfreezeWrites(): void {
  frozen = false;
}

/** True while an update is about to reload: a tap must not change a count. */
export function writesFrozen(): boolean {
  return frozen;
}

/** Registers a queue; the returned function unregisters it. */
export function registerQueue(queue: WriteQueue): () => void {
  counts.set(queue, (counts.get(queue) ?? 0) + 1);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const left = (counts.get(queue) ?? 1) - 1;
    if (left <= 0) counts.delete(queue);
    else counts.set(queue, left);
  };
}

/**
 * Keeps a write (the current pile) in the drain until it has settled. The caller handles a
 * rejection; here it only ends the wait.
 */
export function trackWrite(write: Promise<unknown>): void {
  const done = () => {
    pending.delete(write);
  };
  pending.add(write);
  write.then(done, done);
}

/**
 * Replays the failed writes of every registered queue once (the update banner's "Retry saving, then
 * reload", WR-02). Resolves when those replays have finished, stored or failed again.
 */
export async function retryAll(): Promise<void> {
  const failing = [...counts.keys()].filter((q) => q.failures().length > 0);
  await Promise.all(failing.map((q) => q.retry()));
}

/**
 * Resolves once every registered queue is idle and no tracked write is pending: true when no count
 * is waiting to be stored, false when a queue holds a failed write (the update must not reload).
 */
export async function drainAll(): Promise<boolean> {
  for (;;) {
    const awaited = [...counts.keys()];
    await Promise.all(awaited.map((q) => q.idle()));
    await Promise.allSettled([...pending]);
    // Something may have been registered or written while waiting, also on a queue whose idle()
    // resolved before another queue's did (CR-01): go round again until every queue is idle now.
    const live = [...counts.keys()];
    if (pending.size === 0 && live.every((q) => awaited.includes(q) && q.isIdle())) {
      return live.every((q) => q.failures().length === 0);
    }
  }
}
