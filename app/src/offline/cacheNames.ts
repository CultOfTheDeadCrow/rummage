// The Cache Storage names the service worker writes (OFFL-02). scripts/sw-config.js holds the same
// four names for the build script; a Jest test fails when the two files drift. Renaming one strands
// the old cache on every installed device.
export const IMG_CACHE_NAME = 'rummage-img-v1';
export const DATA_CACHE_NAME = 'rummage-data-v1';
export const META_CACHE_NAME = 'rummage-data-meta-v1';
export const INDEX_CACHE_NAME = 'rummage-index-v1';
