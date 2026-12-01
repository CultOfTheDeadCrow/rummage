import type { WriteQueue } from './writeQueue';

// Every live write queue, plus the one-off writes that must also be stored before a reload, so the
// update banner can wait until nothing is in flight before it activates a new version (D-10). A tab
// screen has no queue: drainAll then resolves true at once.

// Counted, because StrictMode runs an effect's setup, cleanup and setup again for one queue.
const counts = new Map<WriteQueue, number>();
const pending = new Set<Promise<unknown>>();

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
 * Resolves once every registered queue is idle and no tracked write is pending: true when no count
 * is waiting to be stored, false when a queue holds a failed write (the update must not reload).
 */
export async function drainAll(): Promise<boolean> {
  for (;;) {
    const awaited = [...counts.keys()];
    await Promise.all(awaited.map((q) => q.idle()));
    await Promise.allSettled([...pending]);
    // Something may have been registered or written while waiting: go round again until still.
    if (pending.size === 0 && [...counts.keys()].every((q) => awaited.includes(q))) {
      return [...counts.keys()].every((q) => q.failures().length === 0);
    }
  }
}
