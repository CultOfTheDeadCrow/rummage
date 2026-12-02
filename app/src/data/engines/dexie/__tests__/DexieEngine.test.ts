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

describeRepositoryContract('dexie (full)', make, (engine) => (engine as DexieEngine).destroy());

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

describe('dexie history written before D-16', () => {
  it('never lists stored undo rows and does not count them toward a page', async () => {
    const engine = await make();
    try {
      const T = '2026-11-28T10:00:00.000Z';
      const parts = [{ ...FILE.parts[0], partNum: '3002', colorId: 1, quantity: 12 }];
      await engine.sets.addSet({ ...FILE, setNum: 'LEGACY-1', parts }, T);
      const entry = (kind: 'step' | 'undo', from: number, to: number) => ({
        setNum: 'LEGACY-1',
        partNum: '3002',
        colorId: 1,
        partName: 'Brick',
        colorName: 'Blue',
        from,
        to,
        kind,
        at: T,
      });

      // Rows exactly as an older build stored them: 3 real steps, then 12 undo rows on top.
      const ids: number[] = [];
      for (let i = 0; i < 3; i++)
        ids.push(await engine.db.change_log.add(entry('step', i, i + 1) as never));
      for (let i = 0; i < 12; i++) await engine.db.change_log.add(entry('undo', 3, 2) as never);

      const listed = await engine.progress.listChanges('LEGACY-1');
      expect(listed.map((e) => e.id)).toEqual([...ids].reverse());
      expect(listed.every((e) => e.kind !== 'undo')).toBe(true);

      // Paging skips them too: a page of 2 before the newest real step holds the two older ones.
      const older = await engine.progress.listChanges('LEGACY-1', { beforeId: ids[2], limit: 2 });
      expect(older.map((e) => e.id)).toEqual([ids[1], ids[0]]);
    } finally {
      await engine.destroy();
    }
  });
});

describe('dexie migrations (T-02-13)', () => {
  it('keeps a stored set intact when a later version adds a store', async () => {
    const name = `migrate-${counter++}`;

    // A database at the latest shipped version holding TEST1-1 with a found count.
    const latest = createDexieEngine(name);
    await latest.open();
    const parts = [
      { ...FILE.parts[0], partNum: '3001', colorId: 1, quantity: 4 },
      { ...FILE.parts[0], partNum: '3002', colorId: 5, quantity: 2 },
    ];
    await latest.sets.addSet({ ...FILE, setNum: 'TEST1-1', parts }, '2026-11-28T10:00:00.000Z');
    await latest.progress.setFound('TEST1-1', '3001', 1, 3, '2026-11-28T10:01:00.000Z');
    const before = await latest.sets.getSet('TEST1-1');
    const partsBefore = await latest.sets.loadParts('TEST1-1');
    expect(before?.partsFound).toBe(3);
    await latest.close();

    // A test-only version after the latest one adds an empty store; opening upgrades the database.
    const nextVersion = DEXIE_VERSIONS[DEXIE_VERSIONS.length - 1].version + 1;
    const next = new Dexie(name);
    applyVersions(next, [...DEXIE_VERSIONS, { version: nextVersion, stores: { test_only: 'id' } }]);
    try {
      await next.open();
      expect(next.tables.map((t) => t.name)).toContain('test_only');
      expect(await next.table('test_only').count()).toBe(0);
      expect(await next.table('sets').get('TEST1-1')).toEqual(before);
      expect(await next.table('set_parts').where('setNum').equals('TEST1-1').count()).toBe(
        partsBefore.length,
      );
      const found = await next.table('set_parts').get(['TEST1-1', '3001', 1]);
      expect(found.found).toBe(3);
    } finally {
      next.close();
      await Dexie.delete(name);
    }
  });

  it('a version-1 database gains piles and keeps every count', async () => {
    const name = `upgrade-${counter++}`;

    // A phone's database as the Phase 2 build left it: version 1 only, a set row without `piles`.
    const v1 = new Dexie(name);
    applyVersions(v1, [DEXIE_VERSIONS[0]]);
    const setRow = {
      setNum: 'OLD-1',
      name: 'Old set',
      year: 2020,
      imgUrl: null,
      dataVersion: '2026-11-28',
      addedAt: '2026-11-28T10:00:00.000Z',
      updatedAt: '2026-11-28T10:01:00.000Z',
      deletedAt: null,
      onShoppingList: false,
      currentPile: 'blues',
      partsRequired: 6,
      partsFound: 3,
    };
    const partRow = (
      partNum: string,
      colorId: number,
      familyId: string,
      required: number,
      found: number,
    ) => ({
      setNum: 'OLD-1',
      partNum,
      colorId,
      required,
      found,
      name: `Part ${partNum}`,
      colorName: 'Colour',
      colorHex: '0055BF',
      isTrans: false,
      familyId,
      categoryId: 11,
      elementId: null,
      sizeKey: null,
      imgUrl: null,
    });
    await v1.open();
    await v1.table('sets').add(setRow);
    await v1
      .table('set_parts')
      .bulkAdd([
        partRow('3001', 1, 'blues', 4, 3),
        partRow('3002', 1, 'blues', 1, 0),
        partRow('3003', 5, 'reds', 1, 0),
      ]);
    v1.close();

    const engine = createDexieEngine(name);
    try {
      await engine.open();
      const set = await engine.sets.getSet('OLD-1');
      expect(set).toEqual({
        ...setRow,
        piles: [
          { familyId: 'blues', required: 5, found: 3 },
          { familyId: 'reds', required: 1, found: 0 },
        ],
      });
      const rows = await engine.sets.loadParts('OLD-1');
      expect(rows.map((r) => [r.partNum, r.found])).toEqual([
        ['3001', 3],
        ['3002', 0],
        ['3003', 0],
      ]);
      // The upgraded row keeps moving with later taps.
      await engine.progress.setFound('OLD-1', '3003', 5, 1, '2026-11-28T10:02:00.000Z');
      expect((await engine.sets.getSet('OLD-1'))?.piles).toEqual([
        { familyId: 'blues', required: 5, found: 3 },
        { familyId: 'reds', required: 1, found: 1 },
      ]);
    } finally {
      await engine.destroy();
    }
  });

  it('a set row with no entry for the tapped family is recomputed from its part rows', async () => {
    const engine = await make();
    try {
      await engine.sets.addSet(FILE, '2026-11-28T10:00:00.000Z');
      await engine.db.sets.update('REOPEN-1', { piles: [] });
      await engine.progress.setFound('REOPEN-1', '3001', 1, 2, '2026-11-28T10:01:00.000Z');
      expect((await engine.sets.getSet('REOPEN-1'))?.piles).toEqual([
        { familyId: 'blues', required: 4, found: 2 },
      ]);
    } finally {
      await engine.destroy();
    }
  });

  it('adds the change_log and catalog stores in version 2 and leaves version 1 as it shipped', () => {
    expect(DEXIE_VERSIONS[0].stores).toEqual({
      sets: 'setNum',
      set_parts: '[setNum+partNum+colorId],setNum',
      ui_state: 'setNum',
      sync_state: 'id',
    });
    expect(DEXIE_VERSIONS[1].version).toBe(2);
    expect(DEXIE_VERSIONS[1].stores).toEqual({ change_log: '++id,setNum', catalog: 'key' });
  });

  it('adds image_gone in version 3 and leaves versions 1 and 2 as they shipped', () => {
    expect(DEXIE_VERSIONS[1].stores).toEqual({ change_log: '++id,setNum', catalog: 'key' });
    expect(DEXIE_VERSIONS[2]).toEqual({ version: 3, stores: { image_gone: 'url' } });
    expect(DEXIE_VERSIONS[2].upgrade).toBeUndefined();
  });

  it('a version-2 database opens at version 3 and keeps every count', async () => {
    const name = `v2-to-v3-${counter++}`;
    const v2 = new Dexie(name);
    applyVersions(v2, DEXIE_VERSIONS.slice(0, 2));
    await v2.open();
    await v2.table('sets').put({
      setNum: 'V2-1',
      name: 'Old',
      year: 2020,
      imgUrl: null,
      dataVersion: '2026-11-28',
      addedAt: '2026-11-28T10:00:00.000Z',
      updatedAt: '2026-11-28T10:00:00.000Z',
      deletedAt: null,
      partsFound: 7,
      partsRequired: 9,
      currentPile: null,
      piles: [],
      onShoppingList: false,
    });
    v2.close();

    const engine = createDexieEngine(name);
    try {
      await engine.open();
      expect((await engine.sets.getSet('V2-1'))?.partsFound).toBe(7);
      await engine.images.markGone(['/img/x.jpg'], '2026-11-28T10:01:00.000Z');
      expect(await engine.images.listGone(['/img/x.jpg'])).toEqual(['/img/x.jpg']);
      expect(engine.db.tables.map((t) => t.name)).toContain('image_gone');
    } finally {
      await engine.destroy();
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

describe('dexie removeSet tombstone (D-08)', () => {
  it('keeps the set row as a tombstone and deletes the parts, history and hide flag rows', async () => {
    const engine = await make();
    try {
      const T1 = '2026-11-28T10:00:00.000Z';
      const T2 = '2026-11-28T10:05:00.000Z';
      await engine.sets.addSet(FILE, T1);
      await engine.progress.applyChange('REOPEN-1', '3001', 1, { kind: 'step', delta: 1 }, T1);
      await engine.sets.setCurrentPile('REOPEN-1', 'blues');
      await engine.ui.setHideFound('REOPEN-1', true);

      await engine.sets.removeSet('REOPEN-1', T2);

      const row = await engine.db.sets.get('REOPEN-1');
      expect(row).toMatchObject({
        setNum: 'REOPEN-1',
        name: 'Reopen',
        year: 2020,
        addedAt: T1,
        deletedAt: T2,
        updatedAt: T2,
        partsRequired: 4,
        partsFound: 0,
        currentPile: null,
        piles: [],
        onShoppingList: false,
      });
      expect(await engine.db.set_parts.where('setNum').equals('REOPEN-1').count()).toBe(0);
      expect(await engine.db.change_log.where('setNum').equals('REOPEN-1').count()).toBe(0);
      expect(await engine.db.ui_state.get('REOPEN-1')).toBeUndefined();
    } finally {
      await engine.destroy();
    }
  });
});
