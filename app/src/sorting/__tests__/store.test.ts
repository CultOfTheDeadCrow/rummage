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

  it('any later successful write clears the failures', async () => {
    const { actions, queue, failing } = setup();
    const onFailures = jest.fn();
    failing.add(A);
    actions.step(A, 1);
    await flush();
    expect(queue.failures()).toHaveLength(1);

    queue.subscribeFailures(onFailures);
    actions.step(B, 1);
    await flush();

    expect(queue.failures()).toEqual([]);
    expect(onFailures).toHaveBeenCalledTimes(1);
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
