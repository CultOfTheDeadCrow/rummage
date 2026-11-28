import { expect, test } from '@playwright/test';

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
