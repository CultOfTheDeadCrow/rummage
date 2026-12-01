import type { ApplyResult, SetPartRecord } from '../../data/types';
import { createSorting } from '../createSorting';
import {
  drainAll,
  freezeWrites,
  registerQueue,
  retryAll,
  trackWrite,
  unfreezeWrites,
  writesFrozen,
} from '../queueRegistry';
import { partKey } from '../store';
import { createWriteQueue, type WriteQueue } from '../writeQueue';

// Plan 05-04 (D-10): the update banner waits for every count write before it activates a new
// version. Queues use a deferred `apply`, so the test decides when a write settles.

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const STORED: ApplyResult = { found: 1, entry: null };

/** A queue whose writes wait on the returned deferreds, in write order. */
function heldQueue(): { queue: WriteQueue; writes: Deferred<ApplyResult | null>[] } {
  const writes: Deferred<ApplyResult | null>[] = [];
  const queue = createWriteQueue({
    apply: () => {
      const d = deferred<ApplyResult | null>();
      writes.push(d);
      return d.promise;
    },
    onSettled: () => undefined,
    onFailed: () => undefined,
  });
  return { queue, writes };
}

/** Lets pending promise callbacks run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('WriteQueue.idle', () => {
  it('resolves at once on a new queue', async () => {
    const { queue } = heldQueue();
    await expect(queue.idle()).resolves.toBeUndefined();
  });

  it('waits for the write in flight and for every write queued behind it', async () => {
    const { queue, writes } = heldQueue();
    queue.enqueue('a', { kind: 'step', delta: 1 });
    queue.enqueue('a', { kind: 'step', delta: 1 });
    let idle = false;
    void queue.idle().then(() => {
      idle = true;
    });

    await flush();
    expect(idle).toBe(false);
    writes[0].resolve(STORED);
    await flush();
    expect(idle).toBe(false);
    // A write enqueued while waiting is waited for too.
    queue.enqueue('b', { kind: 'step', delta: 1 });
    writes[1].resolve(STORED);
    await flush();
    expect(idle).toBe(false);
    writes[2].resolve(STORED);
    await flush();
    expect(idle).toBe(true);
  });

  it('never rejects when a write fails', async () => {
    const { queue, writes } = heldQueue();
    queue.enqueue('a', { kind: 'step', delta: 1 });
    const idle = queue.idle();
    await flush();
    writes[0].resolve(null);
    await expect(idle).resolves.toBeUndefined();
    expect(queue.failures()).toHaveLength(1);
  });
});

describe('drainAll', () => {
  it('resolves true when no queue is registered', async () => {
    await expect(drainAll()).resolves.toBe(true);
  });

  it('waits until a registered queue has stored its write', async () => {
    const { queue, writes } = heldQueue();
    const unregister = registerQueue(queue);
    queue.enqueue('a', { kind: 'step', delta: 1 });
    let result: boolean | null = null;
    void drainAll().then((value) => {
      result = value;
    });

    await flush();
    expect(result).toBeNull();
    writes[0].resolve(STORED);
    await flush();
    expect(result).toBe(true);
    unregister();
  });

  it('resolves false when a registered queue has a failed write', async () => {
    const { queue, writes } = heldQueue();
    const unregister = registerQueue(queue);
    queue.enqueue('a', { kind: 'step', delta: 1 });
    const drained = drainAll();
    await flush();
    writes[0].resolve(null);
    await expect(drained).resolves.toBe(false);
    unregister();
  });

  it('waits for a tracked write, and a rejected one neither rejects nor fails the drain', async () => {
    const write = deferred<void>();
    trackWrite(write.promise.then(() => Promise.reject(new Error('disk full'))));
    let result: boolean | null = null;
    void drainAll().then((value) => {
      result = value;
    });

    await flush();
    expect(result).toBeNull();
    write.resolve();
    await flush();
    expect(result).toBe(true);
  });

  it('stops waiting for a queue once it is unregistered', async () => {
    const { queue } = heldQueue();
    const unregister = registerQueue(queue);
    queue.enqueue('a', { kind: 'step', delta: 1 });
    unregister();
    await expect(drainAll()).resolves.toBe(true);
  });

  it('keeps a queue registered until every registration has been undone (StrictMode)', async () => {
    const { queue, writes } = heldQueue();
    const first = registerQueue(queue);
    const second = registerQueue(queue);
    queue.enqueue('a', { kind: 'step', delta: 1 });
    first();
    let result: boolean | null = null;
    void drainAll().then((value) => {
      result = value;
    });

    await flush();
    expect(result).toBeNull();
    writes[0].resolve(STORED);
    await flush();
    expect(result).toBe(true);
    second();
  });
});

describe('drainAll re-checks every queue (CR-01)', () => {
  it('does not resolve while a queue that was already awaited took a new write', async () => {
    const a = heldQueue();
    const b = heldQueue();
    const unregisterA = registerQueue(a.queue);
    const unregisterB = registerQueue(b.queue);
    b.queue.enqueue('x', { kind: 'step', delta: 1 });
    let result: boolean | null = null;
    void drainAll().then((value) => {
      result = value;
    });

    // Queue A was idle when the drain started; a tap on it lands while the drain waits on B.
    await flush();
    a.queue.enqueue('y', { kind: 'step', delta: 1 });
    b.writes[0].resolve(STORED);
    await flush();
    expect(result).toBeNull();
    a.writes[0].resolve(STORED);
    await flush();
    expect(result).toBe(true);
    unregisterA();
    unregisterB();
  });

  it('WriteQueue.isIdle follows the queued writes synchronously', async () => {
    const { queue, writes } = heldQueue();
    expect(queue.isIdle()).toBe(true);
    queue.enqueue('a', { kind: 'step', delta: 1 });
    expect(queue.isIdle()).toBe(false);
    await flush();
    writes[0].resolve(STORED);
    await flush();
    expect(queue.isIdle()).toBe(true);
  });
});

describe('freezeWrites (CR-01)', () => {
  afterEach(() => unfreezeWrites());

  const part = (partNum: string): SetPartRecord => ({
    setNum: 'T-1',
    partNum,
    colorId: 1,
    required: 5,
    found: 0,
    name: `Part ${partNum}`,
    colorName: 'Red',
    colorHex: 'C91A09',
    isTrans: false,
    familyId: 'reds',
    categoryId: 1,
    elementId: null,
    sizeKey: null,
    imgUrl: null,
  });

  it('toggles the frozen flag', () => {
    expect(writesFrozen()).toBe(false);
    freezeWrites();
    expect(writesFrozen()).toBe(true);
    unfreezeWrites();
    expect(writesFrozen()).toBe(false);
  });

  it('a tap while frozen changes neither the shown count nor storage', async () => {
    const apply = jest.fn(async () => STORED);
    const { store, queue, actions } = createSorting([part('A')], apply);
    const key = partKey('A', 1);

    freezeWrites();
    actions.step(key, 1);
    actions.fill(key);
    expect(store.getFound(key)).toBe(0);
    expect(queue.isIdle()).toBe(true);
    await flush();
    expect(apply).not.toHaveBeenCalled();

    unfreezeWrites();
    actions.step(key, 1);
    expect(store.getFound(key)).toBe(1);
    await queue.idle();
    expect(apply).toHaveBeenCalledTimes(1);
    store.dispose();
  });
});

describe('retryAll (WR-02)', () => {
  it('replays the failed writes of every registered queue, so the next drain succeeds', async () => {
    const { queue, writes } = heldQueue();
    const unregister = registerQueue(queue);
    queue.enqueue('a', { kind: 'step', delta: 1 });
    const failed = drainAll();
    await flush();
    writes[0].resolve(null);
    await expect(failed).resolves.toBe(false);

    const retried = retryAll();
    await flush();
    writes[1].resolve(STORED);
    await retried;

    expect(queue.failures()).toHaveLength(0);
    await expect(drainAll()).resolves.toBe(true);
    unregister();
  });

  it('resolves at once when no queue has a failed write', async () => {
    await expect(retryAll()).resolves.toBeUndefined();
  });
});
