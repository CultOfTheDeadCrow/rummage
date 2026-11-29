import 'fake-indexeddb/auto';

import { Dexie } from 'dexie';

import { describeRepositoryContract } from '../../../contract/describeRepositoryContract';
import { fullCases, subsetCases } from '../../../contract/cases';
import type { SetFile } from '../../../types';
import { createDexieEngine, type DexieEngine } from '../DexieEngine';
import { applyVersions, DEXIE_VERSIONS } from '../schema';

// The Dexie engine against the shared contract, each case on a fresh database name that is
// destroyed afterwards. The same cases run in a real browser on the /spike page and in Playwright.
let counter = 0;

async function make(): Promise<DexieEngine> {
  const engine = createDexieEngine(`contract-${counter++}`);
  await engine.open();
  return engine;
}

describeRepositoryContract('dexie (full)', make, 'full', (engine) =>
  (engine as DexieEngine).destroy(),
);

const FILE: SetFile = {
  setNum: 'REOPEN-1',
  name: 'Reopen',
  year: 2020,
  imgUrl: null,
  dataVersion: '2026-11-28',
  parts: [
    {
      partNum: '3001',
      name: 'Brick 2 x 4',
      colorId: 1,
      colorName: 'Blue',
      colorHex: '0055BF',
      isTrans: false,
      familyId: 'blues',
      categoryId: 11,
      elementId: null,
      sizeKey: 8,
      quantity: 4,
      imgUrl: null,
    },
  ],
  spares: [],
};

describe('dexie reopen on a lost connection', () => {
  it('loadParts still returns the stored rows after the connection was closed', async () => {
    const engine = await make();
    try {
      await engine.sets.addSet(FILE, '2026-11-28T10:00:00.000Z');
      engine.db.close();
      expect(engine.db.isOpen()).toBe(false);
      const rows = await engine.sets.loadParts('REOPEN-1');
      expect(rows.map((r) => r.partNum)).toEqual(['3001']);
      expect(engine.db.isOpen()).toBe(true);
    } finally {
      await engine.destroy();
    }
  });

  it('setFound also reopens and still writes', async () => {
    const engine = await make();
    try {
      await engine.sets.addSet(FILE, '2026-11-28T10:00:00.000Z');
      engine.db.close();
      expect(
        await engine.progress.setFound('REOPEN-1', '3001', 1, 2, '2026-11-28T10:01:00.000Z'),
      ).toBe(2);
      expect((await engine.sets.getSet('REOPEN-1'))?.partsFound).toBe(2);
    } finally {
      await engine.destroy();
    }
  });

  it('a burst of 20 setFound calls on a closed connection all persist', async () => {
    const engine = await make();
    try {
      const parts = Array.from({ length: 20 }, (_, i) => ({
        ...FILE.parts[0],
        partNum: `P${String(i).padStart(2, '0')}`,
        quantity: 3,
      }));
      await engine.sets.addSet({ ...FILE, setNum: 'BURST-R', parts }, '2026-11-28T10:00:00.000Z');
      engine.db.close();
      const results = await Promise.all(
        parts.map((p, i) =>
          engine.progress.setFound(
            'BURST-R',
            p.partNum,
            1,
            (i % 3) + 1,
            '2026-11-28T10:01:00.000Z',
          ),
        ),
      );
      expect(results.every((r) => r !== null)).toBe(true);
      const rows = await engine.sets.loadParts('BURST-R');
      const sum = rows.reduce((total, r) => total + r.found, 0);
      expect(sum).toBe(results.reduce((total: number, n) => total + (n ?? 0), 0));
      expect((await engine.sets.getSet('BURST-R'))?.partsFound).toBe(sum);
    } finally {
      await engine.destroy();
    }
  });
});

describe('dexie migrations (T-02-13)', () => {
  it('keeps a stored set intact when a later version adds a store', async () => {
    const name = `migrate-${counter++}`;

    // A version-1 database holding TEST1-1 with a found count, as a phone would have stored it.
    const v1 = createDexieEngine(name);
    await v1.open();
    const parts = [
      { ...FILE.parts[0], partNum: '3001', colorId: 1, quantity: 4 },
      { ...FILE.parts[0], partNum: '3002', colorId: 5, quantity: 2 },
    ];
    await v1.sets.addSet({ ...FILE, setNum: 'TEST1-1', parts }, '2026-11-28T10:00:00.000Z');
    await v1.progress.setFound('TEST1-1', '3001', 1, 3, '2026-11-28T10:01:00.000Z');
    const before = await v1.sets.getSet('TEST1-1');
    const partsBefore = await v1.sets.loadParts('TEST1-1');
    expect(before?.partsFound).toBe(3);
    await v1.close();

    // The test-only version 2 adds an empty store; opening upgrades the stored database.
    const v2 = new Dexie(name);
    applyVersions(v2, [...DEXIE_VERSIONS, { version: 2, stores: { test_only: 'id' } }]);
    try {
      await v2.open();
      expect(v2.tables.map((t) => t.name)).toContain('test_only');
      expect(await v2.table('test_only').count()).toBe(0);
      expect(await v2.table('sets').get('TEST1-1')).toEqual(before);
      expect(await v2.table('set_parts').where('setNum').equals('TEST1-1').count()).toBe(
        partsBefore.length,
      );
      const found = await v2.table('set_parts').get(['TEST1-1', '3001', 1]);
      expect(found.found).toBe(3);
    } finally {
      v2.close();
      await Dexie.delete(name);
    }
  });

  it('lists version 1 first and numbers the versions ascending', () => {
    expect(DEXIE_VERSIONS[0].version).toBe(1);
    const numbers = DEXIE_VERSIONS.map((v) => v.version);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});

it('runs every contract case the page runs', () => {
  expect(subsetCases.length).toBeGreaterThanOrEqual(7);
  expect(fullCases.length).toBeGreaterThanOrEqual(5);
});
