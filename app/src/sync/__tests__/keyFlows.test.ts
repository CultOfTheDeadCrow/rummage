import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { SetFile } from '../../data/types';
import type { SyncApiResult } from '../api';
import { generateKey, KEY_RE, formatKey } from '../key';
import {
  checkEnteredKey,
  generateNewKey,
  // Not a React hook, despite the name (plan 06-13): the alias keeps the hooks lint rule quiet.
  useExistingKey as adoptExistingKey,
  type KeyFlowDeps,
} from '../keyFlows';

// Plan 06-13 (SYNC-03, SYNC-04): the checks and the two key changes, on memory repositories with a
// fake server answer and a fake engine that records its calls.

const CURRENT = '0A0A0A0A0A0A0A0A0A0A0A0A0A';
const OTHER = '7K3MQX9P4D2RW8NBT5VH6JCEZA';

const SET: SetFile = {
  setNum: 'KEY-1',
  name: 'Key Set',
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

async function harness(
  answer: SyncApiResult = { kind: 'ok', doc: { schemaVersion: 1, sets: {} } },
) {
  const repositories = createMemoryRepositories();
  await repositories.syncState.update({
    syncKey: CURRENT,
    lastSyncedAt: '2026-12-01T10:00:00.000Z',
    lastError: 'server',
  });
  await repositories.sets.addSet(SET, '2026-12-01T09:00:00.000Z');
  const calls: string[] = [];
  const asked: string[] = [];
  const deps: KeyFlowDeps = {
    getProgress: async (key) => {
      asked.push(key);
      return answer;
    },
    engine: () => ({
      reload: async () => void calls.push('reload'),
      sync: async (reason) => void calls.push(`sync:${reason}`),
    }),
    newKey: () => generateKey(),
  };
  return { repositories, calls, asked, deps };
}

describe('checkEnteredKey', () => {
  it('an empty field is a length problem of 0', () => {
    expect(checkEnteredKey('', CURRENT)).toEqual({ kind: 'length', count: 0 });
  });

  it.each([25, 27])('%i cleaned characters is a length problem with that count', (n) => {
    expect(checkEnteredKey('7'.repeat(n), CURRENT)).toEqual({ kind: 'length', count: n });
  });

  it('a very long paste is counted in full, not cut', () => {
    expect(checkEnteredKey('7'.repeat(500), CURRENT)).toEqual({ kind: 'length', count: 500 });
  });

  it('a U is a character problem, reported before the length', () => {
    expect(checkEnteredKey('7K3MU', CURRENT)).toEqual({ kind: 'character' });
    expect(checkEnteredKey(`${OTHER.slice(0, 25)}U`, CURRENT)).toEqual({ kind: 'character' });
    expect(checkEnteredKey('7K3M#QX9P', CURRENT)).toEqual({ kind: 'character' });
  });

  it('reads case, spaces, dashes and o, i, l the Crockford way', () => {
    // 0 typed as o, 1 typed as i or l, lower case, groups apart, dashes between.
    expect(checkEnteredKey('oaoa oaoa-oaoa oaoa oaoa oaoa oa', OTHER)).toEqual({
      kind: 'ok',
      key: '0A0A0A0A0A0A0A0A0A0A0A0A0A',
    });
    expect(checkEnteredKey(`  ${formatKey(OTHER).toLowerCase()}  `, CURRENT)).toEqual({
      kind: 'ok',
      key: OTHER,
    });
    expect(checkEnteredKey('ilIL'.padEnd(26, '1'), CURRENT)).toEqual({
      kind: 'ok',
      key: '1'.repeat(26),
    });
  });

  it('the key this device already uses is `same`, however it is typed', () => {
    expect(checkEnteredKey(CURRENT, CURRENT)).toEqual({ kind: 'same' });
    expect(checkEnteredKey(formatKey(CURRENT).toLowerCase(), CURRENT)).toEqual({ kind: 'same' });
  });
});

describe('useExistingKey', () => {
  it('asks the server first, then saves the key, clears the status and starts a sync', async () => {
    const h = await harness();
    const result = await adoptExistingKey(h.repositories, OTHER, undefined, h.deps);
    expect(result).toBe('saved');
    expect(h.asked).toEqual([OTHER]);
    expect(await h.repositories.syncState.get()).toMatchObject({
      syncKey: OTHER,
      lastSyncedAt: null,
      lastError: null,
    });
    expect(h.calls).toEqual(['reload', 'sync:key']);
    // Nothing local is dropped.
    expect((await h.repositories.sets.listSets()).map((s) => s.setNum)).toEqual(['KEY-1']);
  });

  it('an unknown key (404) saves nothing and keeps the current key', async () => {
    const h = await harness({ kind: 'unknown-key' });
    expect(await adoptExistingKey(h.repositories, OTHER, undefined, h.deps)).toBe('unknown');
    expect(await h.repositories.syncState.get()).toMatchObject({
      syncKey: CURRENT,
      lastSyncedAt: '2026-12-01T10:00:00.000Z',
      lastError: 'server',
    });
    expect(h.calls).toEqual([]);
  });

  it('no connection saves nothing and records no sync error', async () => {
    const h = await harness({ kind: 'offline' });
    expect(await adoptExistingKey(h.repositories, OTHER, undefined, h.deps)).toBe('offline');
    expect(await h.repositories.syncState.get()).toMatchObject({
      syncKey: CURRENT,
      lastError: 'server', // the earlier value, untouched; offline wrote nothing
    });
    expect(h.calls).toEqual([]);
  });

  it('another server answer saves nothing', async () => {
    const h = await harness({ kind: 'error', code: 'server' });
    expect(await adoptExistingKey(h.repositories, OTHER, undefined, h.deps)).toBe('error');
    expect((await h.repositories.syncState.get()).syncKey).toBe(CURRENT);
    expect(h.calls).toEqual([]);
  });

  it('a Cancel while the server is asked saves nothing, whatever the late reply says', async () => {
    const h = await harness();
    const controller = new AbortController();
    const pending = adoptExistingKey(h.repositories, OTHER, controller.signal, h.deps);
    controller.abort();
    expect(await pending).toBe('cancelled');
    expect((await h.repositories.syncState.get()).syncKey).toBe(CURRENT);
    expect(h.calls).toEqual([]);
  });

  it('a failed local save reports an error and keeps the current key', async () => {
    const h = await harness();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const update = h.repositories.syncState.update;
    h.repositories.syncState.update = () => Promise.reject(new Error('disk full'));
    expect(await adoptExistingKey(h.repositories, OTHER, undefined, h.deps)).toBe('error');
    h.repositories.syncState.update = update;
    expect((await h.repositories.syncState.get()).syncKey).toBe(CURRENT);
    expect(h.calls).toEqual([]);
  });
});

describe('generateNewKey', () => {
  it('stores a new valid key in one write, clears the status and keeps every set', async () => {
    const h = await harness();
    await generateNewKey(h.repositories, h.deps);
    const state = await h.repositories.syncState.get();
    expect(state.syncKey).toMatch(KEY_RE);
    expect(state.syncKey).not.toBe(CURRENT);
    expect(state.lastSyncedAt).toBeNull();
    expect(state.lastError).toBeNull();
    expect((await h.repositories.sets.listSets()).map((s) => s.setNum)).toEqual(['KEY-1']);
    expect(h.asked).toEqual([]); // a brand new key is never asked of the server
  });

  it('reloads, then starts the first push without waiting for it', async () => {
    const h = await harness();
    const calls: string[] = [];
    const deps: KeyFlowDeps = {
      ...h.deps,
      engine: () => ({
        reload: async () => void calls.push('reload'),
        // A push that never finishes (offline, slow): the new key must not wait for it.
        sync: (reason) => {
          calls.push(`sync:${reason}`);
          return new Promise<void>(() => undefined);
        },
      }),
    };
    await generateNewKey(h.repositories, deps);
    expect(calls).toEqual(['reload', 'sync:key']);
  });

  it('a failing save rejects and the old key stays', async () => {
    const h = await harness();
    h.repositories.syncState.update = () => Promise.reject(new Error('disk full'));
    await expect(generateNewKey(h.repositories, h.deps)).rejects.toThrow('disk full');
    expect((await h.repositories.syncState.get()).syncKey).toBe(CURRENT);
    expect(h.calls).toEqual([]);
  });
});
