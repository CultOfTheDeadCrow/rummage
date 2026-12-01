import { DATA_CACHE_NAME, IMG_CACHE_NAME, INDEX_CACHE_NAME, META_CACHE_NAME } from '../cacheNames';

// scripts/sw-config.js is CommonJS so the build script and this test can both load it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const swConfig = require('../../../scripts/sw-config.js') as Record<string, string>;

describe('cache names', () => {
  it('match between the app and the service worker build', () => {
    expect(swConfig.IMG_CACHE_NAME).toBe(IMG_CACHE_NAME);
    expect(swConfig.DATA_CACHE_NAME).toBe(DATA_CACHE_NAME);
    expect(swConfig.META_CACHE_NAME).toBe(META_CACHE_NAME);
    expect(swConfig.INDEX_CACHE_NAME).toBe(INDEX_CACHE_NAME);
  });

  it('are four different caches', () => {
    expect(new Set([IMG_CACHE_NAME, DATA_CACHE_NAME, META_CACHE_NAME, INDEX_CACHE_NAME]).size).toBe(
      4,
    );
  });
});
