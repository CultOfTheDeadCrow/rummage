import type { ApplyResult, Change } from '../data/types';

// Writes the counts to storage in the background (D-01): one promise chain per part, so rapid taps
// on one part are written in tap order while different parts write concurrently (RESEARCH
// Pattern 4).

/** A change that was not stored: the failed write or a write dropped behind it. */
export interface FailedWrite {
  key: string;
  change: Change;
}

export interface WriteQueueOptions {
  /** Stores one change; null means the part or set no longer exists (counted as a failure). */
  apply(key: string, change: Change): Promise<ApplyResult | null>;
  /** A write succeeded. `idle` is true when nothing else is queued for the key. */
  onSettled(key: string, found: number, idle: boolean): void;
  /** A write failed: the screen must show the last stored value of `key` again. */
  onFailed(key: string): void;
  /**
   * Retry: show a failed change again (through the store) and return the Change to write, or null
   * when it no longer changes anything. Defaults to writing the change as it was.
   */
  reapply?(key: string, change: Change): Change | null;
}

export interface WriteQueue {
  enqueue(key: string, change: Change): void;
  failures(): readonly FailedWrite[];
  subscribeFailures(cb: () => void): () => void;
  retry(): Promise<void>;
  subscribeStored(cb: (key: string, result: ApplyResult) => void): () => void;
}

export function createWriteQueue(options: WriteQueueOptions): WriteQueue {
  const tails = new Map<string, Promise<void>>();
  const queued = new Map<string, number>();
  const storedListeners = new Set<(key: string, result: ApplyResult) => void>();

  return {
    enqueue(key, change) {
      queued.set(key, (queued.get(key) ?? 0) + 1);
      const tail = (tails.get(key) ?? Promise.resolve()).then(async () => {
        let result: ApplyResult | null = null;
        try {
          result = await options.apply(key, change);
        } catch {
          result = null;
        }
        const left = (queued.get(key) ?? 1) - 1;
        queued.set(key, left);
        if (result === null) {
          options.onFailed(key);
        } else {
          const stored = result;
          options.onSettled(key, stored.found, left === 0);
          storedListeners.forEach((cb) => cb(key, stored));
        }
      });
      tails.set(key, tail);
    },

    failures: () => [],
    subscribeFailures: () => () => {},
    retry: () => Promise.resolve(),

    subscribeStored(cb) {
      storedListeners.add(cb);
      return () => {
        storedListeners.delete(cb);
      };
    },
  };
}
