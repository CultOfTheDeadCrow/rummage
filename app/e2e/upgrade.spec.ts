import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { toPartRecords, toSetRecord } from '../src/data/fromSetFile';
import type { SetFile, SetPartRecord } from '../src/data/types';

// The version-2 upgrade is the one hard-to-undo step of Phase 3: it runs once on the databases
// already on the user's devices. These tests seed a real version-1 `rummage` database with Dexie
// itself (the same library the app uses, loaded from node_modules into a blank same-origin page),
// then open the app, which opens version 2 and runs the upgrade. Expected numbers come from the
// fixture JSON here, never from app code.
const FIXTURE_DIR = path.resolve(__dirname, '../../server/pipeline/tests/fixtures/expected');
const DEXIE_PATH = path.resolve(__dirname, '../node_modules/dexie/dist/dexie.js');

interface FixtureFamily {
  id: string;
  name: string;
}

function readSet(setNum: string): SetFile {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'sets', `${setNum}.json`), 'utf8'));
}

function familyName(id: string): string {
  const families = JSON.parse(
    fs.readFileSync(path.join(FIXTURE_DIR, 'families.json'), 'utf8'),
  ) as FixtureFamily[];
  const family = families.find((f) => f.id === id);
  if (!family) throw new Error(`fixture families.json has no ${id}`);
  return family.name;
}

const partKey = (p: { partNum: string; colorId: number }) => `${p.partNum}/${p.colorId}`;

// The seed: a version-1 set row (no `piles`) and its part rows with the given found counts.
function buildSeed(
  file: SetFile,
  found: Map<string, number>,
  currentPile: string | null,
): { row: Record<string, unknown>; parts: SetPartRecord[] } {
  const parts = toPartRecords(file).map((p) => ({ ...p, found: found.get(partKey(p)) ?? 0 }));
  const row: Record<string, unknown> = {
    ...toSetRecord(file, '2026-11-28T10:00:00.000Z'),
    currentPile,
    partsFound: parts.reduce((sum, p) => sum + p.found, 0),
  };
  delete row.piles; // a version-1 row has no per-family totals
  return { row, parts };
}

async function seedVersion1(
  page: Page,
  seed: { row: Record<string, unknown>; parts: SetPartRecord[] },
): Promise<void> {
  await page.route('**/__seed', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>seed</title>' }),
  );
  await page.goto('/__seed');
  await page.addScriptTag({ path: DEXIE_PATH });
  await page.evaluate(async ({ row, parts }) => {
    const DexieCtor = (window as unknown as { Dexie: new (name: string) => import('dexie').Dexie })
      .Dexie;
    const db = new DexieCtor('rummage');
    // Exactly the version-1 entry of DEXIE_VERSIONS.
    db.version(1).stores({
      sets: 'setNum',
      set_parts: '[setNum+partNum+colorId],setNum',
      ui_state: 'setNum',
      sync_state: 'id',
    });
    await db.open();
    await db.table('sets').add(row);
    await db.table('set_parts').bulkAdd(parts);
    db.close();
  }, seed);
}

async function readFound(page: Page, setNum: string): Promise<Record<string, number>> {
  return page.evaluate(async (num) => {
    const DexieCtor = (window as unknown as { Dexie: new (name: string) => import('dexie').Dexie })
      .Dexie;
    // Opened without a schema: Dexie reads the database as it is stored (version 2).
    const db = new DexieCtor('rummage');
    await db.open();
    const rows = (await db.table('set_parts').where('setNum').equals(num).toArray()) as {
      partNum: string;
      colorId: number;
      found: number;
    }[];
    db.close();
    return Object.fromEntries(rows.map((r) => [`${r.partNum}/${r.colorId}`, r.found]));
  }, setNum);
}

async function expectCountsKept(page: Page, setNum: string, seeded: SetPartRecord[]) {
  // Back in the page that has Dexie loaded: the app page does not expose it, so reload the seed page.
  await page.goto('/__seed');
  await page.addScriptTag({ path: DEXIE_PATH });
  const stored = await readFound(page, setNum);
  expect(Object.keys(stored).length).toBe(seeded.length);
  for (const p of seeded) expect(stored[partKey(p)], partKey(p)).toBe(p.found);
}

test('a stored 4535-1 with two reds parts found shows the biggest pile and its ring', async ({
  page,
}) => {
  const file = readSet('4535-1');
  const reds = file.parts.filter((p) => p.familyId === 'reds');
  const found = new Map<string, number>([
    [partKey(reds[0]), reds[0].quantity],
    [partKey(reds[1]), 1],
  ]);
  const seed = buildSeed(file, found, null);

  // Independent of app code: the family with the most pieces left, and the percentage.
  const left = new Map<string, number>();
  for (const p of file.parts) {
    const remaining = p.quantity - (found.get(partKey(p)) ?? 0);
    left.set(p.familyId, (left.get(p.familyId) ?? 0) + remaining);
  }
  const [biggest, biggestLeft] = [...left.entries()].sort((a, b) => b[1] - a[1])[0];
  expect(biggest).toBe('blacks');
  expect(biggestLeft).toBe(392);
  const total = file.parts.reduce((sum, p) => sum + p.quantity, 0);
  const foundTotal = [...found.values()].reduce((sum, n) => sum + n, 0);
  const percent = Math.floor((100 * foundTotal) / total);

  await seedVersion1(page, seed);
  await page.goto('/');

  const line = `Sorting ${familyName(biggest).toLowerCase()} · ${biggestLeft} left`;
  await expect(page.getByText(line, { exact: true })).toBeVisible();
  await expect(page.getByLabel(`${percent} percent found`, { exact: true })).toBeVisible();
  await expectCountsKept(page, '4535-1', seed.parts);
});

test('a stored 1403-1 with every part found shows Ready to build', async ({ page }) => {
  const file = readSet('1403-1');
  const found = new Map(file.parts.map((p) => [partKey(p), p.quantity] as const));
  const seed = buildSeed(file, found, null);

  await seedVersion1(page, seed);
  await page.goto('/');

  await expect(page.getByText('Ready to build', { exact: true })).toBeVisible();
  await expect(page.getByLabel('100 percent found', { exact: true })).toBeVisible();
  await expectCountsKept(page, '1403-1', seed.parts);
});

test('a finished remembered pile moves the card to the next unfinished pile, wrapping', async ({
  page,
}) => {
  const file = readSet('1403-1');
  const blues = file.parts.find((p) => p.familyId === 'blues');
  expect(blues).toBeDefined();
  const found = new Map<string, number>([[partKey(blues!), blues!.quantity]]);
  const seed = buildSeed(file, found, 'blues');

  await seedVersion1(page, seed);
  await page.goto('/');

  // Blues are done; the unfinished piles in rail order are yellows and tans, then blacks, so the
  // card wraps from the end of the rail to the first of them with one piece left.
  const yellows = file.parts.find((p) => p.familyId === 'yellows-tans')!;
  const line = `Sorting ${familyName('yellows-tans').toLowerCase()} · ${yellows.quantity} left`;
  await expect(page.getByText(line, { exact: true })).toBeVisible();
  await expectCountsKept(page, '1403-1', seed.parts);
});
