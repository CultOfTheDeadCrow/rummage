import { CatalogError } from '../../catalog/fetchJson';
import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { SetFile, SyncDocument, SyncSetEntry } from '../../data/types';
import { releaseRemovedSet } from '../../offline/releaseRemovedSet';
import { createRestorer, RESTORE_POOL_SIZE, type RestorerDeps } from '../restore';
import { createRestoreStore } from '../restoreStore';
import type { SyncResultBatch } from '../syncEngine';

// The restorer on memory repositories with a fake fetch (held until the test lets it go), fake
// downloads and the real in-memory store.

const NOW = '2026-12-02T10:00:00.000Z';
const REMOTE_AT = '2026-12-02T09:00:00.000Z';

function setFileOf(setNum: string, over: Partial<SetFile> = {}): SetFile {
  return {
    setNum,
    name: `Set ${setNum}`,
    year: 2020,
    imgUrl: `/img/set/${setNum}.jpg`,
    dataVersion: '2026-11-28',
    parts: [
      {
        partNum: '3001',
        name: 'Brick',
        colorId: 1,
        colorName: 'White',
        colorHex: 'FFFFFF',
        isTrans: false,
        familyId: 'whites',
        categoryId: 1,
        elementId: null,
        sizeKey: null,
        quantity: 12,
        imgUrl: '/img/part/3001.jpg',
      },
    ],
    spares: [],
    ...over,
  };
}

function entry(over: Partial<SyncSetEntry> = {}): SyncSetEntry {
  return {
    updatedAt: REMOTE_AT,
    deletedAt: null,
    dataVersion: '2026-11-28',
    onShoppingList: false,
    currentPile: null,
    found: [],
    ...over,
  };
}

/** A sync result: every named set is 'not-on-device' with a live remote entry, unless overridden. */
function batchOf(
  setNums: string[],
  over: Record<string, Partial<SyncSetEntry>> = {},
  results: SyncResultBatch['results'] = {},
): SyncResultBatch {
  const remote: SyncDocument = { schemaVersion: 1, sets: {} };
  const all: SyncResultBatch['results'] = { ...results };
  for (const setNum of setNums) {
    remote.sets[setNum] = entry(over[setNum]);
    all[setNum] ??= { kind: 'not-on-device' };
  }
  return { remote, results: all };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

interface Held {
  resolve(file?: SetFile): void;
  reject(error: unknown): void;
}

function harness() {
  const repositories = createMemoryRepositories();
  const store = createRestoreStore();
  const started: string[] = [];
  const held = new Map<string, Held>();
  let inFlight = 0;
  let maxInFlight = 0;
  const calls: string[] = [];
  const revisions = { count: 0 };

  const fetchSetFile = (setNum: string): Promise<SetFile> => {
    started.push(setNum);
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    return new Promise<SetFile>((resolve, reject) => {
      held.set(setNum, {
        resolve: (file) => {
          inFlight -= 1;
          resolve(file ?? setFileOf(setNum));
        },
        reject: (error) => {
          inFlight -= 1;
          reject(error);
        },
      });
    });
  };

  let cancelGate: Promise<void> = Promise.resolve();
  const downloads = {
    enqueueSet: jest.fn((set: { setNum: string }) => void calls.push(`enqueue ${set.setNum}`)),
    cancel: jest.fn(async (setNum: string) => {
      await cancelGate;
      calls.push(`cancel ${setNum}`);
    }),
    dropImages: jest.fn(async (urls: readonly string[]) => {
      calls.push(`drop ${urls.join(',')}`);
    }),
  };

  const deps: RestorerDeps = {
    repositories,
    fetchSetFile,
    downloads,
    store,
    publishRevision: () => void (revisions.count += 1),
    now: () => NOW,
  };
  const restorer = createRestorer(deps);

  /** Resolves the held fetch of a set and lets everything that follows run. */
  async function finish(setNum: string, file?: SetFile): Promise<void> {
    held.get(setNum)?.resolve(file);
    await tick();
  }
  async function fail(setNum: string, error: unknown): Promise<void> {
    held.get(setNum)?.reject(error);
    await tick();
  }

  return {
    repositories,
    store,
    started,
    calls,
    revisions,
    downloads,
    restorer,
    finish,
    fail,
    maxInFlight: () => maxInFlight,
    holdCancel(gate: Promise<void>) {
      cancelGate = gate;
    },
  };
}

describe('restorer', () => {
  it('shows a not-on-device set at once, restores it, then hands its images to the downloader', async () => {
    const h = harness();
    h.restorer.handle(batchOf(['10283-1'], { '10283-1': { found: [['3001', 1, 20]] } }));
    expect(h.store.get('10283-1')).toEqual({ setNum: '10283-1', state: 'restoring', name: null });
    await tick();
    expect(h.started).toEqual(['10283-1']);
    expect(await h.repositories.sets.getSet('10283-1')).toBeNull();

    await h.finish('10283-1');
    expect(h.store.get('10283-1')).toBeNull();
    const row = await h.repositories.sets.getSet('10283-1');
    expect(row?.partsFound).toBe(12);
    expect(row?.updatedAt).toBe(REMOTE_AT);
    expect(h.calls).toEqual(['enqueue 10283-1']);
    expect(h.revisions.count).toBeGreaterThan(0);
  });

  it('runs at most 2 restores at a time and starts them in code-unit order of setNum', async () => {
    const h = harness();
    expect(RESTORE_POOL_SIZE).toBe(2);
    // Code-unit order: 10283-1 < 1403-1 < 4535-1 < 65415-1 < 8608-1.
    h.restorer.handle(batchOf(['8608-1', '65415-1', '4535-1', '1403-1', '10283-1']));
    await tick();
    expect(h.started).toEqual(['10283-1', '1403-1']);

    await h.finish('10283-1');
    expect(h.started).toEqual(['10283-1', '1403-1', '4535-1']);
    await h.finish('1403-1');
    await h.finish('4535-1');
    await h.finish('65415-1');
    await h.finish('8608-1');
    expect(h.started).toEqual(['10283-1', '1403-1', '4535-1', '65415-1', '8608-1']);
    expect(h.maxInFlight()).toBe(2);
    expect(h.store.list()).toEqual([]);
    expect(h.calls).toEqual([
      'enqueue 10283-1',
      'enqueue 1403-1',
      'enqueue 4535-1',
      'enqueue 65415-1',
      'enqueue 8608-1',
    ]);
  });

  it('never fetches an invalid set number, a tombstone or a set that is not "not-on-device"', async () => {
    const h = harness();
    h.restorer.handle(
      batchOf(
        ['../x', 'GOOD-1', 'a/b', 'DEAD-1', 'HERE-1'],
        { 'DEAD-1': { deletedAt: REMOTE_AT } },
        { 'HERE-1': { kind: 'unchanged' } },
      ),
    );
    await tick();
    expect(h.started).toEqual(['GOOD-1']);
    expect(h.store.list().map((e) => e.setNum)).toEqual(['GOOD-1']);
  });

  it('restores nothing for a document with no live sets', async () => {
    const h = harness();
    h.restorer.handle({ remote: { schemaVersion: 1, sets: {} }, results: {} });
    await tick();
    expect(h.started).toEqual([]);
    expect(h.store.list()).toEqual([]);
  });

  it('does not start a set twice when two batches name it', async () => {
    const h = harness();
    h.restorer.handle(batchOf(['10283-1']));
    h.restorer.handle(batchOf(['10283-1']));
    await tick();
    expect(h.started).toEqual(['10283-1']);
    await h.finish('10283-1');
    expect(h.started).toEqual(['10283-1']);
  });

  it('an offline fetch shows waiting, never an error, and the next batch starts it again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const h = harness();
    h.restorer.handle(batchOf(['10283-1']));
    await tick();
    await h.fail('10283-1', new CatalogError('offline', '/x', 'no network'));
    expect(h.store.get('10283-1')?.state).toBe('waiting');
    expect(await h.repositories.sets.getSet('10283-1')).toBeNull();

    h.restorer.handle(batchOf(['10283-1']));
    expect(h.store.get('10283-1')?.state).toBe('restoring');
    await tick();
    expect(h.started).toEqual(['10283-1', '10283-1']);
    await h.finish('10283-1');
    expect(h.store.get('10283-1')).toBeNull();
    expect(await h.repositories.sets.getSet('10283-1')).not.toBeNull();
    warn.mockRestore();
  });

  it('another failure shows failed, a later batch does not restart it, and retry runs it again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const h = harness();
    h.restorer.handle(batchOf(['10283-1']));
    await tick();
    await h.fail('10283-1', new CatalogError('http', '/x', 'answered 500', 500));
    expect(h.store.get('10283-1')?.state).toBe('failed');

    h.restorer.handle(batchOf(['10283-1']));
    await tick();
    expect(h.started).toEqual(['10283-1']);
    expect(h.store.get('10283-1')?.state).toBe('failed');

    h.restorer.retry('10283-1');
    expect(h.store.get('10283-1')?.state).toBe('restoring');
    await tick();
    expect(h.started).toEqual(['10283-1', '10283-1']);
    await h.finish('10283-1');
    expect(h.store.get('10283-1')).toBeNull();
    expect(await h.repositories.sets.getSet('10283-1')).not.toBeNull();
    warn.mockRestore();
  });

  it('retry of a set that is not failed does nothing', async () => {
    const h = harness();
    h.restorer.retry('NOPE-1');
    h.restorer.handle(batchOf(['10283-1']));
    await tick();
    h.restorer.retry('10283-1');
    await tick();
    expect(h.started).toEqual(['10283-1']);
  });

  it('forgets a waiting set once a later sync no longer reports it as missing', async () => {
    const h = harness();
    h.restorer.handle(batchOf(['10283-1']));
    await tick();
    await h.fail('10283-1', new CatalogError('offline', '/x', 'no network'));
    expect(h.store.get('10283-1')?.state).toBe('waiting');

    h.restorer.handle({ remote: { schemaVersion: 1, sets: {} }, results: {} });
    expect(h.store.get('10283-1')).toBeNull();
  });

  it('a removed result cancels the downloads, then drops the unused images, then bumps the revision', async () => {
    const h = harness();
    let release!: () => void;
    h.holdCancel(new Promise<void>((resolve) => void (release = resolve)));
    const before = h.revisions.count;
    h.restorer.handle({
      remote: { schemaVersion: 1, sets: { 'GONE-1': entry({ deletedAt: REMOTE_AT }) } },
      results: { 'GONE-1': { kind: 'removed', unusedImageUrls: ['/img/a.jpg', '/img/b.jpg'] } },
    });
    await tick();
    expect(h.downloads.cancel).toHaveBeenCalledWith('GONE-1');
    expect(h.downloads.dropImages).not.toHaveBeenCalled();

    release();
    await tick();
    expect(h.calls).toEqual(['cancel GONE-1', 'drop /img/a.jpg,/img/b.jpg']);
    expect(h.revisions.count).toBeGreaterThan(before);
  });
});

describe('releaseRemovedSet', () => {
  it('cancels, then drops, and never rejects', async () => {
    const order: string[] = [];
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(
      releaseRemovedSet('GONE-1', ['/img/a.jpg'], {
        cancel: async () => {
          order.push('cancel');
          throw new Error('cancel failed');
        },
        dropImages: async () => {
          order.push('drop');
        },
      }),
    ).resolves.toBeUndefined();
    expect(order).toEqual(['cancel', 'drop']);
    warn.mockRestore();
  });
});
