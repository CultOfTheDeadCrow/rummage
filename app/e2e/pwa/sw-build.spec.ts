import fs from 'node:fs';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { PWA_DIST_DIR } from './pwaDist';

// OFFL-02 / Pitfall 6: sw.js is generated after the export, names every file of the final dist/
// and nothing that is deleted or rewritten later. Runs in the `pwa` project against its server.

// Pitfall 6: the sync service owns /api/. A navigation to it must never be answered with the app
// shell from the precache, so the navigation fallback denies it, and no runtime route caches it.
test('sw.js keeps /api/ out of the navigation fallback and the runtime caches', async () => {
  const body = fs.readFileSync(path.join(PWA_DIST_DIR, 'sw.js'), 'utf8');
  expect(body).toContain('/^\\/api\\//');
  expect(body).not.toMatch(/pathname\.startsWith\(["']\/api\//);
});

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
