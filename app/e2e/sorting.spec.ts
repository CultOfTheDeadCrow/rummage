import fs from 'node:fs';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount, readStoredHideFound } from './helpers';

const FIXTURE_DIR = path.resolve(__dirname, '../../server/pipeline/tests/fixtures/expected');

function readFixture<T>(...parts: string[]): T {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, ...parts), 'utf8')) as T;
}

// Plan 03-02: the first pile of a set as tiles, a tap on + stored at once and still there after a
// reload (SORT-05, the core value: fast and never loses a count).

const HELMET =
  'Duplo Figure, Early, Helmet Black, Yellow Legs, Green Suspenders and Black Bear Head Print, Yellow';

test('a tap on + fills the only part of the first pile and survives a reload', async ({ page }) => {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);

  // Racing Leopard opens on Yellows and tans, whose only part is the helmet figure.
  await expect(page.getByTestId(/^part-tile-/)).toHaveCount(1);
  const plus = page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true });
  await expect(plus).toBeVisible();
  await plus.click();

  await expect(page.getByText('1 / 1', { exact: true })).toBeVisible();
  await expect(page.getByText('All found', { exact: true })).toBeVisible();
  await expect(page.getByText('1403-1 · 2 parts still to find', { exact: true })).toBeVisible();

  // Wait for the background write, then reload. With no remembered pile yet (plan 03-04) the screen
  // opens on the pile with the most parts left, so the finished Yellows and tans pile no longer
  // shows: the stored count and the sub line prove the tap survived.
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);
  await page.reload();
  await expect(page.getByText('1403-1 · 2 parts still to find', { exact: true })).toBeVisible();
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);
});

test('ten fast clicks on + are ten stored steps', async ({ page }) => {
  await page.goto('/');
  await addSetFromSearch(page, '4535', /^LEGO Express Deluxe/);
  await openSetCard(page, /^LEGO Express Deluxe, 4535-1/);

  // The Blacks pile opens first (392 left); Brick 1 x 2 in Black (29 needed) is its first tile.
  const plus = page.getByRole('button', { name: 'Found one more Brick 1 x 2, Black', exact: true });
  await expect(plus).toBeVisible();
  // No waiting between clicks: the count must follow every one of them.
  for (let i = 0; i < 10; i++) await plus.click({ noWaitAfter: true });
  await expect(page.getByText('10 / 29', { exact: true })).toBeVisible();

  // The tap shows at once; the writes follow in the background. Wait for all ten, then reload.
  await expect.poll(() => readStoredCount(page, '4535-1', '3004', 0)).toBe(10);
  await page.reload();
  await expect(page.getByText('10 / 29', { exact: true })).toBeVisible();
});

test('a completed part waits, moves into "Found (1)", and Hide found hides it and is remembered', async ({
  page,
}) => {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);

  // The only part of Yellows and tans: completing it shows "All found" at once, but the tile stays
  // where it is for about a second and only then moves into the Found section (D-08).
  await expect(page.getByTestId(/^part-tile-/)).toHaveCount(1);
  await page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true }).click();
  await expect(page.getByText('All found', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Found (1)', exact: true })).toHaveCount(0);

  const foundHeading = page.getByRole('heading', { name: 'Found (1)', exact: true });
  await expect(foundHeading).toBeVisible({ timeout: 2000 });
  await expect(page.getByTestId(/^part-tile-/)).toHaveCount(1);
  await expect(page.getByText('All found', { exact: true })).toBeVisible();

  // Hide found: the switch is on, the section heading and the tile are gone.
  const hide = page.getByRole('switch', { name: 'Hide found' });
  await expect(hide).toHaveAttribute('aria-checked', 'false');
  await hide.click();
  await expect(hide).toHaveAttribute('aria-checked', 'true');
  await expect(foundHeading).toHaveCount(0);
  await expect(page.getByTestId(/^part-tile-/)).toHaveCount(0);

  // The flag is stored per set and survives a reload (the count is waited for first).
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);
  await expect.poll(() => readStoredHideFound(page, '1403-1')).toBe(true);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Hide found' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Found (1)', exact: true })).toHaveCount(0);
});

test('the Blacks pile of 4535-1 starts with the category heading of its lowest sort order', async ({
  page,
}) => {
  // Computed from the fixture instead of hard-coded: the first category present among the Blacks.
  const set = readFixture<{ parts: { familyId: string; categoryId: number }[] }>(
    'sets',
    '4535-1.json',
  );
  const categories =
    readFixture<{ id: number; name: string; sortOrder: number }[]>('categories.json');
  const present = new Set(
    set.parts.filter((p) => p.familyId === 'blacks').map((p) => p.categoryId),
  );
  const first = categories
    .filter((c) => present.has(c.id))
    .sort((a, b) => a.sortOrder - b.sortOrder)[0];

  await page.goto('/');
  await addSetFromSearch(page, '4535', /^LEGO Express Deluxe/);
  await openSetCard(page, /^LEGO Express Deluxe, 4535-1/);

  await expect(page.getByRole('heading', { name: 'Blacks', level: 2, exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: first.name, level: 3, exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/^\d[\d,]* to find · \d[\d,]* found$/)).toBeVisible();
});
