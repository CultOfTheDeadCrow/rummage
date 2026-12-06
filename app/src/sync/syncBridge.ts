import type { SyncResultBatch } from './syncEngine';

// The hand-off from the sync engine to the set that is open on screen (D-14). The engine applies the
// merged reply set by set in storage and then calls deliverResults with the outcome; the mounted
// sorting registers the open set here and gets only the results of its own set number. Nothing here
// reads or writes storage: the database decision was made inside the transaction (plan 06-05).

/** What the open set is told after a sync: some counts changed, or the set was removed elsewhere. */
export type OpenSetEvent =
  | { kind: 'applied'; changed: { partNum: string; colorId: number; found: number }[] }
  | { kind: 'removed' };

export type OpenSetHandler = (event: OpenSetEvent) => void;

const handlers = new Map<string, Set<OpenSetHandler>>();

/**
 * Registers the handler of the set that is open. Returns the function that unregisters it. More than
 * one handler per set number is allowed, so a StrictMode remount that registers before the first
 * cleanup has run cannot lose one.
 */
export function registerOpenSet(setNum: string, handler: OpenSetHandler): () => void {
  let set = handlers.get(setNum);
  if (!set) {
    set = new Set();
    handlers.set(setNum, set);
  }
  set.add(handler);
  return () => {
    const current = handlers.get(setNum);
    if (!current) return;
    current.delete(handler);
    if (current.size === 0) handlers.delete(setNum);
  };
}

/** Routes each result of a finished sync to the handlers of its set number. */
export function deliverResults(batch: SyncResultBatch): void {
  for (const [setNum, result] of Object.entries(batch.results)) {
    const open = handlers.get(setNum);
    if (!open || open.size === 0) continue;
    let event: OpenSetEvent | null = null;
    if (result.kind === 'applied') {
      // Nothing to show when only the shopping flag or the stored pile changed.
      if (result.changed.length > 0) event = { kind: 'applied', changed: result.changed };
    } else if (result.kind === 'removed') {
      event = { kind: 'removed' };
    }
    if (event === null) continue;
    for (const handler of [...open]) handler(event);
  }
}
