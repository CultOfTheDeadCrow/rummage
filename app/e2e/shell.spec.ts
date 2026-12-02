import { expect, test } from '@playwright/test';

const FOOTNOTE =
  'Set and part data from Rebrickable. Rummage isn’t affiliated with or endorsed by any brick manufacturer.';

test('home shows the title and the three tabs in order', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Rummage', { exact: true })).toBeVisible();

  const labels = ['Sets', 'Shopping list', 'Settings'];
  const xs: number[] = [];
  for (const label of labels) {
    const tab = page.getByRole('tab', { name: label });
    await expect(tab).toBeVisible();
    const box = await tab.boundingBox();
    expect(box, `${label} tab has a bounding box`).not.toBeNull();
    xs.push(box!.x);
  }
  expect(xs[0]).toBeLessThan(xs[1]);
  expect(xs[1]).toBeLessThan(xs[2]);
});

test('a deep link to /settings loads the Settings tab and shows the build stamp', async ({
  page,
}) => {
  await page.goto('/settings');
  await expect(page.getByText('Settings', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Build', { exact: true })).toBeVisible();
  await expect(page.getByText('test', { exact: true })).toBeVisible();
  await expect(page.getByText(FOOTNOTE, { exact: true })).toBeVisible();
});

test('Settings shows the Rebrickable footnote below the card and above the tab bar at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/settings');
  const footnote = page.getByText(FOOTNOTE, { exact: true });
  await expect(footnote).toBeVisible();
  // The Sync & backup card (plan 06-05) fills a 320 x 568 screen, so Settings scrolls: the footnote
  // is reached by scrolling to the end and must then sit fully above the tab bar.
  await footnote.scrollIntoViewIfNeeded();
  await expect(footnote).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('Set data', { exact: true })).toBeInViewport();

  const note = await footnote.boundingBox();
  const lastRow = await page.getByText('Set data', { exact: true }).boundingBox();
  const tab = await page.getByRole('tab', { name: 'Settings' }).boundingBox();
  expect(note && lastRow && tab).toBeTruthy();
  expect(note!.y).toBeGreaterThan(lastRow!.y + lastRow!.height);
  expect(note!.y + note!.height).toBeLessThanOrEqual(tab!.y);
  expect(note!.height).toBeGreaterThan(18);
});

test('/data/v1/meta.json is served from the fixture', async ({ request }) => {
  const response = await request.get('/data/v1/meta.json');
  expect(response.status()).toBe(200);
  const meta = await response.json();
  expect(meta.dataVersion).toBe('2026-11-28');
});

test('a missing set file is a 404 and never the HTML shell', async ({ request }) => {
  const response = await request.get('/data/v1/sets/no-such-set-1.json');
  expect(response.status()).toBe(404);
  expect(await response.text()).not.toContain('<html');
});

test('an unknown path falls back to index.html', async ({ request }) => {
  const response = await request.get('/some/deep/link');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
});
