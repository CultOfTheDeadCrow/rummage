import type { ApplyResult, Change } from '../data/types';

// Writes the counts to storage in the background (D-01): one promise chain per part, so rapid taps
// on one part are written in tap order while different parts write concurrently (RESEARCH
// Pattern 4). Plan 03-02 Task 2 adds the failure list and retry on top of this.

export interface WriteQueueOptions {
  /** Stores one change; null means the part or set no longer exists (counted as a failure). */
  apply(key: string, change: Change): Promise<ApplyResult | null>;
  /** A write succeeded. `idle` is true when nothing else is queued for the key. */
  onSettled(key: string, found: number, idle: boolean): void;
  /** A write failed: the screen must show the last stored value of `key` again. */
  onFailed(key: string): void;
}

export interface WriteQueue {
  enqueue(key: string, change: Change): void;
}

export function createWriteQueue(options: WriteQueueOptions): WriteQueue {
  const tails = new Map<string, Promise<void>>();
  const queued = new Map<string, number>();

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
        if (result === null) options.onFailed(key);
        else options.onSettled(key, result.found, left === 0);
      });
      tails.set(key, tail);
    },
  };
}
