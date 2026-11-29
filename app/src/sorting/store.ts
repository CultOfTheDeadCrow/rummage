import type { Change, PileTotal, SetPartRecord } from '../data/types';

// The sorting screen's counts. They are not React state: a tap changes one number here and only the
// subscribers of that key (one tile) and of the totals (summary, rings, header) re-render (D-01,
// RESEARCH Pattern 3). Every method that changes a count applies it synchronously from the latest
// shown value, never from a React prop, so ten taps in one tick are ten steps.

/** The key of a part row inside a set. */
export function partKey(partNum: string, colorId: number): string {
  return `${partNum}|${colorId}`;
}

export interface SetTotals {
  required: number;
  found: number;
}

export interface SortingStore {
  /** Every part key, in the order the parts were given. */
  keys(): string[];
  /** The static part row. Throws for an unknown key. */
  part(key: string): SetPartRecord;
  /** The count the screen shows (optimistic, D-01). */
  getFound(key: string): number;
  /** The last count known to be stored. */
  getStored(key: string): number;
  isComplete(key: string): boolean;
  subscribeKey(key: string, cb: () => void): () => void;
  /** Notified on every count change; read the new totals through `totalsVersion()`. */
  subscribeTotals(cb: () => void): () => void;
  /** Changes on every count change, so it can be the snapshot of useSyncExternalStore. */
  totalsVersion(): number;
  setTotals(): SetTotals;
  pileTotals(): PileTotal[];
  pileTotal(familyId: string): PileTotal | null;
  /** Each of these shows the new count at once and returns the Change to write, or null. */
  step(key: string, delta: 1 | -1): Change | null;
  fill(key: string): Change | null;
  undo(key: string, delta: number): Change | null;
  /** A write succeeded: `stored` is the truth; shown follows it when nothing else is queued. */
  settle(key: string, stored: number, idle: boolean): void;
  /** A write failed: show the stored value again (D-02). */
  revert(key: string, stored: number): void;
}

interface Entry {
  part: SetPartRecord;
  shown: number;
  stored: number;
}

export function createSortingStore(parts: SetPartRecord[]): SortingStore {
  const entries = new Map<string, Entry>();
  const order: string[] = [];
  const piles = new Map<string, PileTotal>();
  const total: SetTotals = { required: 0, found: 0 };

  for (const part of parts) {
    const key = partKey(part.partNum, part.colorId);
    entries.set(key, { part, shown: part.found, stored: part.found });
    order.push(key);
    total.required += part.required;
    total.found += part.found;
    const pile = piles.get(part.familyId);
    if (pile) {
      pile.required += part.required;
      pile.found += part.found;
    } else {
      piles.set(part.familyId, {
        familyId: part.familyId,
        required: part.required,
        found: part.found,
      });
    }
  }

  const keyListeners = new Map<string, Set<() => void>>();
  const totalsListeners = new Set<() => void>();
  let version = 0;
  // Snapshots handed out by setTotals() and pileTotals(): rebuilt only after a count changed, so a
  // component reading them between changes always gets the same object.
  let totalsSnapshot: SetTotals | null = null;
  let pilesSnapshot: PileTotal[] | null = null;

  function entry(key: string): Entry {
    const e = entries.get(key);
    if (!e) throw new Error(`Unknown part key ${key}`);
    return e;
  }

  function show(key: string, e: Entry, next: number): void {
    if (next === e.shown) return;
    const delta = next - e.shown;
    e.shown = next;
    total.found += delta;
    const pile = piles.get(e.part.familyId);
    if (pile) pile.found += delta;
    version++;
    totalsSnapshot = null;
    pilesSnapshot = null;
    keyListeners.get(key)?.forEach((cb) => cb());
    totalsListeners.forEach((cb) => cb());
  }

  function clamp(e: Entry, value: number): number {
    return Math.max(0, Math.min(e.part.required, value));
  }

  return {
    keys: () => [...order],
    part: (key) => entry(key).part,
    getFound: (key) => entry(key).shown,
    getStored: (key) => entry(key).stored,
    isComplete: (key) => {
      const e = entry(key);
      return e.shown >= e.part.required;
    },

    subscribeKey(key, cb) {
      let set = keyListeners.get(key);
      if (!set) {
        set = new Set();
        keyListeners.set(key, set);
      }
      set.add(cb);
      return () => {
        set.delete(cb);
      };
    },

    subscribeTotals(cb) {
      totalsListeners.add(cb);
      return () => {
        totalsListeners.delete(cb);
      };
    },

    totalsVersion: () => version,

    setTotals() {
      if (!totalsSnapshot) totalsSnapshot = { ...total };
      return totalsSnapshot;
    },

    pileTotals() {
      if (!pilesSnapshot) {
        pilesSnapshot = [...piles.values()]
          .map((p) => ({ ...p }))
          .sort((a, b) => (a.familyId < b.familyId ? -1 : a.familyId > b.familyId ? 1 : 0));
      }
      return pilesSnapshot;
    },

    pileTotal(familyId) {
      const pile = piles.get(familyId);
      return pile ? { ...pile } : null;
    },

    step(key, delta) {
      const e = entry(key);
      const next = clamp(e, e.shown + delta);
      if (next === e.shown) return null;
      show(key, e, next);
      return { kind: 'step', delta };
    },

    fill(key) {
      const e = entry(key);
      if (e.shown >= e.part.required) return null;
      show(key, e, e.part.required);
      return { kind: 'fill' };
    },

    undo(key, delta) {
      const e = entry(key);
      const next = clamp(e, e.shown + delta);
      if (next === e.shown) return null;
      show(key, e, next);
      return { kind: 'undo', delta };
    },

    settle(key, stored, idle) {
      const e = entry(key);
      e.stored = stored;
      if (idle) show(key, e, stored);
    },

    revert(key, stored) {
      const e = entry(key);
      e.stored = stored;
      show(key, e, stored);
    },
  };
}
