// Writes dist/sw.js with workbox-build generateSW. It must be the LAST step of every web export
// (npm run export, npm run export:test, the Docker build), so the precache list always matches the
// final dist/ (a precache entry for a file that is later removed makes the install fail).
//
//   - precaches the app shell (everything in dist/ except sw.js, build.txt and metadata.json)
//   - /img/*                         cache-first,   rummage-img-v1 (200 only, never evicted)
//   - /data/v1/meta.json             network-first, rummage-data-meta-v1
//   - /data/v1/sets/index.json       network-first, rummage-index-v1 (a nightly build adds sets)
//   - /data/v1/sets/<set>.json       cache-first,   rummage-data-v1
//   - skipWaiting stays false: a new worker waits until the user chooses to update (D-10)
//   - navigation fallback to /index.html, except /api/ (the sync service), /data/, /img/,
//     /build.txt and /sw.js; /api/ also has no runtime cache route, so sync traffic is never cached
//
// Phase 8 hazard: set files are cache-first, so a data refresh must bypass rummage-data-v1
// (RESEARCH Pitfall 10), or devices keep serving the old set file.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { generateSW } from 'workbox-build';

const require = createRequire(import.meta.url);
const {
  IMG_CACHE_NAME,
  DATA_CACHE_NAME,
  META_CACHE_NAME,
  INDEX_CACHE_NAME,
} = require('./sw-config.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`${path.join(dist, 'index.html')} not found: run expo export first`);
  process.exit(1);
}

const { count, size, warnings } = await generateSW({
  globDirectory: dist,
  swDest: path.join(dist, 'sw.js'),
  globPatterns: ['**/*'],
  globIgnores: ['sw.js', 'workbox-*.js', 'build.txt', 'metadata.json'],
  maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
  inlineWorkboxRuntime: true,
  sourcemap: false,
  mode: 'production',
  cleanupOutdatedCaches: true,
  skipWaiting: false,
  clientsClaim: true,
  navigateFallback: '/index.html',
  navigateFallbackDenylist: [/^\/api\//, /^\/data\//, /^\/img\//, /^\/build\.txt$/, /^\/sw\.js$/],
  runtimeCaching: [
    {
      urlPattern: ({ url }) => url.pathname.startsWith('/img/'),
      handler: 'CacheFirst',
      options: {
        cacheName: IMG_CACHE_NAME,
        // No expiration plugin: it would evict images saved for offline use.
        cacheableResponse: { statuses: [200] },
        matchOptions: { ignoreVary: true },
      },
    },
    {
      urlPattern: ({ url }) => url.pathname === '/data/v1/meta.json',
      handler: 'NetworkFirst',
      options: { cacheName: META_CACHE_NAME, networkTimeoutSeconds: 3 },
    },
    {
      // The search index must refresh when a nightly build adds sets; offline it falls back to the
      // last copy. The timeout covers a stalled link that is "online" but never answers (WR-06):
      // without it the cached copy is only used after a network error.
      urlPattern: ({ url }) => url.pathname === '/data/v1/sets/index.json',
      handler: 'NetworkFirst',
      options: { cacheName: INDEX_CACHE_NAME, networkTimeoutSeconds: 5 },
    },
    {
      urlPattern: ({ url }) => /^\/data\/v1\/sets\/(?!index\.json$)[^/]+\.json$/.test(url.pathname),
      handler: 'CacheFirst',
      options: { cacheName: DATA_CACHE_NAME, cacheableResponse: { statuses: [200] } },
    },
  ],
});

if (warnings.length > 0) {
  throw new Error(`generateSW warnings:\n${warnings.join('\n')}`);
}
console.log(`sw.js: ${count} precache entries, ${(size / 1024).toFixed(1)} KiB`);
