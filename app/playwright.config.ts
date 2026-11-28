import { defineConfig, devices } from '@playwright/test';

// Serves the exported app in dist/ plus the golden fixture at /data/v1/ (RUMMAGE_DATA=fixture),
// so the suite is deterministic locally and in CI. Run `npm run export:test` first.
export default defineConfig({
  testDir: 'e2e',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:8100' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/serve-export.mjs',
    url: 'http://localhost:8100',
    env: { RUMMAGE_DATA: 'fixture', PORT: '8100' },
    reuseExistingServer: !process.env.CI,
  },
});
