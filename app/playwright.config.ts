import { defineConfig, devices } from '@playwright/test';

import { PWA_DIST_DIR } from './e2e/pwa/pwaDist';

// Serves the exported app in dist/ plus the golden fixture at /data/v1/ (RUMMAGE_DATA=fixture),
// so the suite is deterministic locally and in CI. Run `npm run export:test` first.
//
// Two projects: `chromium` blocks service workers so every page.route-based spec keeps
// intercepting (a controlling worker would answer first); `pwa` allows them and runs against its
// own server on 8101 with COOP/COEP, a stubbed /img/ and a private copy of dist/.
export default defineConfig({
  testDir: 'e2e',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:8100' },
  projects: [
    {
      name: 'chromium',
      testIgnore: /pwa\//,
      use: { ...devices['Desktop Chrome'], serviceWorkers: 'block' },
    },
    {
      name: 'pwa',
      testMatch: /pwa\/.*\.spec\.ts/,
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'allow',
        baseURL: 'http://localhost:8101',
      },
    },
  ],
  webServer: [
    {
      command: 'node scripts/serve-export.mjs',
      url: 'http://localhost:8100',
      env: { RUMMAGE_DATA: 'fixture', PORT: '8100' },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node scripts/serve-export.mjs',
      url: 'http://localhost:8101',
      env: {
        RUMMAGE_DATA: 'fixture',
        PORT: '8101',
        COI: '1',
        IMG_STUB: '1',
        DIST_COPY_TO: PWA_DIST_DIR,
      },
      reuseExistingServer: false,
    },
  ],
});
