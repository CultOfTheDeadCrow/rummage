import 'fake-indexeddb/auto';

import { describeRepositoryContract } from '../../../contract/describeRepositoryContract';
import { subsetCases } from '../../../contract/cases';
import type { SetFile } from '../../../types';
import { createDexieEngine, type DexieEngine } from '../DexieEngine';

// The Dexie spike engine against the shared subset contract, each case on a fresh database name
// that is destroyed afterwards. SQLite cannot run in Jest (RESEARCH Open Question 5); it runs the
// same cases in a real browser on the /spike page.
let counter = 0;

async function make(): Promise<DexieEngine> {
  const engine = createDexieEngine(`contract-${counter++}`);
  await engine.open();
  return engine;
}

describeRepositoryContract('dexie (subset)', make, 'subset', (engine) =>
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
});

it('runs every subset case the page runs', () => {
  expect(subsetCases.length).toBeGreaterThanOrEqual(7);
});
