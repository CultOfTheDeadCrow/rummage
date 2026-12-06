import type { Change, PileTotal, SetPartRecord } from '../data/types';
import { sorting } from '../theme/tokens';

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
  /** `entryId` is the history entry being undone; storage deletes it with the count change. */
  undo(key: string, delta: number, entryId: number): Change | null;
  /** A write succeeded: `stored` is the truth; shown follows it when nothing else is queued. */
  settle(key: string, stored: number, idle: boolean): void;
  /** A write failed: show the stored value again (D-02). */
  revert(key: string, stored: number): void;
  /**
   * A sync merge stored `found` for this part (D-14). With no tap waiting (the shown count is the
   * stored one) the new count is shown at once, through the same path as a tap, so totals, piles and
   * a completed part's pending move follow. With a tap waiting nothing changes here: the database
   * already holds the merged count, and that tap's own settle shows the merged count plus its delta,
   * so a count the user just tapped never jumps back. An unknown key is ignored.
   */
  applyRemote(key: string, found: number): void;

  // Placement (D-08, D-09): which section each part of the open pile sits in. A part whose
  // completion changed stays where it is until a flush, so nothing moves under the finger.

  /** The pile on screen. Moves waiting in the previous pile are applied first. */
  setActivePile(familyId: string | null): void;
  /** Keys whose wanted section (Found when complete, else open) differs from the placed one. */
  pendingKeys(): ReadonlySet<string>;
  /** True while a pending part fades out before it moves (never under reduced motion). */
  isLeaving(key: string): boolean;
  /** Changes on every move; the snapshot of useSyncExternalStore for the grid's rows. */
  structureVersion(): number;
  subscribeStructure(cb: () => void): () => void;
  /** Applies every pending move at once, without the fade. */
  flushPending(): void;
  setReducedMotion(on: boolean): void;
  /**
   * Cancels the timers. A late write result (settle, revert) no longer starts one. The store stays
   * usable: setActivePile() or setReducedMotion() make it live again, and the screen calls both on
   * every mount, which covers the StrictMode remount.
   */
  dispose(): void;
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

  // Placement model. `placed` is the section a key is drawn in; it follows the wanted section only
  // at a flush. Keys outside the active pile are not drawn, so they are placed at once.
  const placed = new Map<string, boolean>(); // true: the Found section
  for (const [key, e] of entries) placed.set(key, e.shown >= e.part.required);
  const pending = new Set<string>();
  let pendingSnapshot: ReadonlySet<string> | null = null;
  const leaving = new Set<string>();
  let activePile: string | null = null;
  let reducedMotion = false;
  // Set by dispose() so a write still in flight cannot arm a timer on a store whose visit has ended;
  // setActivePile() and setReducedMotion() clear it.
  let disposed = false;
  let moveTimer: ReturnType<typeof setTimeout> | null = null;
  let fadeTimer: ReturnType<typeof setTimeout> | null = null;
  let structure = 0;
  const structureListeners = new Set<() => void>();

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
    place(key, e);
    keyListeners.get(key)?.forEach((cb) => cb());
    totalsListeners.forEach((cb) => cb());
  }

  function notifyKey(key: string): void {
    keyListeners.get(key)?.forEach((cb) => cb());
  }

  // Keeps `pending` in step with one key's completion. A key outside the active pile moves at once;
  // a key inside it waits for the flush. With nothing pending the move timer is not needed.
  function place(key: string, e: Entry): void {
    const wanted = e.shown >= e.part.required;
    if (e.part.familyId !== activePile) {
      placed.set(key, wanted);
      if (pending.delete(key)) pendingSnapshot = null;
      return;
    }
    const waiting = wanted !== placed.get(key);
    if (waiting === pending.has(key)) return;
    if (waiting) {
      pending.add(key);
    } else {
      pending.delete(key);
      // A part that stops waiting stops fading at once and stays at full opacity (show notifies the
      // key right after, so its tile redraws).
      leaving.delete(key);
    }
    pendingSnapshot = null;
    if (pending.size === 0) {
      stopLeaving();
      clearTimers();
    }
  }

  function clearTimers(): void {
    if (moveTimer !== null) clearTimeout(moveTimer);
    if (fadeTimer !== null) clearTimeout(fadeTimer);
    moveTimer = null;
    fadeTimer = null;
  }

  function stopLeaving(): void {
    if (fadeTimer !== null) clearTimeout(fadeTimer);
    fadeTimer = null;
    const keys = [...leaving];
    leaving.clear();
    keys.forEach(notifyKey);
  }

  function flush(): void {
    clearTimers();
    const wasLeaving = [...leaving];
    leaving.clear();
    if (pending.size > 0) {
      for (const key of pending) placed.set(key, !placed.get(key));
      pending.clear();
      pendingSnapshot = null;
      structure++;
      structureListeners.forEach((cb) => cb());
    }
    wasLeaving.forEach(notifyKey);
  }

  // 1,000 ms after the last tap in the pile the pending parts start to move: they fade for
  // sorting.fadeMs and then change section, or change section at once under reduced motion.
  function armMoveTimer(): void {
    moveTimer = setTimeout(() => {
      moveTimer = null;
      if (reducedMotion) {
        flush();
        return;
      }
      const keys = [...pending];
      keys.forEach((key) => leaving.add(key));
      keys.forEach(notifyKey);
      fadeTimer = setTimeout(flush, sorting.fadeMs);
    }, sorting.completeMoveDelayMs);
  }

  // A tap in the pile: the pause starts over.
  function restartMoveTimer(): void {
    stopLeaving();
    clearTimers();
    if (pending.size === 0) return;
    armMoveTimer();
  }

  // A background write result (settle, revert) may leave a part waiting to move. It starts the pause
  // when none is running, but never postpones one the user's taps scheduled. A part that becomes
  // pending during a fade joins the flush at the end of that fade without a fade of its own. A
  // disposed store arms nothing.
  function startMoveTimerIfIdle(key: string): void {
    if (disposed) return;
    if (entry(key).part.familyId !== activePile) return;
    if (pending.size === 0 || moveTimer !== null || fadeTimer !== null) return;
    armMoveTimer();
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
      if (e.part.familyId === activePile) restartMoveTimer();
      return { kind: 'step', delta };
    },

    fill(key) {
      const e = entry(key);
      if (e.shown >= e.part.required) return null;
      show(key, e, e.part.required);
      if (e.part.familyId === activePile) restartMoveTimer();
      return { kind: 'fill' };
    },

    undo(key, delta, entryId) {
      const e = entry(key);
      const next = clamp(e, e.shown + delta);
      if (next === e.shown) return null;
      show(key, e, next);
      if (e.part.familyId === activePile) restartMoveTimer();
      return { kind: 'undo', delta, entryId };
    },

    settle(key, stored, idle) {
      const e = entry(key);
      e.stored = stored;
      if (idle) show(key, e, stored);
      startMoveTimerIfIdle(key);
    },

    revert(key, stored) {
      const e = entry(key);
      e.stored = stored;
      show(key, e, stored);
      startMoveTimerIfIdle(key);
    },

    applyRemote(key, found) {
      const e = entries.get(key);
      if (!e || e.shown !== e.stored) return;
      const next = clamp(e, found);
      e.stored = next;
      show(key, e, next);
      startMoveTimerIfIdle(key);
    },

    setActivePile(familyId) {
      // Before the same-pile early return: the StrictMode remount calls this with the same pile.
      disposed = false;
      if (familyId === activePile) return;
      flush();
      activePile = familyId;
    },

    pendingKeys() {
      if (!pendingSnapshot) pendingSnapshot = new Set(pending);
      return pendingSnapshot;
    },

    isLeaving: (key) => leaving.has(key),
    structureVersion: () => structure,

    subscribeStructure(cb) {
      structureListeners.add(cb);
      return () => {
        structureListeners.delete(cb);
      };
    },

    flushPending: flush,

    setReducedMotion(on) {
      disposed = false;
      reducedMotion = on;
    },

    dispose() {
      disposed = true;
      stopLeaving();
      clearTimers();
    },
  };
}
