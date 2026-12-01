// Cache names shared by the service worker build (build-sw.mjs) and the app (src/offline/cacheNames.ts).
//
// These MUST equal the constants in src/offline/cacheNames.ts: a Jest parity test
// (src/offline/__tests__/cacheNames.test.ts) fails when they drift. Renaming one strands the old
// cache on every installed device, so a rename needs a new worker that deletes the old names.
module.exports = {
  IMG_CACHE_NAME: 'rummage-img-v1',
  DATA_CACHE_NAME: 'rummage-data-v1',
  META_CACHE_NAME: 'rummage-data-meta-v1',
  INDEX_CACHE_NAME: 'rummage-index-v1',
};
