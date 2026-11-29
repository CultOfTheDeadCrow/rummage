import type { ApplyResult, Change } from '../data/types';

// Writes the counts to storage in the background (D-01): one promise chain per part, so rapid taps
// on one part are written in tap order while different parts write concurrently (RESEARCH
// Pattern 4). A write that fails puts the screen back on the stored count (D-02), drops the writes
// queued behind it for that part, and is kept in a failure list that one retry replays in order.
// The list is resolved per part: a stored write of a part removes that part's entries only, never
// another part's, so a failed count stays listed (and its banner stays) until it is stored.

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
  /** A write failed (or was dropped): the screen must show the last stored value of `key` again. */
  onFailed(key: string): void;
  /**
   * Retry: show a failed change again (through the store) and return the Change to write, or null
   * when it no longer changes anything. Defaults to writing the change as it was.
   */
  reapply?(key: string, change: Change): Change | null;
}

export interface WriteQueue {
  enqueue(key: string, change: Change): void;
  /** The changes that were not stored, oldest first; a new array after every change of the list. */
  failures(): readonly FailedWrite[];
  subscribeFailures(cb: () => void): () => void;
  /**
   * Re-applies the failed changes once, in order. A part's entries leave the list when a write of
   * that part is stored; a write of another part never removes them. Resolves when every replayed
   * write has finished.
   */
  retry(): Promise<void>;
  subscribeStored(cb: (key: string, result: ApplyResult) => void): () => void;
}

interface KeyState {
  tail: Promise<void>;
  /** Writes of this key that are queued or running. */
  queued: number;
  /** A write of this key failed: the ones queued behind it are recorded, not stored. */
  dropping: boolean;
}

export function createWriteQueue(options: WriteQueueOptions): WriteQueue {
  const states = new Map<string, KeyState>();
  const storedListeners = new Set<(key: string, result: ApplyResult) => void>();
  const failureListeners = new Set<() => void>();
  let failed: FailedWrite[] = [];
  // Set by retry(): the list on screen is from before the retry, so the first new failure starts a
  // fresh list instead of adding to it.
  let replaced = false;

  function setFailures(next: FailedWrite[]): void {
    failed = next;
    failureListeners.forEach((cb) => cb());
  }

  function recordFailure(key: string, change: Change): void {
    const base = replaced ? [] : failed;
    replaced = false;
    setFailures([...base, { key, change }]);
  }

  function enqueue(key: string, change: Change): Promise<void> {
    let state = states.get(key);
    if (!state) {
      state = { tail: Promise.resolve(), queued: 0, dropping: false };
      states.set(key, state);
    }
    const s = state;
    s.queued++;
    s.tail = s.tail.then(async () => {
      let result: ApplyResult | null = null;
      if (!s.dropping) {
        try {
          result = await options.apply(key, change);
        } catch (e) {
          console.warn('Could not store a count:', e);
          result = null;
        }
      }
      s.queued--;
      const idle = s.queued === 0;
      if (result === null) {
        s.dropping = true;
        recordFailure(key, change);
        options.onFailed(key);
      } else {
        replaced = false;
        // Only this part's entries are resolved; another part's failure stays listed.
        const rest = failed.filter((f) => f.key !== key);
        if (rest.length !== failed.length) setFailures(rest);
        const stored = result;
        options.onSettled(key, stored.found, idle);
        storedListeners.forEach((cb) => cb(key, stored));
      }
      if (idle) s.dropping = false;
    });
    return s.tail;
  }

  return {
    enqueue(key, change) {
      void enqueue(key, change);
    },

    failures: () => failed,

    subscribeFailures(cb) {
      failureListeners.add(cb);
      return () => {
        failureListeners.delete(cb);
      };
    },

    async retry() {
      const items = failed;
      if (items.length === 0) return;
      replaced = true;
      const pending: Promise<void>[] = [];
      for (const item of items) {
        const change = options.reapply ? options.reapply(item.key, item.change) : item.change;
        if (change) pending.push(enqueue(item.key, change));
      }
      if (pending.length === 0) {
        // Nothing left to replay (every change is already applied): the failure is moot.
        replaced = false;
        setFailures([]);
        return;
      }
      await Promise.all(pending);
    },

    subscribeStored(cb) {
      storedListeners.add(cb);
      return () => {
        storedListeners.delete(cb);
      };
    },
  };
}
