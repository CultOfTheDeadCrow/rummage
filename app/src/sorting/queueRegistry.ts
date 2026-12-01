import type { WriteQueue } from './writeQueue';

// Every live write queue, so the update banner can wait until all counts are stored before it
// activates a new version (D-10). A tab screen has no queue: drainAll then resolves true at once.

const queues = new Set<WriteQueue>();

/** Registers a queue; the returned function unregisters it. */
export function registerQueue(queue: WriteQueue): () => void {
  queues.add(queue);
  return () => {
    queues.delete(queue);
  };
}

/** Resolves true when nothing is registered (the waiting rules arrive with the sorting screen). */
export async function drainAll(): Promise<boolean> {
  return queues.size === 0;
}
