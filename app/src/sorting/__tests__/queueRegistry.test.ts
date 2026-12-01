import type { ApplyResult } from '../../data/types';
import { drainAll, registerQueue, trackWrite } from '../queueRegistry';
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
