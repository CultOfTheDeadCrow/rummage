import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard } from './helpers';

// Plan 03-06, Task 1 (SORT-08): the column count and the rail follow the window width live, and a
// resize keeps the same part at the top of the grid. 4535-1 opens on Blacks, a pile of many rows.

const FIXTURE_DIR = path.resolve(__dirname, '../../server/pipeline/tests/fixtures/expected');

function readFixture<T>(...parts: string[]): T {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, ...parts), 'utf8')) as T;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How many tiles the first category of the Blacks pile holds (from the fixture, not hard-coded). */
function firstCategoryTileCount(): number {
  const set = readFixture<{ parts: { familyId: string; categoryId: number }[] }>(
    'sets',
    '4535-1.json',
  );
  const categories = readFixture<{ id: number; sortOrder: number }[]>('categories.json');
  const blacks = set.parts.filter((p) => p.familyId === 'blacks');
  const order = (id: number) => categories.find((c) => c.id === id)?.sortOrder ?? 1e9;
  const first = Math.min(...blacks.map((p) => order(p.categoryId)));
  return blacks.filter((p) => order(p.categoryId) === first).length;
}

async function openExpress(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, '4535', /^LEGO Express Deluxe/);
  await openSetCard(page, /^LEGO Express Deluxe, 4535-1/);
  await expect(page.getByRole('heading', { name: 'Blacks', level: 2, exact: true })).toBeVisible();
}

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  if (!b) throw new Error('No bounding box');
  return b;
}

/** Every mounted tile with its box, top to bottom then left to right. */
async function tiles(page: Page): Promise<{ id: string; box: Box }[]> {
  const all = page.getByTestId(/^part-tile-/);
  const count = await all.count();
  const result: { id: string; box: Box }[] = [];
  for (let i = 0; i < count; i++) {
    const tile = all.nth(i);
    const b = await tile.boundingBox();
    const id = await tile.getAttribute('data-testid');
    if (b && id) result.push({ id, box: b });
  }
  return result.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
}

/** The number of tiles standing in the first mounted tile row (the tiles sharing the top-most y). */
async function firstRowCount(page: Page): Promise<number> {
  const all = await tiles(page);
  const top = all[0].box.y;
  return all.filter((t) => Math.abs(t.box.y - top) < 1).length;
}

async function scrollGridTo(page: Page, top: number): Promise<void> {
  await page.getByTestId('sorting-grid').evaluate((el, y) => {
    el.scrollTop = y;
  }, top);
  // Viewability and the rows around the new position settle after a couple of frames.
  await page.waitForTimeout(400);
}

/** The first tile of which at least half is in view: the one the grid keeps in place. */
async function firstVisibleTile(page: Page): Promise<{ id: string; box: Box }> {
  const grid = await box(page.getByTestId('sorting-grid'));
  const visible = (await tiles(page)).filter((t) => t.box.y + t.box.height / 2 > grid.y);
  if (visible.length === 0) throw new Error('No tile in view');
  return visible[0];
}

test('column count and rail follow the window width, and a resize keeps the part at the top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openExpress(page);
  const chips = page.locator('[aria-pressed]');
  const grid = page.getByTestId('sorting-grid');
  const inFirstCategory = firstCategoryTileCount();
  expect(inFirstCategory).toBeGreaterThan(0);

  // Phone: two tiles in a row; the rail is a horizontal scroller (one y, rising x).
  await expect.poll(() => firstRowCount(page)).toBe(Math.min(2, inFirstCategory));
  const phoneRail = [await box(chips.nth(0)), await box(chips.nth(1))];
  expect(phoneRail[1].x).toBeGreaterThan(phoneRail[0].x);
  expect(Math.abs(phoneRail[1].y - phoneRail[0].y)).toBeLessThan(1);

  // Resizes the window and checks that the tile that stood first in the view (the first part of the
  // first visible row, the one the grid anchors on) is still mounted and in the first visible row.
  const resizeKeepingAnchor = async (width: number, height: number) => {
    const anchored = await firstVisibleTile(page);
    const tile = page.getByTestId(anchored.id);
    const rowHeight = anchored.box.height + 12;
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        async () => {
          if ((await tile.count()) === 0) return Infinity;
          const [g, t] = [await box(grid), await box(tile)];
          return Math.abs(t.y - g.y);
        },
        { message: `${anchored.id} after resizing to ${width} px` },
      )
      .toBeLessThanOrEqual(rowHeight);
    // Let the rows settle before the next change reads the first visible row again.
    await page.waitForTimeout(400);
  };

  // Scroll a few rows down.
  await scrollGridTo(page, 1500);

  // iPad portrait: four columns, still a horizontal rail.
  await resizeKeepingAnchor(820, 1180);
  const portraitRail = [await box(chips.nth(0)), await box(chips.nth(1))];
  expect(portraitRail[1].x).toBeGreaterThan(portraitRail[0].x);
  expect(Math.abs(portraitRail[1].y - portraitRail[0].y)).toBeLessThan(1);

  // iPad landscape: six columns and the rail as a side column (one x, rising y).
  await resizeKeepingAnchor(1180, 820);
  await expect
    .poll(async () => {
      const [a, b] = [await box(chips.nth(0)), await box(chips.nth(1))];
      return b.y > a.y && Math.abs(b.x - a.x) < 1;
    })
    .toBe(true);

  // Back to the phone: two columns, the horizontal rail, and the part still in place.
  await resizeKeepingAnchor(390, 844);
  await expect
    .poll(async () => {
      const [a, b] = [await box(chips.nth(0)), await box(chips.nth(1))];
      return b.x > a.x && Math.abs(b.y - a.y) < 1;
    })
    .toBe(true);

  // At the top of the pile the first row holds as many tiles as the width allows (or the whole
  // first category, when it is smaller), at every size.
  for (const [width, height, columns] of [
    [390, 844, 2],
    [820, 1180, 4],
    [1180, 820, 6],
  ] as const) {
    await page.setViewportSize({ width, height });
    await scrollGridTo(page, 0);
    await expect
      .poll(() => firstRowCount(page), { message: `first row at ${width} px` })
      .toBe(Math.min(columns, inFirstCategory));
  }
});
