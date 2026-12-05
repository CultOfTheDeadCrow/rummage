import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { SetFile, SyncDocument, SyncSetEntry } from '../../data/types';
import type { SyncApi, SyncApiResult } from '../api';
import { createSyncEngine, type SyncResultBatch } from '../syncEngine';
import { createSyncStore } from '../syncStore';

// The engine on memory repositories with a fake api, a fake clock and a recorded call order.

const KEY = '0A0A0A0A0A0A0A0A0A0A0A0A0A';
const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();

const SET: SetFile = {
  setNum: 'ENG-1',
  name: 'Engine Set',
  year: 2020,
  imgUrl: null,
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
      quantity: 5,
      imgUrl: null,
    },
  ],
  spares: [],
};

function entry(over: Partial<SyncSetEntry> = {}): SyncSetEntry {
  return {
    updatedAt: iso(T0),
    deletedAt: null,
    dataVersion: '2026-11-28',
    onShoppingList: false,
    currentPile: null,
    found: [],
    ...over,
  };
}

const doc = (sets: Record<string, SyncSetEntry> = {}): SyncDocument => ({ schemaVersion: 1, sets });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function harness() {
  const repositories = createMemoryRepositories();
  const store = createSyncStore();
  const calls: string[] = [];
  let nowMs = T0 + 10_000;
  const puts: {
    key: string;
    doc: SyncDocument;
    keepalive: boolean | undefined;
    inviteCode: string | null | undefined;
  }[] = [];
  let answer: (doc: SyncDocument) => Promise<SyncApiResult> = async (sent) => ({
    kind: 'ok',
    doc: sent,
  });

  const readForSync = repositories.sync.readForSync;
  repositories.sync.readForSync = async (nowIso) => {
    calls.push('read');
    return readForSync(nowIso);
  };
  const api: SyncApi = {
    async put(key, sent, options) {
      calls.push('put');
      puts.push({
        key,
        doc: sent,
        keepalive: options?.keepalive,
        inviteCode: options?.inviteCode,
      });
      return answer(sent);
    },
    async get() {
      return { kind: 'offline' };
    },
  };
  const newKey = jest.fn(() => KEY);
  const drainAll = jest.fn(async () => {
    calls.push('drain');
    return true;
  });
  const engine = createSyncEngine({
    repositories,
    api,
    store,
    now: () => iso(nowMs),
    drainAll,
    newKey,
  });
  return {
    repositories,
    store,
    engine,
    calls,
    puts,
    newKey,
    drainAll,
    advance: (ms: number) => {
      nowMs += ms;
    },
    now: () => iso(nowMs),
    reply: (fn: (doc: SyncDocument) => Promise<SyncApiResult>) => {
      answer = fn;
    },
  };
}

describe('start', () => {
  it('stores one key even when called twice at once, and syncs once', async () => {
    const h = harness();
    await Promise.all([h.engine.start(), h.engine.start()]);
    expect((await h.repositories.syncState.get()).syncKey).toBe(KEY);
    expect(h.newKey).toHaveBeenCalledTimes(1);
    expect(h.puts).toHaveLength(1);
    expect(h.store.get()).toMatchObject({ loaded: true, key: KEY, enabled: true });
  });

  it('sends the key only as the api key argument', async () => {
    const h = harness();
    await h.engine.start();
    expect(h.puts[0].key).toBe(KEY);
    expect(JSON.stringify(h.puts[0].doc)).not.toContain(KEY);
  });
});

describe('sync', () => {
  it('waits for every queued tap to be stored before it reads the sets', async () => {
    const h = harness();
    await h.engine.start();
    h.calls.length = 0;
    await h.engine.sync('manual');
    expect(h.calls).toEqual(['drain', 'read', 'put']);
  });

  it('runs once more when asked during a run: three calls make two PUTs', async () => {
    const h = harness();
    await h.repositories.syncState.ensureSyncKey(KEY);
    const held = deferred<SyncApiResult>();
    let first = true;
    h.reply(async (sent) => {
      if (first) {
        first = false;
        return held.promise;
      }
      return { kind: 'ok', doc: sent };
    });

    const a = h.engine.sync('debounce');
    await new Promise((r) => setTimeout(r, 0));
    const b = h.engine.sync('debounce');
    const c = h.engine.sync('online');
    held.resolve({ kind: 'ok', doc: doc() });
    await Promise.all([a, b, c]);
    expect(h.puts).toHaveLength(2);
    expect(h.store.get().running).toBe(false);
  });

  it('makes no request with sync off or with no key', async () => {
    const h = harness();
    await h.engine.sync('manual');
    expect(h.puts).toHaveLength(0);

    await h.repositories.syncState.ensureSyncKey(KEY);
    await h.engine.setEnabled(false);
    await h.engine.sync('manual');
    expect(h.puts).toHaveLength(0);
    expect(h.store.get().enabled).toBe(false);

    await h.engine.setEnabled(true);
    expect(h.puts).toHaveLength(1);
  });

  it('asks for keepalive only for a hidden page', async () => {
    const h = harness();
    await h.repositories.syncState.ensureSyncKey(KEY);
    await h.engine.sync('hidden');
    await h.engine.sync('manual');
    expect(h.puts.map((p) => p.keepalive)).toEqual([true, false]);
  });

  it('offline leaves lastError and lastSyncedAt unchanged and publishes offlineNow', async () => {
    const h = harness();
    await h.engine.start();
    await h.repositories.syncState.update({ lastError: 'refused' });
    const before = await h.repositories.syncState.get();
    h.reply(async () => ({ kind: 'offline' }));
    await h.engine.sync('manual');
    expect(await h.repositories.syncState.get()).toEqual(before);
    expect(h.store.get().offlineNow).toBe(true);
  });

  it('stores and publishes an error code, keeping lastSyncedAt', async () => {
    const h = harness();
    await h.engine.start();
    const synced = (await h.repositories.syncState.get()).lastSyncedAt;
    expect(synced).not.toBeNull();
    h.reply(async () => ({ kind: 'error', code: 'clock-ahead' }));
    await h.engine.sync('manual');
    const state = await h.repositories.syncState.get();
    expect(state.lastError).toBe('clock-ahead');
    expect(state.lastSyncedAt).toBe(synced);
    expect(h.store.get()).toMatchObject({ lastError: 'clock-ahead', offlineNow: false });
  });

  it('success stores lastSyncedAt and clears lastError and offlineNow', async () => {
    const h = harness();
    await h.engine.start();
    h.reply(async () => ({ kind: 'offline' }));
    await h.engine.sync('manual');
    await h.repositories.syncState.update({ lastError: 'server' });
    h.reply(async (sent) => ({ kind: 'ok', doc: sent }));
    h.advance(5000);
    await h.engine.sync('manual');
    const state = await h.repositories.syncState.get();
    expect(state.lastError).toBeNull();
    expect(state.lastSyncedAt).toBe(h.now());
    expect(h.store.get()).toMatchObject({
      lastError: null,
      lastSyncedAt: h.now(),
      offlineNow: false,
    });
  });

  it('gives result subscribers the batch and counts a revision when a set was applied', async () => {
    const h = harness();
    await h.repositories.sets.addSet(SET, iso(T0));
    await h.engine.start();
    const batches: SyncResultBatch[] = [];
    const unsubscribe = h.engine.subscribeResults((b) => batches.push(b));
    const revision = h.store.get().revision;

    const remote = doc({
      'ENG-1': entry({ updatedAt: iso(T0 + 60_000), found: [['3001', 1, 3]] }),
    });
    h.reply(async () => ({ kind: 'ok', doc: remote }));
    await h.engine.sync('manual');

    expect(batches).toHaveLength(1);
    expect(batches[0].remote).toEqual(remote);
    expect(batches[0].results['ENG-1'].kind).toBe('applied');
    expect(h.store.get().revision).toBe(revision + 1);
    expect((await h.repositories.sets.loadParts('ENG-1'))[0].found).toBe(3);

    unsubscribe();
    await h.engine.sync('manual');
    expect(batches).toHaveLength(1);
  });

  it('applying the same reply again changes nothing and keeps the revision', async () => {
    const h = harness();
    h.advance(100_000); // the clock is past the remote's updatedAt, so no clamp changes it
    await h.repositories.sets.addSet(SET, iso(T0));
    await h.engine.start();
    const remote = doc({
      'ENG-1': entry({ updatedAt: iso(T0 + 60_000), found: [['3001', 1, 9]] }),
    });
    h.reply(async () => ({ kind: 'ok', doc: remote }));
    await h.engine.sync('manual');
    const revision = h.store.get().revision;
    const batches: SyncResultBatch[] = [];
    h.engine.subscribeResults((b) => batches.push(b));
    await h.engine.sync('manual');
    expect(batches[0].results['ENG-1'].kind).toBe('unchanged');
    expect(h.store.get().revision).toBe(revision);
  });
});

describe('no lost tap', () => {
  it('keeps a tap made while the PUT is held open', async () => {
    const h = harness();
    await h.repositories.sets.addSet(SET, iso(T0));
    await h.repositories.syncState.ensureSyncKey(KEY);
    const held = deferred<SyncApiResult>();
    h.reply(() => held.promise);

    const running = h.engine.sync('manual');
    await new Promise((r) => setTimeout(r, 0));
    expect(h.puts).toHaveLength(1);

    // A tap lands during the request: it is stamped later than anything the reply carries.
    await h.repositories.progress.applyChange(
      'ENG-1',
      '3001',
      1,
      { kind: 'step', delta: 1 },
      iso(T0 + 30_000),
    );
    const batches: SyncResultBatch[] = [];
    h.engine.subscribeResults((b) => batches.push(b));

    // The reply is an older view of the set: no count, an updatedAt before the tap.
    held.resolve({
      kind: 'ok',
      doc: doc({ 'ENG-1': entry({ updatedAt: iso(T0 + 20_000), found: [] }) }),
    });
    await running;

    expect(batches[0].results['ENG-1'].kind).toBe('kept-local');
    expect((await h.repositories.sets.loadParts('ENG-1'))[0].found).toBe(1);
    expect((await h.repositories.sets.getSet('ENG-1'))?.updatedAt).toBe(iso(T0 + 30_000));

    // The tap goes out on the next sync.
    h.reply(async (sent) => ({ kind: 'ok', doc: sent }));
    await h.engine.sync('debounce');
    expect(h.puts[1].doc.sets['ENG-1'].found).toEqual([['3001', 1, 1]]);
  });
});

describe('invite code', () => {
  it('sends no code until one is stored, then the stored code', async () => {
    const h = harness();
    await h.engine.start();
    expect(h.puts[0].inviteCode).toBeNull();
    await h.repositories.syncState.update({ inviteCode: 'family-code' });
    await h.engine.sync('manual');
    expect(h.puts[1].inviteCode).toBe('family-code');
  });

  it.each(['invite-required', 'capacity-reached'] as const)(
    'stops automatic syncs while the server answered %s, but not a manual one',
    async (code) => {
      const h = harness();
      h.reply(async () => ({ kind: 'error', code }));
      await h.engine.start();
      expect(h.puts).toHaveLength(1);
      expect((await h.repositories.syncState.get()).lastError).toBe(code);
      expect(h.store.get().lastError).toBe(code);

      for (const reason of ['debounce', 'resume', 'online', 'hidden', 'start'] as const) {
        await h.engine.sync(reason);
      }
      expect(h.puts).toHaveLength(1);

      await h.engine.sync('manual');
      expect(h.puts).toHaveLength(2);
    },
  );

  it('setInviteCode stores and publishes the code and syncs once with it', async () => {
    const h = harness();
    h.reply(async () => ({ kind: 'error', code: 'invite-required' }));
    await h.engine.start();
    h.reply(async (sent) => ({ kind: 'ok', doc: sent }));

    await h.engine.setInviteCode('family-code');
    expect((await h.repositories.syncState.get()).inviteCode).toBe('family-code');
    expect(h.store.get().inviteCode).toBe('family-code');
    expect(h.puts).toHaveLength(2);
    expect(h.puts[1].inviteCode).toBe('family-code');
    expect(h.store.get().lastError).toBeNull();
    expect((await h.repositories.syncState.get()).lastError).toBeNull();
  });

  it('reload publishes the stored invite code', async () => {
    const h = harness();
    await h.repositories.syncState.update({ inviteCode: 'family-code' });
    await h.engine.reload();
    expect(h.store.get().inviteCode).toBe('family-code');
  });
});
