import { expect, test } from '@playwright/test';

// OFFL-02 / Pitfall 6: sw.js is generated after the export, names every file of the final dist/
// and nothing that is deleted or rewritten later. Runs in the `pwa` project against its server.

test('sw.js is served no-cache and its precache list matches the served export', async ({
  request,
}) => {
  const response = await request.get('/sw.js');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toContain('no-cache');

  const body = await response.text();
  expect(body).toContain('SKIP_WAITING');
  expect(body).toContain('rummage-img-v1');

  // generateSW's production output writes {url:"...",revision:...}.
  const urls = [...body.matchAll(/url:\s*"([^"]+)"/g)].map((match) => match[1]);
  expect(urls.length).toBeGreaterThanOrEqual(10);
  expect(urls.some((url) => url === 'index.html' || url === '/index.html')).toBe(true);
  expect(urls.some((url) => url.includes('_expo/static/js/web/'))).toBe(true);
  for (const url of urls) {
    expect(url).not.toMatch(/(build\.txt|metadata\.json|sw\.js)$/);
  }

  for (const url of urls) {
    const asset = await request.get(url.startsWith('/') ? url : `/${url}`);
    expect(asset.status(), url).toBe(200);
  }
});
