import type { ApplyResult, Change } from '../data/types';

// Writes the counts to storage in the background (D-01): one promise chain per part, so rapid taps
// on one part are written in tap order while different parts write concurrently (RESEARCH
// Pattern 4). A write that fails puts the screen back on the stored count (D-02), drops the writes
// queued behind it for that part, and is kept in a failure list that one retry replays in order.
// Every entry of the list is resolved by itself (D-02): a replay that is stored removes its own entry,
// a new write of a part that is stored removes that part's entries that are not being replayed (the
// user redid the part by hand and the stored count is on screen), and nothing else removes one. So a
// failed count stays listed, and its banner stays, until that very change is stored.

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
   * Re-applies each failed change once, in order. An entry leaves the list only when its own replay
   * is stored (or when it no longer changes anything); a replay that fails again keeps it. Entries
   * that are already being replayed are skipped, so pressing retry again replays nothing twice.
   * Resolves when the replays this call started have finished.
   */
  retry(): Promise<void>;
  subscribeStored(cb: (key: string, result: ApplyResult) => void): () => void;
  /**
   * Resolves once nothing is queued or running for any key, writes enqueued while waiting included.
   * Never rejects: a failed write is settled (it is on the failure list), not an error here.
   */
  idle(): Promise<void>;
  /** True when nothing is queued or running for any key right now (checked synchronously). */
  isIdle(): boolean;
}

interface KeyState {
  tail: Promise<void>;
  /** Writes of this key that are queued or running. */
  queued: number;
  /** A write of this key failed: the ones queued behind it are recorded, not stored. */
  dropping: boolean;
}

/** One change on the failure list. `replaying` is set while a retry has its replay queued. */
interface Entry {
  id: number;
  key: string;
  change: Change;
  replaying: boolean;
}

function sameChange(a: Change, b: Change): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createWriteQueue(options: WriteQueueOptions): WriteQueue {
  const states = new Map<string, KeyState>();
  const storedListeners = new Set<(key: string, result: ApplyResult) => void>();
  const failureListeners = new Set<() => void>();
  let entries: Entry[] = [];
  let snapshot: FailedWrite[] = [];
  let nextId = 1;

  // The array returned by failures() is a useSyncExternalStore snapshot: it is replaced, and the
  // listeners are called, once per actual change of the list.
  function publish(): void {
    snapshot = entries.map((e) => ({ key: e.key, change: e.change }));
    failureListeners.forEach((cb) => cb());
  }

  function remove(keep: (e: Entry) => boolean): boolean {
    const rest = entries.filter(keep);
    if (rest.length === entries.length) return false;
    entries = rest;
    return true;
  }

  function busy(): boolean {
    return [...states.values()].some((s) => s.queued > 0);
  }

  /** `entryId` is set for a replay of a listed change, undefined for a new write. */
  function enqueue(key: string, change: Change, entryId?: number): Promise<void> {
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
        const own = entryId === undefined ? undefined : entries.find((e) => e.id === entryId);
        if (own) {
          // A replay that did not store keeps its own place on the list.
          own.replaying = false;
          if (!sameChange(own.change, change)) {
            own.change = change;
            publish();
          }
        } else {
          entries = [...entries, { id: nextId++, key, change, replaying: false }];
          publish();
        }
        options.onFailed(key);
      } else {
        const resolved =
          entryId === undefined
            ? remove((e) => e.key !== key || e.replaying)
            : remove((e) => e.id !== entryId);
        if (resolved) publish();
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

    failures: () => snapshot,

    subscribeFailures(cb) {
      failureListeners.add(cb);
      return () => {
        failureListeners.delete(cb);
      };
    },

    async retry() {
      const started: Promise<void>[] = [];
      const moot = new Set<number>();
      for (const entry of [...entries]) {
        if (entry.replaying) continue;
        const change = options.reapply ? options.reapply(entry.key, entry.change) : entry.change;
        if (change === null) {
          // Already applied (the part shows that count): nothing to write, the failure is moot.
          moot.add(entry.id);
          continue;
        }
        entry.replaying = true;
        started.push(enqueue(entry.key, change, entry.id));
      }
      if (moot.size > 0 && remove((e) => !moot.has(e.id))) publish();
      await Promise.all(started);
    },

    subscribeStored(cb) {
      storedListeners.add(cb);
      return () => {
        storedListeners.delete(cb);
      };
    },

    async idle() {
      // A tail never rejects (every write is inside a try/catch), so awaiting them is safe.
      while (busy()) {
        await Promise.all([...states.values()].map((s) => s.tail));
      }
    },

    isIdle: () => !busy(),
  };
}
