// Contract cases that every repository implementation must pass: memory and Dexie in Jest, and
// Dexie again in a real browser on the /spike page and in Playwright. No Jest and no Node APIs, so a
// browser page can run them too.

import {
  HISTORY_KEEP,
  type ProgressRepository,
  type Repositories,
  type SetsRepository,
} from '../repositories';
import type { Change, SetFile, SetFilePart, SyncSetEntry } from '../types';

/** The part of Repositories the first group of cases needs: add a set, load a set, write a tap. */
export type SubsetTarget = {
  sets: Pick<SetsRepository, 'addSet' | 'getSet' | 'loadParts'>;
  progress: ProgressRepository;
};

export type ContractCase<T> = { name: string; run(target: T): Promise<void> };

export type CaseResult = { name: string; ok: boolean; error?: string };

const T1 = '2026-11-28T10:00:00.000Z';
const T2 = '2026-11-28T10:05:00.000Z';
const T3 = '2026-11-28T10:10:00.000Z';

function check(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

function checkEqual(actual: unknown, expected: unknown, label: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: expected ${e}, got ${a}`);
}

const KEY_A = '0A0A0A0A0A0A0A0A0A0A0A0A0A';
const KEY_B = '7B7B7B7B7B7B7B7B7B7B7B7B7B';

function foundOf(
  parts: readonly { partNum: string; colorId: number; found: number }[],
  partNum: string,
  colorId: number,
): number | undefined {
  return parts.find((p) => p.partNum === partNum && p.colorId === colorId)?.found;
}

function remoteEntry(over: Partial<SyncSetEntry> = {}): SyncSetEntry {
  return {
    updatedAt: T3,
    deletedAt: null,
    dataVersion: '2026-11-28',
    onShoppingList: false,
    currentPile: null,
    found: [],
    ...over,
  };
}

function part(
  partNum: string,
  colorId: number,
  quantity: number,
  familyId = 'whites',
  imgUrl: string | null = null,
): SetFilePart {
  return {
    partNum,
    name: `Part ${partNum}`,
    colorId,
    colorName: `Colour ${colorId}`,
    colorHex: 'FFFFFF',
    isTrans: false,
    familyId,
    categoryId: 1,
    elementId: null,
    sizeKey: null,
    quantity,
    imgUrl,
  };
}

function file(
  setNum: string,
  name: string,
  parts: SetFilePart[],
  spares: SetFilePart[] = [],
  imgUrl: string | null = null,
): SetFile {
  return { setNum, name, year: 2020, imgUrl, dataVersion: '2026-11-28', parts, spares };
}

// Parts out of order on purpose: string ordering gives '10' < '3001' < '9', then colour ascending.
function test1(): SetFile {
  return file(
    'TEST1-1',
    'Test Set',
    [part('9', 1, 1), part('3001', 5, 2), part('10', 1, 3), part('3001', 1, 1)],
    [part('3022', 0, 1)],
  );
}

// Three families: dark-grays (12), blacks (2), reds (3); one part carries an image.
function syncSet(): SetFile {
  return file('SYNC-1', 'Sync Set', [
    part('32174', 72, 12, 'dark-grays', '/img/a.jpg'),
    part('32062', 0, 2, 'blacks'),
    part('3001', 1, 3, 'reds'),
  ]);
}

function test2(): SetFile {
  return file('TEST2-1', 'Test Set', [part('3001', 1, 1)]);
}

// Two families: reds (quantities 2 and 3) and blues (1).
function twoFamilies(): SetFile {
  return file('PILES-1', 'Pile Set', [
    part('3001', 1, 2, 'reds'),
    part('3002', 1, 3, 'reds'),
    part('3003', 5, 1, 'blues'),
  ]);
}

// 20 distinct parts, quantity 3 each.
function burst(): SetFile {
  return file(
    'BURST-1',
    'Burst Set',
    Array.from({ length: 20 }, (_, i) => part(`P${String(i).padStart(2, '0')}`, 1, 3)),
  );
}

// Three parts: reds 3001 (3 needed) and 3002 (12 needed), blues 3003 (1 needed).
function changesSet(): SetFile {
  return file('CHG-1', 'Change Set', [
    part('3001', 1, 3, 'reds'),
    part('3002', 1, 12, 'reds'),
    part('3003', 5, 1, 'blues'),
  ]);
}

async function rejects(run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run();
    return false;
  } catch {
    return true;
  }
}

const REQUIRED_TEST1 = 7;

export const subsetCases: ContractCase<SubsetTarget>[] = [
  {
    name: 'addSet stores the set row with the required total and a fresh state',
    async run({ sets }) {
      checkEqual(await sets.addSet(test1(), T1), 'added', 'addSet result');
      const set = await sets.getSet('TEST1-1');
      check(set !== null, 'getSet returned null after addSet');
      checkEqual(set!.partsRequired, REQUIRED_TEST1, 'partsRequired');
      checkEqual(set!.partsFound, 0, 'partsFound');
      checkEqual(set!.addedAt, T1, 'addedAt');
      checkEqual(set!.updatedAt, T1, 'updatedAt');
      checkEqual(set!.deletedAt, null, 'deletedAt');
      checkEqual(set!.onShoppingList, false, 'onShoppingList');
      checkEqual(set!.currentPile, null, 'currentPile');
      checkEqual(set!.piles, [{ familyId: 'whites', required: 7, found: 0 }], 'piles');
      checkEqual(set!.name, 'Test Set', 'name');
      checkEqual(set!.dataVersion, '2026-11-28', 'dataVersion');
    },
  },
  {
    name: 'loadParts orders by partNum then colorId and leaves out spares',
    async run({ sets }) {
      await sets.addSet(test1(), T1);
      const rows = await sets.loadParts('TEST1-1');
      checkEqual(
        rows.map((r) => [r.partNum, r.colorId]),
        [
          ['10', 1],
          ['3001', 1],
          ['3001', 5],
          ['9', 1],
        ],
        'row order',
      );
      check(!rows.some((r) => r.partNum === '3022'), 'a spare was stored as a part');
      check(
        rows.every((r) => r.found === 0),
        'a fresh part row has found > 0',
      );
      checkEqual(rows[0].required, 3, 'required comes from quantity');
    },
  },
  {
    name: 'addSet twice gives added then already-present and keeps found counts',
    async run({ sets, progress }) {
      checkEqual(await sets.addSet(test1(), T1), 'added', 'first addSet');
      checkEqual(await progress.setFound('TEST1-1', '10', 1, 2, T2), 2, 'setFound');
      checkEqual(await sets.addSet(test1(), T3), 'already-present', 'second addSet');

      const rows = await sets.loadParts('TEST1-1');
      checkEqual(rows.length, 4, 'row count (no duplicates)');
      checkEqual(rows.find((r) => r.partNum === '10')!.found, 2, 'found survives');
      const set = await sets.getSet('TEST1-1');
      checkEqual(set!.addedAt, T1, 'addedAt unchanged');
      checkEqual(set!.partsFound, 2, 'partsFound unchanged');
    },
  },
  {
    name: 'unknown set and unknown part: null, [] and no change',
    async run({ sets, progress }) {
      checkEqual(await sets.getSet('NOPE-1'), null, 'getSet of an unknown set');
      checkEqual(await sets.loadParts('NOPE-1'), [], 'loadParts of an unknown set');
      checkEqual(await progress.setFound('NOPE-1', '10', 1, 1, T2), null, 'setFound, unknown set');

      await sets.addSet(test1(), T1);
      const before = await sets.getSet('TEST1-1');
      checkEqual(
        await progress.setFound('TEST1-1', '10', 99, 1, T2),
        null,
        'setFound, unknown part',
      );
      checkEqual(await sets.getSet('TEST1-1'), before, 'set row after a failed setFound');
    },
  },
  {
    name: 'setFound clamps to 0..required and moves partsFound and updatedAt',
    async run({ sets, progress }) {
      await sets.addSet(test1(), T1);

      checkEqual(await progress.setFound('TEST1-1', '10', 1, 3, T2), 3, 'a count within range');
      checkEqual((await sets.getSet('TEST1-1'))!.partsFound, 3, 'partsFound after the first tap');

      checkEqual(await progress.setFound('TEST1-1', '3001', 5, 99, T2), 2, 'above required');
      checkEqual((await sets.getSet('TEST1-1'))!.partsFound, 5, 'partsFound after clamping up');

      checkEqual(await progress.setFound('TEST1-1', '3001', 5, -5, T3), 0, 'below zero');
      const set = await sets.getSet('TEST1-1');
      const rows = await sets.loadParts('TEST1-1');
      checkEqual(
        rows.find((r) => r.partNum === '3001' && r.colorId === 5)!.found,
        0,
        'stored found after clamping down',
      );
      checkEqual(
        set!.partsFound,
        rows.reduce((sum, r) => sum + r.found, 0),
        'partsFound is the sum',
      );
      checkEqual(set!.updatedAt, T3, 'updatedAt is the tap timestamp');
    },
  },
  {
    name: 'setFound with a count equal to the stored one changes nothing, updatedAt included',
    async run({ sets, progress }) {
      await sets.addSet(test1(), T1);
      checkEqual(await progress.setFound('TEST1-1', '10', 1, 2, T2), 2, 'first setFound');
      checkEqual(await progress.setFound('TEST1-1', '10', 1, 2, T3), 2, 'same count again');
      const set = await sets.getSet('TEST1-1');
      checkEqual(set!.updatedAt, T2, 'updatedAt stays at the first write');
      checkEqual(set!.partsFound, 2, 'partsFound');
    },
  },
  {
    name: 'setFound rejects a count that is not finite and truncates a fraction',
    async run({ sets, progress }) {
      await sets.addSet(test1(), T1);
      for (const bad of [NaN, Infinity, -Infinity]) {
        let rejected = false;
        try {
          await progress.setFound('TEST1-1', '10', 1, bad, T2);
        } catch {
          rejected = true;
        }
        check(rejected, `setFound resolved for ${bad}`);
      }
      const untouched = await sets.getSet('TEST1-1');
      checkEqual(untouched!.partsFound, 0, 'partsFound after rejected counts');
      checkEqual(untouched!.updatedAt, T1, 'updatedAt after rejected counts');

      checkEqual(await progress.setFound('TEST1-1', '10', 1, 2.7, T2), 2, 'fraction truncated');
      const rows = await sets.loadParts('TEST1-1');
      checkEqual(rows.find((r) => r.partNum === '10')!.found, 2, 'stored found is an integer');
      checkEqual((await sets.getSet('TEST1-1'))!.partsFound, 2, 'partsFound is an integer');
    },
  },
  {
    name: 'a part row that cannot be written leaves no set row and no part rows',
    async run({ sets }) {
      const bad = test1();
      (bad.parts[1] as unknown as { colorId: unknown }).colorId = null;
      let rejected = false;
      try {
        await sets.addSet(bad, T1);
      } catch {
        rejected = true;
      }
      check(rejected, 'addSet resolved although a part has no colorId');
      checkEqual(await sets.getSet('TEST1-1'), null, 'getSet after the failed addSet');
      checkEqual(await sets.loadParts('TEST1-1'), [], 'loadParts after the failed addSet');
    },
  },
  {
    name: '20 setFound calls fired without awaiting all land',
    async run({ sets, progress }) {
      await sets.addSet(burst(), T1);
      const rows = await sets.loadParts('BURST-1');
      checkEqual(rows.length, 20, 'burst set row count');

      const results = await Promise.all(
        rows.map((r, i) => progress.setFound('BURST-1', r.partNum, r.colorId, (i % 3) + 1, T2)),
      );
      checkEqual(
        results,
        rows.map((_, i) => (i % 3) + 1),
        'returned values',
      );

      const after = await sets.loadParts('BURST-1');
      const sum = after.reduce((total, r) => total + r.found, 0);
      checkEqual(
        sum,
        results.reduce((total: number, n) => total + (n ?? 0), 0),
        'sum of found',
      );
      checkEqual((await sets.getSet('BURST-1'))!.partsFound, sum, 'partsFound equals the sum');
    },
  },
  {
    name: 'addSet stores per-family totals sorted by family id, found 0',
    async run({ sets }) {
      await sets.addSet(twoFamilies(), T1);
      const set = await sets.getSet('PILES-1');
      checkEqual(
        set!.piles,
        [
          { familyId: 'blues', required: 1, found: 0 },
          { familyId: 'reds', required: 5, found: 0 },
        ],
        'piles',
      );
    },
  },
  {
    name: 'setFound moves only that family pile and partsFound by the clamped delta',
    async run({ sets, progress }) {
      await sets.addSet(twoFamilies(), T1);

      checkEqual(
        await progress.setFound('PILES-1', '3002', 1, 99, T2),
        3,
        'clamped up to required',
      );
      let set = await sets.getSet('PILES-1');
      checkEqual(
        set!.piles,
        [
          { familyId: 'blues', required: 1, found: 0 },
          { familyId: 'reds', required: 5, found: 3 },
        ],
        'piles after the reds tap',
      );
      checkEqual(set!.partsFound, 3, 'partsFound after the reds tap');

      checkEqual(await progress.setFound('PILES-1', '3003', 5, 1, T3), 1, 'a blues tap');
      checkEqual(await progress.setFound('PILES-1', '3002', 1, 1, T3), 1, 'reds back down to 1');
      set = await sets.getSet('PILES-1');
      checkEqual(
        set!.piles,
        [
          { familyId: 'blues', required: 1, found: 1 },
          { familyId: 'reds', required: 5, found: 1 },
        ],
        'piles after a blues tap and a reds decrement',
      );
      checkEqual(set!.partsFound, 2, 'partsFound is the sum of the piles');
    },
  },
  {
    name: 'setFound with an unchanged count changes no pile',
    async run({ sets, progress }) {
      await sets.addSet(twoFamilies(), T1);
      await progress.setFound('PILES-1', '3001', 1, 2, T2);
      await progress.setFound('PILES-1', '3001', 1, 2, T3);
      const set = await sets.getSet('PILES-1');
      checkEqual(
        set!.piles.find((p) => p.familyId === 'reds'),
        { familyId: 'reds', required: 5, found: 2 },
        'reds pile',
      );
    },
  },
  {
    name: 'applyChange step +1 stores the count, a history entry, the pile total and updatedAt',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      const result = await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      checkEqual(result?.found, 1, 'found after the step');
      checkEqual(result?.entry?.from, 0, 'entry from');
      checkEqual(result?.entry?.to, 1, 'entry to');
      checkEqual(result?.entry?.kind, 'step', 'entry kind');
      checkEqual(result?.entry?.partName, 'Part 3001', 'entry partName');
      checkEqual(result?.entry?.colorName, 'Colour 1', 'entry colorName');
      checkEqual(result?.entry?.at, T2, 'entry at');

      const set = await sets.getSet('CHG-1');
      checkEqual(set!.partsFound, 1, 'partsFound');
      checkEqual(set!.updatedAt, T2, 'updatedAt');
      checkEqual(
        set!.piles.find((p) => p.familyId === 'reds'),
        { familyId: 'reds', required: 15, found: 1 },
        'reds pile',
      );
      const row = (await sets.loadParts('CHG-1')).find((r) => r.partNum === '3001');
      checkEqual(row!.found, 1, 'stored part count');
    },
  },
  {
    name: 'applyChange that changes nothing returns the count with no entry and stores nothing',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      const before = await sets.getSet('CHG-1');

      const atZero = await progress.applyChange(
        'CHG-1',
        '3001',
        1,
        { kind: 'step', delta: -1 },
        T2,
      );
      checkEqual(atZero?.found, 0, 'found, step -1 at 0');
      checkEqual(atZero?.entry, null, 'entry, step -1 at 0');

      await progress.applyChange('CHG-1', '3003', 5, { kind: 'step', delta: 1 }, T2);
      const afterOne = await sets.getSet('CHG-1');
      const atMax = await progress.applyChange('CHG-1', '3003', 5, { kind: 'step', delta: 1 }, T3);
      checkEqual(atMax?.found, 1, 'found, step +1 at required');
      checkEqual(atMax?.entry, null, 'entry, step +1 at required');

      checkEqual(await sets.getSet('CHG-1'), afterOne, 'set row after the unchanged calls');
      checkEqual(before!.updatedAt, T1, 'updatedAt before any change');
      checkEqual((await progress.listChanges('CHG-1')).length, 1, 'only the real change is logged');
    },
  },
  {
    name: 'applyChange fill and undo clamp to 0..required; bad deltas reject and store nothing',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);

      const fill = await progress.applyChange('CHG-1', '3001', 1, { kind: 'fill' }, T2);
      checkEqual(fill?.found, 3, 'found after a fill');
      checkEqual(fill?.entry?.from, 1, 'fill from');
      checkEqual(fill?.entry?.to, 3, 'fill to');
      checkEqual(fill?.entry?.kind, 'fill', 'fill kind');

      const undo = await progress.applyChange(
        'CHG-1',
        '3001',
        1,
        { kind: 'undo', delta: -5, entryId: fill!.entry!.id },
        T3,
      );
      checkEqual(undo?.found, 0, 'found after an undo clamped at 0');
      checkEqual(undo?.entry, null, 'an undo writes no entry');

      const before = await sets.getSet('CHG-1');
      const logged = (await progress.listChanges('CHG-1')).length;
      const bad = [
        { kind: 'undo', delta: 2.5, entryId: 1 },
        { kind: 'undo', delta: NaN, entryId: 1 },
        { kind: 'step', delta: 2 },
      ] as const;
      for (const change of bad) {
        check(
          await rejects(() =>
            progress.applyChange('CHG-1', '3001', 1, change as unknown as Change, T3),
          ),
          `applyChange resolved for ${JSON.stringify(change)}`,
        );
      }
      checkEqual(await sets.getSet('CHG-1'), before, 'set row after the rejected changes');
      checkEqual((await progress.listChanges('CHG-1')).length, logged, 'history after rejections');
    },
  },
  {
    name: 'applyChange on an unknown set or part is null; listChanges of an unknown set is []',
    async run({ sets, progress }) {
      checkEqual(
        await progress.applyChange('NOPE-1', '3001', 1, { kind: 'step', delta: 1 }, T2),
        null,
        'unknown set',
      );
      checkEqual(await progress.listChanges('NOPE-1'), [], 'listChanges of an unknown set');

      await sets.addSet(changesSet(), T1);
      checkEqual(
        await progress.applyChange('CHG-1', '9999', 1, { kind: 'step', delta: 1 }, T2),
        null,
        'unknown part',
      );
      checkEqual(
        await progress.applyChange('CHG-1', '9999', 1, { kind: 'undo', delta: -1, entryId: 1 }, T2),
        null,
        'undo of an unknown part',
      );
    },
  },
  {
    name: 'listChanges pages newest first by id: 10, then the next 10 before an id, limit honoured',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      // 25 entries on 3002 (12 needed): up, down, up, ... so every step changes the count.
      for (let i = 0; i < 25; i++) {
        const delta = i % 2 === 0 ? 1 : -1;
        await progress.applyChange('CHG-1', '3002', 1, { kind: 'step', delta }, T2);
      }
      const first = await progress.listChanges('CHG-1');
      checkEqual(first.length, 10, 'the first page holds 10 entries');
      check(
        first.every((e, i) => i === 0 || e.id < first[i - 1].id),
        'ids fall from the newest entry down',
      );

      const second = await progress.listChanges('CHG-1', { beforeId: first[9].id });
      checkEqual(second.length, 10, 'the second page holds the next 10');
      check(second[0].id < first[9].id, 'the second page is older than the first');
      const third = await progress.listChanges('CHG-1', { beforeId: second[9].id });
      checkEqual(third.length, 5, 'the last page holds what is left');
      const fourth = await progress.listChanges('CHG-1', { beforeId: third[4].id });
      checkEqual(fourth, [], 'nothing is older than the oldest entry');

      const ids = [...first, ...second, ...third].map((e) => e.id);
      checkEqual(new Set(ids).size, 25, 'no entry appears on two pages');
      checkEqual(
        (await progress.listChanges('CHG-1', { limit: 3 })).map((e) => e.id),
        ids.slice(0, 3),
        'limit 3',
      );
      checkEqual(
        (await progress.listChanges('CHG-1', { limit: 4, beforeId: first[9].id })).map((e) => e.id),
        ids.slice(10, 14),
        'limit with beforeId',
      );
    },
  },
  {
    name: 'a set keeps exactly its newest 200 entries after 205 steps',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      await sets.addSet(burst(), T1);
      await progress.applyChange('BURST-1', 'P00', 1, { kind: 'step', delta: 1 }, T2);
      const newest: number[] = [];
      for (let i = 0; i < 205; i++) {
        const delta = i % 2 === 0 ? 1 : -1;
        const result = await progress.applyChange('CHG-1', '3002', 1, { kind: 'step', delta }, T2);
        newest.push(result!.entry!.id);
      }
      const kept = await progress.listChanges('CHG-1', { limit: 1000 });
      checkEqual(kept.length, 200, 'entries kept');
      checkEqual(
        kept.map((e) => e.id),
        newest.slice(5).reverse(),
        'the newest 200 are the ones kept',
      );
      checkEqual((await progress.listChanges('BURST-1')).length, 1, 'another set is untouched');
    },
  },
  {
    name: 'undo deletes the entry it undoes, moves the count back and writes no entry',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      const one = await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      const two = await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      const other = await progress.applyChange('CHG-1', '3002', 1, { kind: 'step', delta: 1 }, T2);

      const undone = await progress.applyChange(
        'CHG-1',
        '3001',
        1,
        { kind: 'undo', delta: -1, entryId: two!.entry!.id },
        T3,
      );
      checkEqual(undone?.found, 1, 'found after the undo');
      checkEqual(undone?.entry, null, 'an undo writes no entry');
      checkEqual(
        (await progress.listChanges('CHG-1')).map((e) => e.id),
        [other!.entry!.id, one!.entry!.id],
        'only the undone entry is gone',
      );
      const set = await sets.getSet('CHG-1');
      checkEqual(set!.partsFound, 2, 'partsFound');
      checkEqual(set!.updatedAt, T3, 'updatedAt');
      checkEqual(
        set!.piles.find((p) => p.familyId === 'reds'),
        { familyId: 'reds', required: 15, found: 2 },
        'reds pile',
      );
      const row = (await sets.loadParts('CHG-1')).find((r) => r.partNum === '3001');
      checkEqual(row!.found, 1, 'stored part count');
    },
  },
  {
    name: 'undo clamps to 0..required and still deletes the entry',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      const up = await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      const fill = await progress.applyChange('CHG-1', '3001', 1, { kind: 'fill' }, T2);
      checkEqual(fill?.found, 3, 'filled');

      // +5 would pass required (3): the count stays at 3, the entry is still deleted.
      const above = await progress.applyChange(
        'CHG-1',
        '3001',
        1,
        { kind: 'undo', delta: 5, entryId: up!.entry!.id },
        T3,
      );
      checkEqual(above?.found, 3, 'clamped at required');
      check(
        !(await progress.listChanges('CHG-1')).some((e) => e.id === up!.entry!.id),
        'the undone entry is deleted although the count did not move',
      );

      // -9 would pass 0: the count goes to 0 and the entry is deleted.
      const below = await progress.applyChange(
        'CHG-1',
        '3001',
        1,
        { kind: 'undo', delta: -9, entryId: fill!.entry!.id },
        T3,
      );
      checkEqual(below?.found, 0, 'clamped at 0');
      checkEqual(await progress.listChanges('CHG-1'), [], 'both entries are gone');
    },
  },
  {
    name: 'undo of an entry that is gone or belongs to another part changes nothing',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      const mine = await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      const theirs = await progress.applyChange('CHG-1', '3002', 1, { kind: 'step', delta: 1 }, T2);
      const setBefore = await sets.getSet('CHG-1');
      const logBefore = await progress.listChanges('CHG-1');

      const missing = await progress.applyChange(
        'CHG-1',
        '3001',
        1,
        { kind: 'undo', delta: -1, entryId: 9999 },
        T3,
      );
      checkEqual(missing, { found: 1, entry: null }, 'an entry that does not exist');
      const wrongPart = await progress.applyChange(
        'CHG-1',
        '3001',
        1,
        { kind: 'undo', delta: -1, entryId: theirs!.entry!.id },
        T3,
      );
      checkEqual(wrongPart, { found: 1, entry: null }, 'an entry of another part');

      checkEqual(await sets.getSet('CHG-1'), setBefore, 'set row (count, updatedAt) unchanged');
      checkEqual(await progress.listChanges('CHG-1'), logBefore, 'entries unchanged');
      check(
        logBefore.some((e) => e.id === mine!.entry!.id),
        'the real entry is still there',
      );
    },
  },
  {
    name: 'a second undo of the same entry changes nothing',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      const two = await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      const undo = { kind: 'undo', delta: -1, entryId: two!.entry!.id } as const;

      const first = await progress.applyChange('CHG-1', '3001', 1, undo, T3);
      checkEqual(first?.found, 1, 'first undo');
      const setAfterFirst = await sets.getSet('CHG-1');
      const logAfterFirst = await progress.listChanges('CHG-1');

      const again = await progress.applyChange('CHG-1', '3001', 1, undo, T3);
      checkEqual(again, { found: 1, entry: null }, 'second undo');
      checkEqual(await sets.getSet('CHG-1'), setAfterFirst, 'set row after the second undo');
      checkEqual(await progress.listChanges('CHG-1'), logAfterFirst, 'entries after the second');
    },
  },
  {
    name: 'an undo with a bad delta or an entryId that is not a positive integer rejects',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      const step = await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      const id = step!.entry!.id;
      const before = await sets.getSet('CHG-1');
      const logBefore = await progress.listChanges('CHG-1');

      const bad = [
        { kind: 'undo', delta: -1, entryId: 0 },
        { kind: 'undo', delta: -1, entryId: -3 },
        { kind: 'undo', delta: -1, entryId: 1.5 },
        { kind: 'undo', delta: -1, entryId: NaN },
        { kind: 'undo', delta: -1, entryId: Infinity },
        { kind: 'undo', delta: -1 },
        { kind: 'undo', delta: 0.5, entryId: id },
      ];
      for (const change of bad) {
        check(
          await rejects(() =>
            progress.applyChange('CHG-1', '3001', 1, change as unknown as Change, T3),
          ),
          `applyChange resolved for ${JSON.stringify(change)}`,
        );
      }
      checkEqual(await sets.getSet('CHG-1'), before, 'set row after the rejected undos');
      checkEqual(await progress.listChanges('CHG-1'), logBefore, 'entries after the rejections');
    },
  },
  {
    name: '20 applyChange calls fired without awaiting all land',
    async run({ sets, progress }) {
      await sets.addSet(burst(), T1);
      const rows = await sets.loadParts('BURST-1');
      await Promise.all(
        rows.map((r) =>
          progress.applyChange('BURST-1', r.partNum, r.colorId, { kind: 'step', delta: 1 }, T2),
        ),
      );
      const after = await sets.loadParts('BURST-1');
      checkEqual(
        after.map((r) => r.found),
        rows.map(() => 1),
        'every part stepped once',
      );
      checkEqual((await sets.getSet('BURST-1'))!.partsFound, 20, 'partsFound equals the sum');
      checkEqual((await progress.listChanges('BURST-1')).length, 10, 'history holds the newest 10');
    },
  },
  {
    name: 'a set row returned by getSet cannot change the stored piles',
    async run({ sets }) {
      await sets.addSet(twoFamilies(), T1);
      const first = await sets.getSet('PILES-1');
      first!.piles[0].found = 99;
      const second = await sets.getSet('PILES-1');
      checkEqual(second!.piles[0].found, 0, 'stored piles after mutating a returned row');
    },
  },
];

export const fullCases: ContractCase<Repositories>[] = [
  {
    name: 'listSets on an empty store is []',
    async run({ sets }) {
      checkEqual(await sets.listSets(), [], 'listSets');
    },
  },
  {
    name: 'listSets orders by addedAt descending, then setNum ascending',
    async run({ sets }) {
      await sets.addSet(test2(), T1); // TEST2-1 first, older
      await sets.addSet(test1(), T2);
      await sets.addSet(burst(), T2); // same addedAt as TEST1-1
      checkEqual(
        (await sets.listSets()).map((s) => s.setNum),
        ['BURST-1', 'TEST1-1', 'TEST2-1'],
        'order: newest first, then setNum ascending',
      );
    },
  },
  {
    name: 'two sets with the same name both appear',
    async run({ sets }) {
      await sets.addSet(test1(), T1);
      await sets.addSet(test2(), T1);
      const list = await sets.listSets();
      checkEqual(list.length, 2, 'both sets listed');
      checkEqual(
        list.map((s) => s.name),
        ['Test Set', 'Test Set'],
        'names',
      );
    },
  },
  {
    name: 'catalog.get on an empty store is null',
    async run({ catalog }) {
      checkEqual(await catalog.get(), null, 'catalog.get');
    },
  },
  {
    name: 'catalog.put then get returns an equal catalog, and a second put replaces the first',
    async run({ catalog }) {
      const first = {
        families: [{ id: 'reds', name: 'Reds', swatchHex: 'C91A09', sortOrder: 1 }],
        categories: [{ id: 11, name: 'Bricks', sortOrder: 1 }],
        fetchedAt: T1,
      };
      await catalog.put(first);
      checkEqual(await catalog.get(), first, 'catalog after the first put');

      const second = { families: [], categories: [], fetchedAt: T2 };
      await catalog.put(second);
      checkEqual(await catalog.get(), second, 'catalog after the second put');
    },
  },
  {
    name: 'ui.getHideFound is false for a set with nothing stored',
    async run({ ui }) {
      checkEqual(await ui.getHideFound('NOPE-1'), false, 'getHideFound of an unknown set');
    },
  },
  {
    name: 'ui.setHideFound is read back per set, and false again after switching it off',
    async run({ ui }) {
      await ui.setHideFound('TEST1-1', true);
      checkEqual(await ui.getHideFound('TEST1-1'), true, 'getHideFound after on');
      checkEqual(await ui.getHideFound('TEST2-1'), false, 'another set stays off');
      await ui.setHideFound('TEST1-1', false);
      checkEqual(await ui.getHideFound('TEST1-1'), false, 'getHideFound after off');
    },
  },
  {
    name: 'ui.setHideFound leaves the set row, its updatedAt included, unchanged',
    async run({ sets, ui }) {
      await sets.addSet(test1(), T1);
      const before = await sets.getSet('TEST1-1');
      await ui.setHideFound('TEST1-1', true);
      checkEqual(await sets.getSet('TEST1-1'), before, 'set row after setHideFound');
      checkEqual(before!.updatedAt, T1, 'updatedAt');
    },
  },
  {
    name: 'ui.getPileSort is the catalog order for a set with nothing stored',
    async run({ ui }) {
      checkEqual(await ui.getPileSort('NOPE-1'), 'catalog', 'getPileSort of an unknown set');
    },
  },
  {
    name: 'ui.setPileSort is read back per set',
    async run({ ui }) {
      await ui.setPileSort('TEST1-1', 'a-z');
      checkEqual(await ui.getPileSort('TEST1-1'), 'a-z', 'getPileSort after a-z');
      checkEqual(await ui.getPileSort('TEST2-1'), 'catalog', 'another set stays on the catalog');
      await ui.setPileSort('TEST1-1', 'fewest-left');
      checkEqual(await ui.getPileSort('TEST1-1'), 'fewest-left', 'getPileSort after fewest-left');
    },
  },
  {
    name: 'ui.setHideFound keeps the stored pile order and ui.setPileSort keeps Hide found',
    async run({ ui }) {
      await ui.setPileSort('TEST1-1', 'a-z');
      await ui.setHideFound('TEST1-1', true);
      checkEqual(await ui.getPileSort('TEST1-1'), 'a-z', 'pile order after setHideFound');
      checkEqual(await ui.getHideFound('TEST1-1'), true, 'Hide found after setHideFound');

      await ui.setPileSort('TEST1-1', 'most-left');
      checkEqual(await ui.getHideFound('TEST1-1'), true, 'Hide found after setPileSort');
      checkEqual(await ui.getPileSort('TEST1-1'), 'most-left', 'pile order after setPileSort');
    },
  },
  {
    name: 'ui.setPileSort leaves the set row, its updatedAt included, unchanged',
    async run({ sets, ui }) {
      await sets.addSet(test1(), T1);
      const before = await sets.getSet('TEST1-1');
      await ui.setPileSort('TEST1-1', 'most-left');
      checkEqual(await sets.getSet('TEST1-1'), before, 'set row after setPileSort');
      checkEqual(before!.updatedAt, T1, 'updatedAt');
    },
  },
  {
    name: 'removeSet clears the stored pile order together with the Hide found flag',
    async run({ sets, ui }) {
      await sets.addSet(changesSet(), T1);
      await ui.setPileSort('CHG-1', 'a-z');
      await ui.setHideFound('CHG-1', true);
      await sets.removeSet('CHG-1', T3);
      checkEqual(await ui.getPileSort('CHG-1'), 'catalog', 'the pile order is gone');
      checkEqual(await ui.getHideFound('CHG-1'), false, 'the Hide found flag is gone');
    },
  },
  {
    name: 'sets.setCurrentPile stores the pile and leaves updatedAt and every count unchanged',
    async run({ sets, progress }) {
      await sets.addSet(test1(), T1);
      await progress.setFound('TEST1-1', '3001', 5, 2, T2);
      const before = await sets.getSet('TEST1-1');
      const partsBefore = await sets.loadParts('TEST1-1');
      await sets.setCurrentPile('TEST1-1', 'whites');
      const after = await sets.getSet('TEST1-1');
      checkEqual(after!.currentPile, 'whites', 'currentPile after setCurrentPile');
      checkEqual({ ...after, currentPile: null }, { ...before, currentPile: null }, 'set row');
      checkEqual(after!.updatedAt, before!.updatedAt, 'updatedAt');
      checkEqual(await sets.loadParts('TEST1-1'), partsBefore, 'part rows');
      checkEqual(
        (await sets.listSets()).find((s) => s.setNum === 'TEST1-1')!.currentPile,
        'whites',
        'currentPile in the list',
      );
    },
  },
  {
    name: 'sets.setCurrentPile replaces the stored pile, and null clears it',
    async run({ sets, progress }) {
      await sets.addSet(test1(), T1);
      await sets.addSet(test2(), T1);
      await progress.setFound('TEST1-1', '3001', 5, 2, T2);
      await sets.setCurrentPile('TEST1-1', 'whites');
      await sets.setCurrentPile('TEST1-1', 'reds');
      checkEqual((await sets.getSet('TEST1-1'))!.currentPile, 'reds', 'replaced');
      checkEqual((await sets.getSet('TEST2-1'))!.currentPile, null, 'another set is untouched');
      await sets.setCurrentPile('TEST1-1', null);
      checkEqual((await sets.getSet('TEST1-1'))!.currentPile, null, 'cleared');
    },
  },
  {
    name: 'sets.setCurrentPile stores nothing for a set that has never been counted (CR-01)',
    async run({ sets }) {
      await sets.addSet(test1(), T1);
      await sets.setCurrentPile('TEST1-1', 'whites');
      const set = await sets.getSet('TEST1-1');
      checkEqual(set!.currentPile, null, 'currentPile stays empty');
      checkEqual(set!.updatedAt, T1, 'updatedAt');
    },
  },
  {
    name: 'the first count stores the counted part pile and un-counting to zero keeps it (CR-01)',
    async run({ sets, progress }) {
      await sets.addSet(syncSet(), T1);
      await progress.setFound('SYNC-1', '3001', 1, 1, T2);
      checkEqual((await sets.getSet('SYNC-1'))!.currentPile, 'reds', 'pile after the first count');
      await sets.setCurrentPile('SYNC-1', 'blacks');
      checkEqual(
        (await sets.getSet('SYNC-1'))!.currentPile,
        'blacks',
        'pile after opening another',
      );
      await progress.setFound('SYNC-1', '3001', 1, 0, T3);
      const reset = await sets.getSet('SYNC-1');
      checkEqual(reset!.partsFound, 0, 'partsFound after the reset');
      checkEqual(reset!.currentPile, 'blacks', 'the pile survives a reset to zero');

      await sets.addSet(test1(), T1);
      const rows = await sets.loadParts('TEST1-1');
      const target = rows.find((r) => r.partNum === '3001' && r.colorId === 5)!;
      await progress.applyChange('TEST1-1', '3001', 5, { kind: 'step', delta: 1 }, T2);
      checkEqual(
        (await sets.getSet('TEST1-1'))!.currentPile,
        target.familyId,
        'pile after the first step',
      );
    },
  },
  {
    name: 'sets.setCurrentPile for an unknown set changes nothing and resolves',
    async run({ sets }) {
      await sets.addSet(test1(), T1);
      const before = await sets.listSets();
      await sets.setCurrentPile('NOPE-1', 'whites');
      checkEqual(await sets.listSets(), before, 'listSets');
      checkEqual(await sets.getSet('NOPE-1'), null, 'no row appears');
    },
  },
  {
    name: 'syncState.get on an empty store is all null with sync on',
    async run({ syncState }) {
      checkEqual(
        await syncState.get(),
        { syncKey: null, lastSyncedAt: null, lastError: null, syncEnabled: true, inviteCode: null },
        'empty sync state',
      );
    },
  },
  {
    name: 'syncState.update returns and stores the merged state',
    async run({ syncState }) {
      const returned = await syncState.update({ lastError: 'x' });
      const expected = {
        syncKey: null,
        lastSyncedAt: null,
        lastError: 'x',
        syncEnabled: true,
        inviteCode: null,
      };
      checkEqual(returned, expected, 'update result');
      checkEqual(await syncState.get(), expected, 'get after update');
    },
  },
  {
    name: 'removeSet makes the set invisible: listSets, getSet, loadParts, listChanges, hide flag',
    async run({ sets, progress, ui }) {
      await sets.addSet(changesSet(), T1);
      await sets.addSet(test2(), T1);
      await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      await ui.setHideFound('CHG-1', true);

      const removed = await sets.removeSet('CHG-1', T3);
      checkEqual(removed?.setNum, 'CHG-1', 'removeSet result');
      checkEqual(
        (await sets.listSets()).map((s) => s.setNum),
        ['TEST2-1'],
        'listSets omits the removed set',
      );
      checkEqual(await sets.getSet('CHG-1'), null, 'getSet of a removed set');
      checkEqual(await sets.loadParts('CHG-1'), [], 'loadParts of a removed set');
      checkEqual(await progress.listChanges('CHG-1'), [], 'listChanges of a removed set');
      checkEqual(await ui.getHideFound('CHG-1'), false, 'the Hide found flag is gone');
    },
  },
  {
    name: 'removeSet then addSet of the same file starts fresh and lists the set first',
    async run({ sets, progress }) {
      await sets.addSet(changesSet(), T1);
      await progress.applyChange('CHG-1', '3001', 1, { kind: 'fill' }, T2);
      await sets.setCurrentPile('CHG-1', 'reds');
      await sets.removeSet('CHG-1', T2);
      await sets.addSet(test2(), T2);

      checkEqual(await sets.addSet(changesSet(), T3), 'added', 'addSet after removeSet');
      const set = await sets.getSet('CHG-1');
      checkEqual(set!.partsFound, 0, 'partsFound');
      checkEqual(set!.addedAt, T3, 'addedAt is the new time');
      checkEqual(set!.updatedAt, T3, 'updatedAt is the new time');
      checkEqual(set!.deletedAt, null, 'deletedAt');
      checkEqual(set!.currentPile, null, 'currentPile');
      checkEqual(
        set!.piles,
        [
          { familyId: 'blues', required: 1, found: 0 },
          { familyId: 'reds', required: 15, found: 0 },
        ],
        'piles',
      );
      const rows = await sets.loadParts('CHG-1');
      checkEqual(rows.length, 3, 'part row count');
      check(
        rows.every((r) => r.found === 0),
        'every part found is 0',
      );
      checkEqual(
        (await sets.listSets()).map((s) => s.setNum),
        ['CHG-1', 'TEST2-1'],
        'the re-added set is listed first',
      );
      checkEqual(await sets.addSet(changesSet(), T3), 'already-present', 'a live set again');
    },
  },
  {
    name: 'removeSet of an unknown or an already removed set is null and changes nothing',
    async run({ sets }) {
      checkEqual(await sets.removeSet('NOPE-1', T2), null, 'unknown set');
      await sets.addSet(test1(), T1);
      await sets.addSet(test2(), T1);
      checkEqual((await sets.removeSet('TEST1-1', T2))?.setNum, 'TEST1-1', 'first removal');

      const listBefore = await sets.listSets();
      const partsBefore = await sets.loadParts('TEST2-1');
      checkEqual(await sets.removeSet('TEST1-1', T3), null, 'second removal');
      checkEqual(await sets.removeSet('NOPE-1', T3), null, 'unknown set again');
      checkEqual(await sets.listSets(), listBefore, 'listSets after the null removals');
      checkEqual(await sets.loadParts('TEST2-1'), partsBefore, 'another set after them');
    },
  },
  {
    name: 'removeSet leaves another set rows, counts and history untouched',
    async run({ sets, progress, ui }) {
      await sets.addSet(changesSet(), T1);
      await sets.addSet(twoFamilies(), T1);
      await progress.applyChange('CHG-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
      await progress.applyChange('PILES-1', '3002', 1, { kind: 'fill' }, T2);
      await ui.setHideFound('PILES-1', true);

      const setBefore = await sets.getSet('PILES-1');
      const partsBefore = await sets.loadParts('PILES-1');
      const changesBefore = await progress.listChanges('PILES-1');

      await sets.removeSet('CHG-1', T3);
      checkEqual(await sets.getSet('PILES-1'), setBefore, 'set row of the other set');
      checkEqual(await sets.loadParts('PILES-1'), partsBefore, 'part rows of the other set');
      checkEqual(await progress.listChanges('PILES-1'), changesBefore, 'history of the other set');
      checkEqual(await ui.getHideFound('PILES-1'), true, 'hide flag of the other set');
    },
  },
  {
    name: 'removeSet returns the image URLs no live set uses, once each, in code-unit order',
    async run({ sets }) {
      await sets.addSet(
        file(
          'IMG-A',
          'Set A',
          [
            part('1', 1, 1, 'whites', '/img/shared.jpg'),
            part('2', 1, 1, 'whites', '/img/a.jpg'),
            part('3', 1, 1, 'whites', '/img/shared.jpg'),
            part('4', 1, 1, 'whites', null),
            part('5', 1, 1, 'whites', '/img/shared-with-c.jpg'),
          ],
          [],
          '/img/sets/A.jpg',
        ),
        T1,
      );
      await sets.addSet(file('IMG-B', 'Set B', [part('1', 1, 1, 'whites', '/img/shared.jpg')]), T1);
      await sets.addSet(
        file(
          'IMG-C',
          'Set C',
          [part('1', 1, 1, 'whites', '/img/shared-with-c.jpg')],
          [],
          '/img/sets/C.jpg',
        ),
        T1,
      );

      // C is removed first: A still uses the part image they share, so only C's set image is unused.
      const c = await sets.removeSet('IMG-C', T2);
      checkEqual(c?.unusedImageUrls, ['/img/sets/C.jpg'], 'set C');

      // Now only the removed C also had that image, and a removed set keeps nothing alive.
      const a = await sets.removeSet('IMG-A', T3);
      checkEqual(
        a?.unusedImageUrls,
        ['/img/a.jpg', '/img/sets/A.jpg', '/img/shared-with-c.jpg'],
        'set A: shared with B is kept, the rest is unused',
      );
    },
  },
  {
    name: 'images: listGone of unmarked URLs gives [] and marks come back in code-unit order',
    async run({ images }) {
      checkEqual(await images.listGone(['/img/a.jpg']), [], 'nothing marked yet');
      checkEqual(await images.listGone([]), [], 'empty input');
      await images.markGone(['/img/b.jpg', '/img/a.jpg'], T1);
      checkEqual(
        await images.listGone(['/img/c.jpg', '/img/a.jpg', '/img/b.jpg']),
        ['/img/a.jpg', '/img/b.jpg'],
        'marked URLs in code-unit order',
      );
    },
  },
  {
    name: 'images: marking a URL twice keeps one mark',
    async run({ images }) {
      await images.markGone(['/img/a.jpg'], T1);
      await images.markGone(['/img/a.jpg', '/img/a.jpg'], T2);
      checkEqual(await images.listGone(['/img/a.jpg']), ['/img/a.jpg'], 'one mark');
      await images.forget(['/img/a.jpg']);
      checkEqual(await images.listGone(['/img/a.jpg']), [], 'one forget clears it');
    },
  },
  {
    name: 'images: forget removes only the named marks and ignores an unknown URL',
    async run({ images }) {
      await images.markGone(['/img/a.jpg', '/img/b.jpg'], T1);
      await images.forget(['/img/a.jpg', '/img/never-marked.jpg']);
      checkEqual(
        await images.listGone(['/img/a.jpg', '/img/b.jpg']),
        ['/img/b.jpg'],
        'only b stays',
      );
      await images.forget([]);
      checkEqual(
        await images.listGone(['/img/b.jpg']),
        ['/img/b.jpg'],
        'empty forget changes nothing',
      );
    },
  },
  {
    name: 'removeSet forgets the no-image marks of its unused URLs and keeps those another set uses',
    async run({ sets, images }) {
      await sets.addSet(
        file('GONE-A', 'Set A', [
          part('1', 1, 1, 'whites', '/img/shared.jpg'),
          part('2', 1, 1, 'whites', '/img/a.jpg'),
        ]),
        T1,
      );
      await sets.addSet(
        file('GONE-B', 'Set B', [part('1', 1, 1, 'whites', '/img/shared.jpg')]),
        T1,
      );
      await images.markGone(['/img/a.jpg', '/img/shared.jpg'], T1);

      const removed = await sets.removeSet('GONE-A', T2);
      checkEqual(removed?.unusedImageUrls, ['/img/a.jpg'], 'unused URLs of A');
      checkEqual(
        await images.listGone(['/img/a.jpg', '/img/shared.jpg']),
        ['/img/shared.jpg'],
        'the shared mark stays, the unused one is forgotten',
      );
    },
  },
  {
    name: 'syncState keeps a stored syncEnabled false through later updates',
    async run({ syncState }) {
      await syncState.update({ syncEnabled: false });
      await syncState.update({ lastError: 'server' });
      checkEqual((await syncState.get()).syncEnabled, false, 'syncEnabled after a later update');
      await syncState.update({ lastSyncedAt: T1 });
      checkEqual((await syncState.get()).syncEnabled, false, 'syncEnabled after another update');
    },
  },
  {
    name: 'syncState keeps a stored invite code through later updates',
    async run({ syncState }) {
      await syncState.update({ inviteCode: 'family-code' });
      await syncState.update({ lastError: 'server' });
      checkEqual((await syncState.get()).inviteCode, 'family-code', 'inviteCode after an update');
      await syncState.ensureSyncKey(KEY_A);
      checkEqual(
        (await syncState.get()).inviteCode,
        'family-code',
        'inviteCode after ensureSyncKey',
      );
    },
  },
  {
    name: 'ensureSyncKey stores the candidate on an empty store and keeps a stored key',
    async run({ syncState }) {
      const first = await syncState.ensureSyncKey(KEY_A);
      checkEqual(first, KEY_A, 'first call');
      checkEqual((await syncState.get()).syncKey, KEY_A, 'stored');
      checkEqual(await syncState.ensureSyncKey(KEY_B), KEY_A, 'second call keeps the stored key');
      checkEqual((await syncState.get()).syncKey, KEY_A, 'still stored');
    },
  },
  {
    name: 'ensureSyncKey called twice at once resolves both to the one stored key',
    async run({ syncState }) {
      const [a, b] = await Promise.all([
        syncState.ensureSyncKey(KEY_A),
        syncState.ensureSyncKey(KEY_B),
      ]);
      const stored = (await syncState.get()).syncKey;
      check(stored === KEY_A || stored === KEY_B, 'a candidate was stored');
      checkEqual([a, b], [stored, stored], 'both calls return the stored key');
    },
  },
  {
    name: 'ensureSyncKey keeps the other sync fields',
    async run({ syncState }) {
      await syncState.update({ syncEnabled: false, lastSyncedAt: T1 });
      await syncState.ensureSyncKey(KEY_A);
      checkEqual(
        await syncState.get(),
        {
          syncKey: KEY_A,
          lastSyncedAt: T1,
          lastError: null,
          syncEnabled: false,
          inviteCode: null,
        },
        'state after ensureSyncKey',
      );
    },
  },
  {
    name: 'readForSync returns live sets and tombstones, found triples above 0 in code-unit order',
    async run({ sets, progress, sync }) {
      await sets.addSet(test1(), T1);
      await sets.addSet(test2(), T1);
      await progress.setFound('TEST1-1', '9', 1, 1, T2);
      await progress.setFound('TEST1-1', '3001', 5, 2, T2);
      await progress.setFound('TEST1-1', '10', 1, 3, T2);
      // The part '3001' colour 1 stays at 0, so it is not listed.
      await sets.removeSet('TEST2-1', T3);

      const rows = await sync.readForSync(T3);
      checkEqual(
        rows.map((r) => r.set.setNum),
        ['TEST1-1', 'TEST2-1'],
        'sets, tombstone included, in order',
      );
      checkEqual(
        rows[0].found,
        [
          ['10', 1, 3],
          ['3001', 5, 2],
          ['9', 1, 1],
        ],
        'found triples',
      );
      checkEqual(rows[1].set.deletedAt, T3, 'the tombstone is listed');
      checkEqual(rows[1].found, [], 'a tombstone has no found list');
    },
  },
  {
    name: 'readForSync clamps a timestamp later than now and stores the clamp, earlier ones stay',
    async run({ sets, progress, sync }) {
      await sets.addSet(test1(), T1);
      await sets.addSet(test2(), T1);
      await progress.setFound('TEST1-1', '9', 1, 1, T3); // updatedAt T3, in the future of T2
      const rows = await sync.readForSync(T2);
      const byNum = new Map(rows.map((r) => [r.set.setNum, r.set]));
      checkEqual(byNum.get('TEST1-1')?.updatedAt, T2, 'future updatedAt comes back as now');
      checkEqual(byNum.get('TEST2-1')?.updatedAt, T1, 'an earlier updatedAt is untouched');
      checkEqual((await sets.getSet('TEST1-1'))?.updatedAt, T2, 'the clamp is stored');
      checkEqual((await sets.getSet('TEST2-1'))?.updatedAt, T1, 'the other row is unchanged');
    },
  },
  {
    name: 'readForSync clamps a future deletedAt together with updatedAt',
    async run({ sets, sync }) {
      await sets.addSet(test1(), T1);
      await sets.removeSet('TEST1-1', T3);
      const [row] = await sync.readForSync(T2);
      checkEqual(row.set.deletedAt, T2, 'deletedAt clamped');
      checkEqual(row.set.updatedAt, T2, 'updatedAt clamped');
      const [again] = await sync.readForSync(T3);
      checkEqual(again.set.deletedAt, T2, 'the clamp was stored, a later now does not undo it');
    },
  },
  {
    name: 'applyRemoteSet with an older remote keeps local and writes nothing',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T2);
      await progress.setFound('SYNC-1', '32174', 72, 5, T3);
      const before = await sets.getSet('SYNC-1');

      const result = await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T1, found: [['32174', 72, 9]] }),
        T3,
      );
      checkEqual(result.kind, 'kept-local', 'result');
      checkEqual(await sets.getSet('SYNC-1'), before, 'the row is unchanged');
      checkEqual(foundOf(await sets.loadParts('SYNC-1'), '32174', 72), 5, 'the count is unchanged');
    },
  },
  {
    name: 'setFound after a remote apply stamped later than now keeps updatedAt moving forward (WR-03)',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      // The other device's clock is ahead: its stamp T3 is later than this device's now (T2).
      await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T3, found: [['32174', 72, 5]] }),
        T2,
      );
      checkEqual((await sets.getSet('SYNC-1'))!.updatedAt, T3, 'the remote stamp');

      checkEqual(await progress.setFound('SYNC-1', '32174', 72, 6, T2), 6, 'the tap is stored');
      checkEqual(
        (await sets.getSet('SYNC-1'))!.updatedAt,
        '2026-11-28T10:10:00.001Z',
        'one millisecond after the remote stamp, not now',
      );

      // A tap at a clock that has caught up uses that clock.
      await progress.setFound('SYNC-1', '32174', 72, 7, '2026-11-28T10:20:00.000Z');
      checkEqual(
        (await sets.getSet('SYNC-1'))!.updatedAt,
        '2026-11-28T10:20:00.000Z',
        'now when it is later',
      );
    },
  },
  {
    name: 'applyChange after a remote apply stamped later than now keeps updatedAt moving forward (WR-03)',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T3, found: [['32174', 72, 5]] }),
        T2,
      );

      const step = await progress.applyChange(
        'SYNC-1',
        '32174',
        72,
        { kind: 'step', delta: 1 },
        T2,
      );
      checkEqual(step?.found, 6, 'the step is stored');
      checkEqual(
        (await sets.getSet('SYNC-1'))!.updatedAt,
        '2026-11-28T10:10:00.001Z',
        'one millisecond after the remote stamp',
      );
      // The history line keeps the real tap time.
      checkEqual(step?.entry?.at, T2, 'the history entry is stamped with now');
    },
  },
  {
    name: 'a tap at exactly the stored updatedAt moves it one millisecond forward (WR-03)',
    async run({ sets, progress }) {
      await sets.addSet(syncSet(), T1);
      await progress.setFound('SYNC-1', '32174', 72, 1, T1);
      checkEqual(
        (await sets.getSet('SYNC-1'))!.updatedAt,
        '2026-11-28T10:00:00.001Z',
        'updatedAt is later than the row it replaced',
      );
    },
  },
  {
    name: 'removeSet and a re-add never stamp at or before the row they replace (WR-03)',
    async run({ sets, sync }) {
      await sets.addSet(syncSet(), T1);
      await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T3, found: [['32174', 72, 5]] }),
        T2,
      );

      await sets.removeSet('SYNC-1', T2);
      const gone = await sync.readForSync('2026-11-28T10:30:00.000Z');
      const tomb = gone.find((r) => r.set.setNum === 'SYNC-1')!.set;
      check(tomb.deletedAt === T2, 'deletedAt is now');
      checkEqual(tomb.updatedAt, '2026-11-28T10:10:00.001Z', 'the tombstone is stamped after T3');

      // Re-adding with a clock that is behind the tombstone still beats it.
      await sets.addSet(syncSet(), T2);
      const readded = (await sync.readForSync('2026-11-28T10:30:00.000Z')).find(
        (r) => r.set.setNum === 'SYNC-1',
      )!.set;
      checkEqual(readded.deletedAt, null, 'live again');
      checkEqual(readded.updatedAt, '2026-11-28T10:10:00.002Z', 'stamped after the tombstone');
    },
  },
  {
    name: 'applyRemoteSet: an older remote with counts replaces a newer local set that has no progress (CR-01)',
    async run({ sets, sync }) {
      await sets.addSet(syncSet(), T3);

      const result = await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T1, currentPile: 'dark-grays', found: [['32174', 72, 3]] }),
        T3,
      );
      checkEqual(result.kind, 'applied', 'result');
      checkEqual(foundOf(await sets.loadParts('SYNC-1'), '32174', 72), 3, 'the remote count');
      const row = await sets.getSet('SYNC-1');
      checkEqual(row!.updatedAt, T1, 'updatedAt is the remote one');
      checkEqual(row!.currentPile, 'dark-grays', 'currentPile is the remote one');
    },
  },
  {
    name: 'applyRemoteSet: a newer remote with no progress keeps the local counts (CR-01)',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      await progress.setFound('SYNC-1', '32174', 72, 5, T2);
      const before = await sets.getSet('SYNC-1');

      const result = await sync.applyRemoteSet('SYNC-1', remoteEntry({ updatedAt: T3 }), T3);
      checkEqual(result.kind, 'kept-local', 'result');
      checkEqual(foundOf(await sets.loadParts('SYNC-1'), '32174', 72), 5, 'the count is unchanged');
      checkEqual(await sets.getSet('SYNC-1'), before, 'the row is unchanged');
    },
  },
  {
    name: 'applyRemoteSet with a newer remote clamps, zeroes absent parts and ignores unknown ones',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      await progress.setFound('SYNC-1', '32062', 0, 2, T2);
      const local = await sets.getSet('SYNC-1');

      const result = await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({
          updatedAt: T3,
          dataVersion: '2030-01-01',
          onShoppingList: true,
          currentPile: 'reds',
          found: [
            ['32174', 72, 20],
            ['99999', 1, 3],
          ],
        }),
        T3,
      );
      checkEqual(
        result,
        {
          kind: 'applied',
          changed: [
            { partNum: '32062', colorId: 0, found: 0 },
            { partNum: '32174', colorId: 72, found: 12 },
          ],
          partsFoundBefore: 2,
          partsFoundAfter: 12,
        },
        'result',
      );

      const parts = await sets.loadParts('SYNC-1');
      checkEqual(foundOf(parts, '32174', 72), 12, 'clamped to required');
      checkEqual(foundOf(parts, '32062', 0), 0, 'a part absent from the remote becomes 0');
      checkEqual(foundOf(parts, '3001', 1), 0, 'an untouched part stays 0');
      check(!parts.some((p) => p.partNum === '99999'), 'an unknown remote part is ignored');

      const after = await sets.getSet('SYNC-1');
      checkEqual(after?.partsFound, 12, 'partsFound recomputed');
      checkEqual(
        after?.piles,
        [
          { familyId: 'blacks', required: 2, found: 0 },
          { familyId: 'dark-grays', required: 12, found: 12 },
          { familyId: 'reds', required: 3, found: 0 },
        ],
        'piles recomputed from the part rows',
      );
      checkEqual(after?.updatedAt, T3, 'the remote updatedAt, never now');
      checkEqual(after?.onShoppingList, true, 'onShoppingList from the remote');
      checkEqual(after?.currentPile, 'reds', 'currentPile from the remote');
      checkEqual(after?.dataVersion, local?.dataVersion, 'dataVersion stays local');
      checkEqual(after?.addedAt, local?.addedAt, 'addedAt stays local');
    },
  },
  {
    name: 'applyRemoteSet applied twice gives unchanged the second time',
    async run({ sets, sync }) {
      await sets.addSet(syncSet(), T1);
      const remote = remoteEntry({ updatedAt: T3, found: [['32174', 72, 20]] });
      checkEqual((await sync.applyRemoteSet('SYNC-1', remote, T3)).kind, 'applied', 'first');
      const stored = await sets.getSet('SYNC-1');
      checkEqual((await sync.applyRemoteSet('SYNC-1', remote, T3)).kind, 'unchanged', 'second');
      checkEqual(await sets.getSet('SYNC-1'), stored, 'nothing changed');
    },
  },
  {
    name: 'applyRemoteSet with a newer remote tombstone removes the set like removeSet',
    async run({ sets, progress, ui, sync }) {
      await sets.addSet(syncSet(), T1);
      await sets.addSet(
        file('SYNC-2', 'Other', [part('1', 1, 1, 'whites', '/img/shared.jpg')]),
        T1,
      );
      await progress.applyChange('SYNC-1', '32174', 72, { kind: 'step', delta: 1 }, T2);
      await ui.setHideFound('SYNC-1', true);

      const result = await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T3, deletedAt: T3 }),
        T3,
      );
      checkEqual(result, { kind: 'removed', unusedImageUrls: ['/img/a.jpg'] }, 'result');
      checkEqual(
        (await sets.listSets()).map((s) => s.setNum),
        ['SYNC-2'],
        'the set is gone from the list',
      );
      checkEqual(await sets.getSet('SYNC-1'), null, 'getSet');
      checkEqual(await sets.loadParts('SYNC-1'), [], 'part rows are gone');
      checkEqual(await progress.listChanges('SYNC-1'), [], 'history is gone');
      checkEqual(await ui.getHideFound('SYNC-1'), false, 'Hide found is gone');

      const row = (await sync.readForSync(T3)).find((r) => r.set.setNum === 'SYNC-1');
      checkEqual(row?.set.deletedAt, T3, 'tombstone deletedAt is the remote one');
      checkEqual(row?.set.updatedAt, T3, 'tombstone updatedAt is the remote one');
    },
  },
  {
    name: 'applyRemoteSet reports not-on-device for an unknown set or an older local tombstone',
    async run({ sets, sync }) {
      const live = remoteEntry({ updatedAt: T2, found: [['32174', 72, 3]] });
      checkEqual((await sync.applyRemoteSet('NEW-1', live, T3)).kind, 'not-on-device', 'unknown');
      checkEqual(await sync.readForSync(T3), [], 'nothing was written');

      await sets.addSet(syncSet(), T1);
      await sets.removeSet('SYNC-1', T1);
      const newer = remoteEntry({ updatedAt: T3, found: [['32174', 72, 3]] });
      checkEqual(
        (await sync.applyRemoteSet('SYNC-1', newer, T3)).kind,
        'not-on-device',
        'older local tombstone',
      );
      checkEqual(await sets.getSet('SYNC-1'), null, 'the set stays removed until it is restored');
    },
  },
  {
    name: 'applyRemoteSet keeps a newer local tombstone and ignores a remote tombstone for an unknown set',
    async run({ sets, sync }) {
      await sets.addSet(syncSet(), T1);
      await sets.removeSet('SYNC-1', T3);
      const older = remoteEntry({ updatedAt: T2, found: [['32174', 72, 3]] });
      checkEqual(
        (await sync.applyRemoteSet('SYNC-1', older, T3)).kind,
        'kept-local',
        'newer tombstone',
      );

      const gone = remoteEntry({ updatedAt: T3, deletedAt: T3 });
      checkEqual((await sync.applyRemoteSet('NEW-1', gone, T3)).kind, 'unchanged', 'unknown set');
      checkEqual(
        (await sync.readForSync(T3)).map((r) => r.set.setNum),
        ['SYNC-1'],
        'no row appeared for the unknown set',
      );
    },
  },
  {
    name: 'applyRemoteSet that changes counts adds one sync history entry in the same transaction',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      await progress.setFound('SYNC-1', '32062', 0, 2, T2);
      const [step] = await progress.listChanges('SYNC-1'); // setFound writes no entry
      checkEqual(step, undefined, 'setFound leaves no history');

      const result = await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T3, found: [['32174', 72, 5]] }),
        T3,
      );
      checkEqual((result as { kind: string }).kind, 'applied', 'result');

      const entries = await progress.listChanges('SYNC-1');
      checkEqual(entries.length, 1, 'one entry');
      const { id: _id, ...entry } = entries[0];
      void _id;
      checkEqual(
        entry,
        {
          setNum: 'SYNC-1',
          partNum: '',
          colorId: 0,
          partName: '',
          colorName: '',
          from: 2,
          to: 5,
          kind: 'sync',
          at: T3,
        },
        'the sync entry: found total before and after, no part',
      );
    },
  },
  {
    name: 'a second changing apply updates the newest sync entry, a step in between starts a new one',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      const t4 = new Date(Date.parse(T3) + 60_000).toISOString();
      const t5 = new Date(Date.parse(T3) + 120_000).toISOString();
      const t6 = new Date(Date.parse(T3) + 180_000).toISOString();

      await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T2, found: [['32174', 72, 3]] }),
        T2,
      );
      await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T3, found: [['32174', 72, 7]] }),
        t4,
      );
      let entries = await progress.listChanges('SYNC-1');
      checkEqual(entries.length, 1, 'coalesced into one row');
      checkEqual(
        [entries[0].kind, entries[0].from, entries[0].to, entries[0].at],
        ['sync', 0, 7, t4],
        'the row keeps its start, takes the new end and time',
      );

      // A real tap in between: the next merge adds its own row after it.
      await progress.applyChange('SYNC-1', '32062', 0, { kind: 'step', delta: 1 }, t5);
      await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: t6, found: [['32174', 72, 9]] }),
        t6,
      );
      entries = await progress.listChanges('SYNC-1');
      checkEqual(
        entries.map((e) => e.kind),
        ['sync', 'step', 'sync'],
        'sync, step, sync (newest first)',
      );
    },
  },
  {
    name: 'applyRemoteSet writes no history when no count changed or the local side wins',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      await progress.applyChange('SYNC-1', '32174', 72, { kind: 'step', delta: 1 }, T2);
      const before = await progress.listChanges('SYNC-1');
      checkEqual(before.length, 1, 'the step');

      // Older remote: kept-local.
      checkEqual(
        (
          await sync.applyRemoteSet(
            'SYNC-1',
            remoteEntry({ updatedAt: T1, found: [['32174', 72, 9]] }),
            T3,
          )
        ).kind,
        'kept-local',
        'kept-local',
      );
      // Newer remote with the same counts but another shopping flag and pile: applied, no count moved.
      const same = await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({
          updatedAt: T3,
          onShoppingList: true,
          currentPile: 'reds',
          found: [['32174', 72, 1]],
        }),
        T3,
      );
      checkEqual(
        [(same as { kind: string }).kind, (same as { changed: unknown[] }).changed.length],
        ['applied', 0],
        'applied with an empty changed list',
      );
      // The same entry again: unchanged.
      checkEqual(
        (
          await sync.applyRemoteSet(
            'SYNC-1',
            remoteEntry({
              updatedAt: T3,
              onShoppingList: true,
              currentPile: 'reds',
              found: [['32174', 72, 1]],
            }),
            T3,
          )
        ).kind,
        'unchanged',
        'unchanged',
      );
      checkEqual(await progress.listChanges('SYNC-1'), before, 'history is exactly as before');
    },
  },
  {
    name: 'a remote tombstone and restoreSet write no sync history',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T2, found: [['32174', 72, 3]] }),
        T2,
      );
      checkEqual((await progress.listChanges('SYNC-1')).length, 1, 'the merge entry');
      await sync.applyRemoteSet('SYNC-1', remoteEntry({ updatedAt: T3, deletedAt: T3 }), T3);
      checkEqual(await progress.listChanges('SYNC-1'), [], 'a removal drops the history');

      await sync.restoreSet(
        syncSet(),
        remoteEntry({ updatedAt: T3, found: [['32174', 72, 4]] }),
        T3,
      );
      checkEqual(await progress.listChanges('SYNC-1'), [], 'a restored set starts with no history');
    },
  },
  {
    name: 'sync history entries are pruned to HISTORY_KEEP and are not part of the sync document',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      // HISTORY_KEEP steps fill the log, then one merge: the oldest step goes, the sync entry is newest.
      const kept = HISTORY_KEEP;
      for (let i = 0; i < kept; i++) {
        const delta = i % 2 === 0 ? 1 : -1;
        await progress.applyChange('SYNC-1', '32062', 0, { kind: 'step', delta }, T2);
      }
      const full = await progress.listChanges('SYNC-1', { limit: kept + 50 });
      checkEqual(full.length, kept, 'the log is full');

      await sync.applyRemoteSet(
        'SYNC-1',
        remoteEntry({ updatedAt: T3, found: [['32174', 72, 6]] }),
        T3,
      );
      const after = await progress.listChanges('SYNC-1', { limit: kept + 50 });
      checkEqual(after.length, kept, 'still HISTORY_KEEP rows');
      checkEqual(after[0].kind, 'sync', 'the sync entry is the newest');
      checkEqual(after[after.length - 1].id, full[full.length - 2].id, 'the oldest step went');

      const [row] = await sync.readForSync(T3);
      checkEqual(
        Object.keys(row).sort(),
        ['found', 'set'],
        'readForSync carries the row and its counts only',
      );
      const flat = JSON.stringify(row);
      check(!flat.includes('Synced') && !flat.includes('"kind":"sync"'), 'no history in the row');
      for (const field of ['hideFound', 'pileSort', 'change_log']) {
        check(!flat.includes(field), `no ${field} in what sync reads`);
      }
    },
  },
  {
    name: 'restoreSet on an empty store writes the set and its parts with clamped counts',
    async run({ sets, sync }) {
      const result = await sync.restoreSet(
        syncSet(),
        remoteEntry({
          updatedAt: T2,
          onShoppingList: true,
          currentPile: 'blacks',
          found: [
            ['32174', 72, 20],
            ['32062', 0, 2],
            ['99999', 1, 3],
          ],
        }),
        T3,
      );
      checkEqual(result, 'restored', 'result');

      const parts = await sets.loadParts('SYNC-1');
      checkEqual(foundOf(parts, '32174', 72), 12, 'clamped to required');
      checkEqual(foundOf(parts, '32062', 0), 2, 'equal to required stays required');
      checkEqual(foundOf(parts, '3001', 1), 0, 'a part the remote does not list is 0');
      check(!parts.some((p) => p.partNum === '99999'), 'an unknown remote part is ignored');
      checkEqual(parts.length, 3, 'one row per part of the file');

      const row = await sets.getSet('SYNC-1');
      checkEqual(row?.partsFound, 14, 'partsFound from the part rows');
      checkEqual(row?.partsRequired, 17, 'partsRequired from the file');
      checkEqual(
        row?.piles,
        [
          { familyId: 'blacks', required: 2, found: 2 },
          { familyId: 'dark-grays', required: 12, found: 12 },
          { familyId: 'reds', required: 3, found: 0 },
        ],
        'piles from the part rows',
      );
      checkEqual(row?.updatedAt, T2, 'the remote updatedAt, never now');
      checkEqual(row?.addedAt, T3, 'addedAt is now');
      checkEqual(row?.onShoppingList, true, 'onShoppingList from the remote');
      checkEqual(row?.currentPile, 'blacks', 'currentPile from the remote');
      checkEqual(row?.dataVersion, '2026-11-28', 'dataVersion from the file');
      checkEqual(
        (await sets.listSets()).map((s) => s.setNum),
        ['SYNC-1'],
        'listSets shows it',
      );

      const [forSync] = await sync.readForSync(T3);
      checkEqual(
        forSync.found,
        [
          ['32062', 0, 2],
          ['32174', 72, 12],
        ],
        'readForSync carries the clamped counts',
      );
    },
  },
  {
    name: 'restoreSet with an empty remote found list gives every count 0',
    async run({ sets, sync }) {
      checkEqual(await sync.restoreSet(syncSet(), remoteEntry({ found: [] }), T3), 'restored', 'r');
      const parts = await sets.loadParts('SYNC-1');
      checkEqual(
        parts.map((p) => p.found),
        [0, 0, 0],
        'all zero',
      );
      checkEqual((await sets.getSet('SYNC-1'))?.partsFound, 0, 'partsFound');
    },
  },
  {
    name: 'restoreSet over an older local tombstone replaces it like addSet',
    async run({ sets, sync }) {
      await sets.addSet(syncSet(), T1);
      await sets.removeSet('SYNC-1', T1);
      const result = await sync.restoreSet(
        syncSet(),
        remoteEntry({ updatedAt: T3, found: [['32174', 72, 4]] }),
        T3,
      );
      checkEqual(result, 'restored', 'result');
      const row = await sets.getSet('SYNC-1');
      checkEqual(row?.deletedAt, null, 'the tombstone is gone');
      checkEqual(row?.addedAt, T3, 'a new addedAt');
      checkEqual(foundOf(await sets.loadParts('SYNC-1'), '32174', 72), 4, 'the count');
    },
  },
  {
    name: 'restoreSet keeps a newer local tombstone and ignores a remote tombstone',
    async run({ sets, sync }) {
      await sets.addSet(syncSet(), T1);
      await sets.removeSet('SYNC-1', T3);
      const older = remoteEntry({ updatedAt: T2, found: [['32174', 72, 4]] });
      checkEqual(await sync.restoreSet(syncSet(), older, T3), { kind: 'kept-local' }, 'newer');
      checkEqual(await sets.getSet('SYNC-1'), null, 'the set stays removed');
      checkEqual(await sets.loadParts('SYNC-1'), [], 'no part rows were written');

      const gone = remoteEntry({ updatedAt: T3, deletedAt: T3 });
      const other = file('NEW-1', 'New', [part('1', 1, 1)]);
      checkEqual(await sync.restoreSet(other, gone, T3), { kind: 'unchanged' }, 'tombstone');
      checkEqual(await sets.getSet('NEW-1'), null, 'a remote tombstone restores nothing');
    },
  },
  {
    name: 'restoreSet with a live local row gives the applyRemoteSet result and writes no file rows',
    async run({ sets, progress, sync }) {
      await sets.addSet(syncSet(), T1);
      await progress.setFound('SYNC-1', '32174', 72, 5, T3);
      // A file with one more part than the stored set: its rows must not appear.
      const bigger = file('SYNC-1', 'Sync Set', [...syncSet().parts, part('7777', 1, 4)]);

      const older = remoteEntry({ updatedAt: T2, found: [['32174', 72, 9]] });
      checkEqual(await sync.restoreSet(bigger, older, T3), { kind: 'kept-local' }, 'older');
      checkEqual(foundOf(await sets.loadParts('SYNC-1'), '32174', 72), 5, 'local count kept');

      const newer = remoteEntry({
        updatedAt: new Date(Date.parse(T3) + 1000).toISOString(),
        found: [['32174', 72, 9]],
      });
      const result = await sync.restoreSet(bigger, newer, T3);
      checkEqual((result as { kind: string }).kind, 'applied', 'newer applies');
      const parts = await sets.loadParts('SYNC-1');
      checkEqual(foundOf(parts, '32174', 72), 9, 'remote count applied');
      check(!parts.some((p) => p.partNum === '7777'), 'the file rows were not written');
    },
  },
];

/** Every case a complete Repositories must pass: the engine's Jest run and the /spike page run this. */
export const allCases: ContractCase<Repositories>[] = [...subsetCases, ...fullCases];

/**
 * Runs the cases one by one. makeTarget() is called fresh for every case and disposeTarget (when
 * given) afterwards, so each case starts from an empty store. A failing case is reported, not thrown.
 */
export async function runCases<T>(
  cases: ContractCase<T>[],
  makeTarget: () => Promise<T>,
  disposeTarget?: (target: T) => Promise<void>,
): Promise<CaseResult[]> {
  const results: CaseResult[] = [];
  for (const c of cases) {
    let target: T | undefined;
    try {
      target = await makeTarget();
      await c.run(target);
      results.push({ name: c.name, ok: true });
    } catch (e) {
      results.push({ name: c.name, ok: false, error: e instanceof Error ? e.message : String(e) });
    } finally {
      if (disposeTarget && target !== undefined) {
        try {
          await disposeTarget(target);
        } catch (e) {
          results.push({
            name: `${c.name} (dispose)`,
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
    }
  }
  return results;
}
