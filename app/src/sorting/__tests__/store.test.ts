import { nextCount } from '../../data/changes';
import type { ApplyResult, Change, SetPartRecord } from '../../data/types';
import { createSorting } from '../createSorting';
import { createSortingStore, partKey } from '../store';

function part(
  partNum: string,
  required: number,
  familyId = 'reds',
  found = 0,
  colorId = 1,
): SetPartRecord {
  return {
    setNum: 'T-1',
    partNum,
    colorId,
    required,
    found,
    name: `Part ${partNum}`,
    colorName: 'Red',
    colorHex: 'C91A09',
    isTrans: false,
    familyId,
    categoryId: 1,
    elementId: null,
    sizeKey: null,
    imgUrl: null,
  };
}

const A = partKey('A', 1);
const B = partKey('B', 1);

// A fake of progress.applyChange over a map of stored counts. `failing` keys reject like a failed
// write; `calls` records what reached storage, in order.
function fakeStorage(parts: SetPartRecord[]) {
  const stored = new Map(parts.map((p) => [partKey(p.partNum, p.colorId), p.found]));
  const failing = new Set<string>();
  const calls: { key: string; change: Change; found: number | null }[] = [];
  const apply = jest.fn(async (p: SetPartRecord, change: Change): Promise<ApplyResult | null> => {
    const key = partKey(p.partNum, p.colorId);
    if (failing.has(key)) {
      calls.push({ key, change, found: null });
      throw new Error('disk full');
    }
    const to = nextCount(change, stored.get(key) ?? 0, p.required);
    stored.set(key, to);
    calls.push({ key, change, found: to });
    return { found: to, entry: null };
  });
  return { apply, stored, failing, calls };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup() {
  const parts = [part('A', 12), part('B', 5)];
  const storage = fakeStorage(parts);
  const sorting = createSorting(parts, storage.apply);
  return { ...storage, ...sorting };
}

describe('SortingStore', () => {
  it('shows ten + taps in one tick at once and writes them in tap order', async () => {
    const { store, actions, calls } = setup();
    for (let i = 0; i < 10; i++) actions.step(A, 1);

    expect(store.getFound(A)).toBe(10);
    await flush();

    expect(calls.map((c) => c.found)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(calls.every((c) => c.change.kind === 'step')).toBe(true);
    expect(store.getFound(A)).toBe(10);
    expect(store.getStored(A)).toBe(10);
  });

  it('returns null for + at required and − at 0', () => {
    const store = createSortingStore([part('A', 2, 'reds', 2), part('B', 2)]);
    expect(store.step(A, 1)).toBeNull();
    expect(store.step(B, -1)).toBeNull();
    expect(store.getFound(A)).toBe(2);
    expect(store.getFound(B)).toBe(0);
  });

  it('undo returns a change carrying the entry id, and null when it changes nothing (D-16)', () => {
    const store = createSortingStore([part('A', 12, 'reds', 3), part('B', 5)]);
    expect(store.undo(A, -1, 41)).toEqual({ kind: 'undo', delta: -1, entryId: 41 });
    expect(store.getFound(A)).toBe(2);
    expect(store.undo(B, -1, 42)).toBeNull(); // clamped at 0: nothing to undo
    expect(store.getFound(B)).toBe(0);
  });

  it('actions.undo queues the entry id to storage (D-16)', async () => {
    const { actions, calls } = setup();
    actions.step(A, 1);
    actions.undo(A, -1, 7);
    await flush();
    expect(calls.map((c) => c.change)).toEqual([
      { kind: 'step', delta: 1 },
      { kind: 'undo', delta: -1, entryId: 7 },
    ]);
  });

  it('fills to required and never resets', () => {
    const store = createSortingStore([part('A', 12, 'reds', 3)]);
    expect(store.fill(A)).toEqual({ kind: 'fill' });
    expect(store.getFound(A)).toBe(12);
    expect(store.fill(A)).toBeNull();
    expect(store.getFound(A)).toBe(12);
  });

  it('notifies the tapped key and the totals, never another key', () => {
    const store = createSortingStore([part('A', 12), part('B', 5)]);
    const onA = jest.fn();
    const onB = jest.fn();
    const onTotals = jest.fn();
    store.subscribeKey(A, onA);
    store.subscribeKey(B, onB);
    store.subscribeTotals(onTotals);

    store.step(A, 1);

    expect(onA).toHaveBeenCalledTimes(1);
    expect(onTotals).toHaveBeenCalledTimes(1);
    expect(onB).not.toHaveBeenCalled();
  });

  it('keeps the set and pile totals in step without a rescan', () => {
    const store = createSortingStore([
      part('A', 12, 'reds'),
      part('B', 5, 'blues', 1),
      part('C', 3, 'reds', 0, 2),
    ]);
    expect(store.setTotals()).toEqual({ required: 20, found: 1 });
    const before = store.setTotals();
    expect(store.setTotals()).toBe(before);

    store.step(A, 1);
    store.step(A, 1);

    expect(store.setTotals()).toEqual({ required: 20, found: 3 });
    expect(store.pileTotal('reds')).toEqual({ familyId: 'reds', required: 15, found: 2 });
    expect(store.pileTotals().map((p) => p.familyId)).toEqual(['blues', 'reds']);
  });

  it('settle with a different stored value shows it when nothing else is queued', () => {
    const store = createSortingStore([part('A', 12)]);
    store.step(A, 1);
    store.settle(A, 3, true);
    expect(store.getFound(A)).toBe(3);
    expect(store.getStored(A)).toBe(3);
  });

  it('settle keeps the shown count while more writes are queued', () => {
    const store = createSortingStore([part('A', 12)]);
    store.step(A, 1);
    store.step(A, 1);
    store.settle(A, 1, false);
    expect(store.getFound(A)).toBe(2);
    expect(store.getStored(A)).toBe(1);
  });
});

describe('applyRemote (a sync merge, D-14)', () => {
  it('shows the merged count on an idle key and keeps totals and piles in step', () => {
    const store = createSortingStore([part('A', 12, 'reds', 2), part('B', 5, 'blues', 1)]);
    const onA = jest.fn();
    const onB = jest.fn();
    const onTotals = jest.fn();
    store.subscribeKey(A, onA);
    store.subscribeKey(B, onB);
    store.subscribeTotals(onTotals);

    store.applyRemote(A, 7);

    expect(store.getFound(A)).toBe(7);
    expect(store.getStored(A)).toBe(7);
    expect(store.setTotals()).toEqual({ required: 17, found: 8 });
    expect(store.pileTotal('reds')).toEqual({ familyId: 'reds', required: 12, found: 7 });
    expect(onA).toHaveBeenCalledTimes(1);
    expect(onTotals).toHaveBeenCalledTimes(1);
    expect(onB).not.toHaveBeenCalled();
  });

  it('clamps to 0..required and ignores an unknown key', () => {
    const store = createSortingStore([part('A', 12, 'reds', 2)]);
    store.applyRemote(A, 40);
    expect(store.getFound(A)).toBe(12);
    store.applyRemote(A, -3);
    expect(store.getFound(A)).toBe(0);
    expect(() => store.applyRemote(partKey('ZZ', 9), 3)).not.toThrow();
    expect(store.setTotals()).toEqual({ required: 12, found: 0 });
  });

  it('changes nothing on a key with a tap waiting, and the tap settles on the merged count plus its delta', async () => {
    // The merge stored 5 for A; the user's + was queued on top of it, so storage answers 6.
    const parts = [part('A', 12), part('B', 5)];
    const storage = fakeStorage(parts);
    storage.stored.set(A, 5);
    const { store, actions } = createSorting(parts, storage.apply);

    actions.step(A, 1);
    expect(store.getFound(A)).toBe(1);
    store.applyRemote(A, 5);
    expect(store.getFound(A)).toBe(1); // never jumps back or sideways under the finger
    expect(store.getStored(A)).toBe(0);

    await flush();
    expect(store.getFound(A)).toBe(6);
    expect(store.getStored(A)).toBe(6);
  });

  it('shows a remote lower count only when no tap is waiting', () => {
    const store = createSortingStore([part('A', 12, 'reds', 4)]);
    store.step(A, 1); // shown 5, stored 4: a write is on its way
    store.applyRemote(A, 1);
    expect(store.getFound(A)).toBe(5);
    store.settle(A, 5, true);
    store.applyRemote(A, 1);
    expect(store.getFound(A)).toBe(1);
  });

  describe('placement', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    function pileStore() {
      const store = createSortingStore([
        part('A', 2, 'reds', 1),
        part('B', 5, 'reds', 5),
        part('C', 1, 'blues'),
      ]);
      store.setActivePile('reds');
      return store;
    }
    const pending = (store: ReturnType<typeof createSortingStore>) =>
      [...store.pendingKeys()].sort();

    it('marks a part the merge completes as pending, and moves it only after the move delay', () => {
      const store = pileStore();
      const onStructure = jest.fn();
      store.subscribeStructure(onStructure);

      store.applyRemote(A, 2);
      expect(pending(store)).toEqual([A]);
      expect(onStructure).not.toHaveBeenCalled(); // nothing moves under a finger

      jest.advanceTimersByTime(1000 + 150);
      expect(pending(store)).toEqual([]);
      expect(onStructure).toHaveBeenCalledTimes(1);
    });

    it('marks a part the merge un-completes as pending too', () => {
      const store = pileStore();
      store.applyRemote(B, 2);
      expect(pending(store)).toEqual([B]);
      jest.advanceTimersByTime(1000 + 150);
      expect(pending(store)).toEqual([]);
    });

    it('moves a completed part of another pile at once, without a pending move', () => {
      const store = pileStore();
      store.applyRemote(partKey('C', 1), 1);
      expect(pending(store)).toEqual([]);
      expect(store.getFound(partKey('C', 1))).toBe(1);
    });
  });
});

describe('write queue failure and retry', () => {
  it('reverts a failed key, drops its later writes, records them in order, other keys keep writing', async () => {
    const { store, actions, queue, failing, calls } = setup();
    const onFailures = jest.fn();
    queue.subscribeFailures(onFailures);

    actions.step(A, 1);
    await flush();
    expect(store.getStored(A)).toBe(1);

    failing.add(A);
    actions.step(A, 1);
    actions.step(A, 1);
    actions.fill(A);
    expect(store.getFound(A)).toBe(12);
    await flush();

    expect(store.getFound(A)).toBe(1);
    expect(queue.failures()).toEqual([
      { key: A, change: { kind: 'step', delta: 1 } },
      { key: A, change: { kind: 'step', delta: 1 } },
      { key: A, change: { kind: 'fill' } },
    ]);
    expect(calls.filter((c) => c.key === A)).toHaveLength(2); // the dropped writes never ran
    expect(onFailures).toHaveBeenCalled();

    actions.step(B, 1);
    await flush();
    expect(store.getStored(B)).toBe(1);
    expect(calls.some((c) => c.key === B)).toBe(true);
  });

  it('retry replays the failures once, in order, and clears them on success', async () => {
    const { store, actions, queue, failing, calls } = setup();
    failing.add(A);
    actions.step(A, 1);
    actions.step(A, 1);
    await flush();
    expect(queue.failures()).toHaveLength(2);
    expect(store.getFound(A)).toBe(0);

    failing.delete(A);
    const retried = queue.retry();
    expect(store.getFound(A)).toBe(2); // shown again at once, through the store
    await retried;
    await flush();

    expect(queue.failures()).toEqual([]);
    expect(store.getFound(A)).toBe(2);
    expect(store.getStored(A)).toBe(2);
    expect(calls.filter((c) => c.key === A && c.found !== null).map((c) => c.found)).toEqual([
      1, 2,
    ]);
  });

  it('a second failure keeps the failures and the stored count on screen', async () => {
    const { store, actions, queue, failing } = setup();
    failing.add(A);
    actions.step(A, 1);
    await flush();

    await queue.retry();
    await flush();

    expect(queue.failures()).toEqual([{ key: A, change: { kind: 'step', delta: 1 } }]);
    expect(store.getFound(A)).toBe(0);
  });

  it('a success of another part keeps the failure and its banner', async () => {
    const { store, actions, queue, failing } = setup();
    failing.add(A);
    actions.step(A, 1);
    await flush();
    expect(queue.failures()).toHaveLength(1);

    const onFailures = jest.fn();
    queue.subscribeFailures(onFailures);
    actions.step(B, 1);
    await flush();

    expect(store.getStored(B)).toBe(1);
    expect(queue.failures()).toEqual([{ key: A, change: { kind: 'step', delta: 1 } }]);
    expect(store.getFound(A)).toBe(0);
    expect(onFailures).not.toHaveBeenCalled();
  });

  it("a later success of the same part resolves that part's failures only", async () => {
    const { actions, queue, failing } = setup();
    failing.add(A);
    failing.add(B);
    actions.step(A, 1);
    actions.step(B, 1);
    await flush();
    expect(queue.failures()).toHaveLength(2);

    failing.delete(A);
    actions.step(A, 1);
    await flush();

    expect(queue.failures()).toEqual([{ key: B, change: { kind: 'step', delta: 1 } }]);
  });

  describe('retry resolves each failed change by its own replay', () => {
    const STEP = { kind: 'step', delta: 1 } as const;

    // Like setup(), with optional gates that hold the storage of one key until released.
    function gatedSetup(requiredA = 12) {
      const parts = [part('A', requiredA), part('B', 5)];
      const storage = fakeStorage(parts);
      const gates = new Map<string, Promise<void>>();
      const apply = (p: SetPartRecord, change: Change) => {
        const gate = gates.get(partKey(p.partNum, p.colorId));
        return gate ? gate.then(() => storage.apply(p, change)) : storage.apply(p, change);
      };
      const sorting = createSorting(parts, apply);
      return { ...storage, ...sorting, gates };
    }

    function deferred() {
      let release!: () => void;
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { promise, release };
    }

    it("a retry keeps a part's second failure when another part's replay succeeds", async () => {
      const { store, actions, queue, failing } = setup();
      failing.add(A);
      failing.add(B);
      actions.step(A, 1);
      actions.step(B, 1);
      await flush();
      expect(queue.failures()).toHaveLength(2);

      failing.delete(B);
      await queue.retry();
      await flush();

      expect(queue.failures()).toEqual([{ key: A, change: STEP }]);
      expect(store.getStored(B)).toBe(1);
      expect(store.getFound(A)).toBe(0);
    });

    it("a retry keeps another part's failure when a replay fails", async () => {
      const { store, actions, queue, failing, gates } = gatedSetup();
      failing.add(A);
      failing.add(B);
      actions.step(A, 1);
      actions.step(B, 1);
      await flush();

      failing.delete(A); // B keeps failing
      const gate = deferred();
      gates.set(A, gate.promise); // B's replay settles before A's
      const retried = queue.retry();
      await flush();
      expect(queue.failures()).toEqual([
        { key: A, change: STEP },
        { key: B, change: STEP },
      ]); // B's replay failed again, A's is still running: both stay listed

      gate.release();
      await retried;
      await flush();

      expect(queue.failures()).toEqual([{ key: B, change: STEP }]);
      expect(store.getStored(A)).toBe(1);
      expect(store.getFound(B)).toBe(0);
    });

    it('pressing retry twice replays each failed change once', async () => {
      const { store, actions, queue, failing, calls } = setup();
      failing.add(A);
      actions.step(A, 1);
      actions.step(A, 1);
      await flush();
      expect(queue.failures()).toHaveLength(2);

      failing.delete(A);
      await Promise.all([queue.retry(), queue.retry()]);
      await flush();

      expect(calls.filter((c) => c.key === A && c.found !== null)).toHaveLength(2);
      expect(store.getStored(A)).toBe(2);
      expect(store.getFound(A)).toBe(2);
      expect(queue.failures()).toEqual([]);
    });

    it('a retry drops a change that no longer changes anything and keeps the rest', async () => {
      const { store, actions, queue, failing, calls } = gatedSetup(1);
      failing.add(A);
      failing.add(B);
      actions.step(A, 1);
      await flush();
      actions.step(A, 1); // A shows 0 again, so this one is a real change too
      actions.step(B, 1);
      await flush();
      expect(queue.failures()).toHaveLength(3);

      failing.delete(A);
      failing.delete(B);
      await queue.retry();
      await flush();

      // A needs 1: its first replay fills it, the second no longer changes anything.
      expect(calls.filter((c) => c.key === A && c.found !== null)).toHaveLength(1);
      expect(store.getStored(A)).toBe(1);
      expect(store.getStored(B)).toBe(1);
      expect(queue.failures()).toEqual([]);
    });

    it('keeps a replay dropped behind a failed replay of the same part, in order after it', async () => {
      const { store, actions, queue, failing } = setup();
      failing.add(A);
      actions.step(A, 1);
      actions.step(A, 1);
      await flush();

      await queue.retry(); // A keeps failing
      await flush();

      expect(queue.failures()).toEqual([
        { key: A, change: STEP },
        { key: A, change: STEP },
      ]);
      expect(store.getFound(A)).toBe(0);
    });

    it('lists a new tap dropped behind a failing replay after the existing entry', async () => {
      const { store, actions, queue, failing, gates } = gatedSetup();
      failing.add(A);
      actions.step(A, 1);
      await flush();

      const gate = deferred();
      gates.set(A, gate.promise);
      const retried = queue.retry();
      actions.step(A, 1); // queued behind the running replay
      expect(store.getFound(A)).toBe(2);
      gate.release();
      await retried;
      await flush();

      expect(queue.failures()).toEqual([
        { key: A, change: STEP },
        { key: A, change: STEP },
      ]);
      expect(store.getFound(A)).toBe(0);
    });

    it('an empty failure list means no banner and a retry replays nothing', async () => {
      const { actions, queue, calls } = setup();
      actions.step(B, 1);
      await flush();
      const before = calls.length;

      await queue.retry();
      await flush();

      expect(queue.failures()).toEqual([]);
      expect(calls).toHaveLength(before);
    });
  });

  it('tells stored-write subscribers what was stored', async () => {
    const { actions, queue } = setup();
    const onStored = jest.fn();
    queue.subscribeStored(onStored);
    actions.step(B, 1);
    await flush();
    expect(onStored).toHaveBeenCalledWith(B, { found: 1, entry: null });
  });
});

describe('placement and the move timer', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const FADE = 150;
  const PAUSE = 1000;
  const D = partKey('D', 1);

  // A (1 of 2) and B (0 of 5) in reds, D (3 of 3, already found) in reds, C in blues.
  function pileStore() {
    const store = createSortingStore([
      part('A', 2, 'reds', 1),
      part('B', 5, 'reds'),
      part('C', 1, 'blues'),
      part('D', 3, 'reds', 3),
    ]);
    store.setActivePile('reds');
    const onStructure = jest.fn();
    store.subscribeStructure(onStructure);
    return { store, onStructure };
  }

  const C = partKey('C', 1);
  const pending = (store: ReturnType<typeof createSortingStore>) => [...store.pendingKeys()].sort();

  it('keeps a completed part pending for 999 ms, fades it at 1,000 ms and places it after the fade', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    expect(pending(store)).toEqual([A]);

    jest.advanceTimersByTime(PAUSE - 1);
    expect(pending(store)).toEqual([A]);
    expect(store.isLeaving(A)).toBe(false);

    jest.advanceTimersByTime(1);
    expect(store.isLeaving(A)).toBe(true);
    expect(pending(store)).toEqual([A]);
    expect(onStructure).not.toHaveBeenCalled();

    jest.advanceTimersByTime(FADE);
    expect(pending(store)).toEqual([]);
    expect(store.isLeaving(A)).toBe(false);
    expect(onStructure).toHaveBeenCalledTimes(1);
    expect(store.structureVersion()).toBe(1);
  });

  it('restarts the timer when another tile of the pile is tapped: A moves 1,000 ms after the last tap', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    jest.advanceTimersByTime(600);
    store.step(B, 1);

    jest.advanceTimersByTime(900); // t = 1,500
    expect(pending(store)).toEqual([A]);
    expect(store.isLeaving(A)).toBe(false);

    jest.advanceTimersByTime(100); // t = 1,600
    expect(store.isLeaving(A)).toBe(true);
    jest.advanceTimersByTime(FADE);
    expect(pending(store)).toEqual([]);
    expect(onStructure).toHaveBeenCalledTimes(1);
  });

  it('leaves A open with nothing pending and no structure change after a − within the pause', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    store.step(A, -1);
    expect(pending(store)).toEqual([]);

    jest.advanceTimersByTime(5000);
    expect(onStructure).not.toHaveBeenCalled();
    expect(store.structureVersion()).toBe(0);
  });

  it('moves parts completed within one pause together in one flush', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    jest.advanceTimersByTime(300);
    store.fill(B);
    expect(pending(store)).toEqual([A, B]);

    jest.advanceTimersByTime(PAUSE + FADE);
    expect(pending(store)).toEqual([]);
    expect(onStructure).toHaveBeenCalledTimes(1);
  });

  it('keeps a found part pending when it is taken below its count, and moves it back at the flush', () => {
    const { store, onStructure } = pileStore();
    store.step(D, -1);
    expect(pending(store)).toEqual([D]);
    expect(onStructure).not.toHaveBeenCalled();

    jest.advanceTimersByTime(PAUSE + FADE);
    expect(pending(store)).toEqual([]);
    expect(onStructure).toHaveBeenCalledTimes(1);
  });

  it('a revert that brings a moved part below required starts the move timer', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    jest.advanceTimersByTime(PAUSE + FADE);
    expect(pending(store)).toEqual([]); // A now sits in Found
    onStructure.mockClear();

    store.revert(A, 0);
    expect(pending(store)).toEqual([A]);
    expect(onStructure).not.toHaveBeenCalled();

    jest.advanceTimersByTime(PAUSE - 1);
    expect(pending(store)).toEqual([A]);
    expect(onStructure).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1 + FADE);
    expect(onStructure).toHaveBeenCalledTimes(1);
    expect(pending(store)).toEqual([]);
  });

  it('a settle that brings a placed part below required starts the move timer', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    jest.advanceTimersByTime(PAUSE + FADE);
    onStructure.mockClear();

    store.settle(A, 1, true);
    expect(pending(store)).toEqual([A]);

    jest.advanceTimersByTime(PAUSE - 1);
    expect(onStructure).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1 + FADE);
    expect(onStructure).toHaveBeenCalledTimes(1);
    expect(pending(store)).toEqual([]);
  });

  it('a background settle never postpones a running move timer', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    jest.advanceTimersByTime(600);
    store.settle(A, 2, true); // the write of the tap lands: same count, nothing changes

    jest.advanceTimersByTime(PAUSE - 600 - 1);
    expect(store.isLeaving(A)).toBe(false);
    jest.advanceTimersByTime(1);
    expect(store.isLeaving(A)).toBe(true);
    jest.advanceTimersByTime(FADE);
    expect(onStructure).toHaveBeenCalledTimes(1);
    expect(pending(store)).toEqual([]);
  });

  it('a part that stops waiting during the fade stops fading', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    store.fill(B);
    jest.advanceTimersByTime(PAUSE);
    expect(store.isLeaving(A)).toBe(true);
    expect(store.isLeaving(B)).toBe(true);
    const onA = jest.fn();
    store.subscribeKey(A, onA);

    store.revert(A, 1); // A is back at 1 of 2: it no longer waits to move
    expect(store.isLeaving(A)).toBe(false);
    expect(onA).toHaveBeenCalled();
    expect(store.isLeaving(B)).toBe(true);

    jest.advanceTimersByTime(FADE);
    expect(pending(store)).toEqual([]);
    expect(store.isLeaving(B)).toBe(false);
    expect(onStructure).toHaveBeenCalledTimes(1);
    expect(store.isComplete(A)).toBe(false);
  });

  it('flushPending moves every pending key at once, without the fade, and nothing fires later', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    store.fill(B);
    store.flushPending();

    expect(pending(store)).toEqual([]);
    expect(store.isLeaving(A)).toBe(false);
    expect(onStructure).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(5000);
    expect(onStructure).toHaveBeenCalledTimes(1);
  });

  it('flushPending with nothing pending changes nothing', () => {
    const { store, onStructure } = pileStore();
    store.flushPending();
    expect(onStructure).not.toHaveBeenCalled();
    expect(store.structureVersion()).toBe(0);
  });

  it('dispose cancels the timer', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    store.dispose();

    jest.advanceTimersByTime(5000);
    expect(onStructure).not.toHaveBeenCalled();
    expect(store.isLeaving(A)).toBe(false);
  });

  it('a late settle after dispose arms no timer (WR-01)', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    store.dispose();

    store.settle(A, 2, true);
    expect(jest.getTimerCount()).toBe(0);

    jest.advanceTimersByTime(5000);
    expect(onStructure).not.toHaveBeenCalled();
    expect(store.isLeaving(A)).toBe(false);
    expect(pending(store)).toEqual([A]);
  });

  it('a late revert after dispose arms no timer (WR-01)', () => {
    const { store, onStructure } = pileStore();
    store.step(B, 1);
    store.step(A, 1);
    store.dispose();

    store.revert(B, 0);
    expect(store.getFound(B)).toBe(0);
    expect(jest.getTimerCount()).toBe(0);

    jest.advanceTimersByTime(5000);
    expect(onStructure).not.toHaveBeenCalled();
    expect(store.isLeaving(A)).toBe(false);
  });

  // The screen calls setReducedMotion and setActivePile on every mount, which is how the store comes
  // back to life after the StrictMode dispose. These two guard that and pass before the fix too.
  it('a background settle arms the timer again after setReducedMotion revives the store', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    store.dispose();
    store.setReducedMotion(false);

    store.settle(A, 2, true);
    jest.advanceTimersByTime(PAUSE + FADE);
    expect(onStructure).toHaveBeenCalledTimes(1);
    expect(pending(store)).toEqual([]);
  });

  it('a background settle arms the timer again after setActivePile with the same pile', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    store.dispose();
    store.setActivePile('reds');

    store.settle(A, 2, true);
    jest.advanceTimersByTime(PAUSE + FADE);
    expect(onStructure).toHaveBeenCalledTimes(1);
    expect(pending(store)).toEqual([]);
  });

  it('moves at 1,000 ms with no leaving phase under reduced motion', () => {
    const { store, onStructure } = pileStore();
    store.setReducedMotion(true);
    store.step(A, 1);

    jest.advanceTimersByTime(PAUSE - 1);
    expect(pending(store)).toEqual([A]);
    jest.advanceTimersByTime(1);
    expect(store.isLeaving(A)).toBe(false);
    expect(pending(store)).toEqual([]);
    expect(onStructure).toHaveBeenCalledTimes(1);
  });

  it('never notifies structure listeners for a plain +1 that does not complete a part', () => {
    const { store, onStructure } = pileStore();
    store.step(B, 1);
    store.step(B, 1);
    expect(pending(store)).toEqual([]);

    jest.advanceTimersByTime(5000);
    expect(onStructure).not.toHaveBeenCalled();
  });

  it('notifies the key of a leaving part, which otherwise stays complete', () => {
    const { store } = pileStore();
    const onA = jest.fn();
    store.step(A, 1);
    store.subscribeKey(A, onA);

    jest.advanceTimersByTime(PAUSE);
    expect(onA).toHaveBeenCalledTimes(1);
    expect(store.isLeaving(A)).toBe(true);
    expect(store.isComplete(A)).toBe(true);

    jest.advanceTimersByTime(FADE);
    expect(onA).toHaveBeenCalledTimes(2);
    expect(store.isLeaving(A)).toBe(false);
  });

  it('a tap during the fade brings the leaving part back and restarts the pause', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    jest.advanceTimersByTime(PAUSE);
    expect(store.isLeaving(A)).toBe(true);

    store.step(B, 1);
    expect(store.isLeaving(A)).toBe(false);
    expect(pending(store)).toEqual([A]);

    jest.advanceTimersByTime(PAUSE + FADE);
    expect(pending(store)).toEqual([]);
    expect(onStructure).toHaveBeenCalledTimes(1);
  });

  it('places a part of another pile at once, with no pending move and no structure change', () => {
    const { store, onStructure } = pileStore();
    store.step(C, 1);
    expect(pending(store)).toEqual([]);
    store.step(C, -1);

    jest.advanceTimersByTime(5000);
    expect(onStructure).not.toHaveBeenCalled();
  });

  it('applies the moves waiting in the old pile when the pile changes', () => {
    const { store, onStructure } = pileStore();
    store.step(A, 1);
    store.setActivePile('blues');

    expect(pending(store)).toEqual([]);
    expect(onStructure).toHaveBeenCalledTimes(1);
  });
});
