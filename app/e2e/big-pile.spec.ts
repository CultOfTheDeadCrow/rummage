import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard } from './helpers';
import { routeSynthetic1500, routeSyntheticIndex } from './synthetic';

// Plan 03-06, Task 2 (SORT-09, desktop guard): the biggest pile of the 1,500-row synthetic set is
// shown through the virtualised list. Scrolling it from top to bottom never mounts more than 120
// tiles at once (twice the 68 that RESEARCH measured with windowSize 7), never shows an empty
// viewport, and reaches every part. Smoothness on a real iPhone is the device check, not this test.

const MOUNTED_LIMIT = 120;
const STEP = 600;
const FIXTURE_DIR = path.resolve(__dirname, '../../server/pipeline/tests/fixtures/expected');

interface Family {
  id: string;
  name: string;
}

/** The family with the most distinct part rows in the set, and the keys of those rows. */
function biggestPile(parts: { partNum: string; colorId: number; familyId: string }[]): {
  family: Family;
  keys: Set<string>;
} {
  const families = JSON.parse(
    fs.readFileSync(path.join(FIXTURE_DIR, 'families.json'), 'utf8'),
  ) as Family[];
  const byFamily = new Map<string, Set<string>>();
  for (const p of parts) {
    const keys = byFamily.get(p.familyId) ?? new Set<string>();
    keys.add(`${p.partNum}|${p.colorId}`);
    byFamily.set(p.familyId, keys);
  }
  const [id, keys] = [...byFamily.entries()].sort((a, b) => b[1].size - a[1].size)[0];
  const family = families.find((f) => f.id === id);
  if (!family) throw new Error(`Unknown family ${id}`);
  return { family, keys };
}

/** The test ids of the tiles in the DOM, and how many of them intersect the grid's visible box. */
async function mounted(page: Page): Promise<{ ids: string[]; visible: number }> {
  return page.evaluate(() => {
    const grid = document.querySelector('[data-testid="sorting-grid"]');
    if (!grid) return { ids: [], visible: 0 };
    const view = grid.getBoundingClientRect();
    const tiles = [...document.querySelectorAll('[data-testid^="part-tile-"]')];
    const visible = tiles.filter((t) => {
      const r = t.getBoundingClientRect();
      return r.bottom > view.top && r.top < view.bottom;
    });
    return {
      ids: tiles.map((t) => t.getAttribute('data-testid') ?? ''),
      visible: visible.length,
    };
  });
}

test('the largest pile of 1,500 parts mounts a bounded window of tiles from top to bottom', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const file = await routeSynthetic1500(page);
  await routeSyntheticIndex(page, file);
  const { family, keys } = biggestPile(file.parts);
  // The test is only meaningful on a pile far larger than the screen.
  expect(keys.size).toBeGreaterThan(MOUNTED_LIMIT);

  await page.goto('/');
  await addSetFromSearch(page, 'Synthetic', /^Synthetic worst case/);
  await openSetCard(page, /^Synthetic worst case/);

  const chip = page.getByRole('button', { name: new RegExp(`^${family.name}, `) });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('heading', { name: family.name, level: 2, exact: true }),
  ).toBeVisible();

  const seen = new Set<string>();
  const grid = page.getByTestId('sorting-grid');
  let atEnd = false;
  let lastHeight = -1;
  for (let step = 0; step < 600 && !atEnd; step++) {
    // The rows around a new position are rendered a moment after the scroll.
    await expect
      .poll(async () => (await mounted(page)).visible, { message: `tiles in view at step ${step}` })
      .toBeGreaterThan(0);
    const { ids } = await mounted(page);
    expect(ids.length, `tiles mounted at step ${step}`).toBeLessThanOrEqual(MOUNTED_LIMIT);
    for (const id of ids) seen.add(id.replace('part-tile-', ''));

    const [top, view, height] = await grid.evaluate((el, by) => {
      el.scrollTop += by;
      return [el.scrollTop, el.clientHeight, el.scrollHeight];
    }, STEP);
    // The list measures rows as they are rendered, so its height grows while it is scrolled. The end
    // is reached when the bottom is in view and the height has stopped growing.
    if (top + view >= height - 1) {
      await page.waitForTimeout(400);
      const settled = await grid.evaluate((el) => [
        el.scrollTop + el.clientHeight,
        el.scrollHeight,
      ]);
      atEnd = settled[0] >= settled[1] - 1 && height === lastHeight && settled[1] === height;
      lastHeight = settled[1];
    }
  }
  expect(atEnd, 'the list was scrolled to its end').toBe(true);

  // The last rows: the end of the list shows tiles too, within the bound.
  await expect.poll(async () => (await mounted(page)).visible).toBeGreaterThan(0);
  const last = await mounted(page);
  expect(last.ids.length).toBeLessThanOrEqual(MOUNTED_LIMIT);
  for (const id of last.ids) seen.add(id.replace('part-tile-', ''));

  const missing = [...keys].filter((k) => !seen.has(k));
  expect(missing, 'parts of the pile that were never mounted').toEqual([]);
});
