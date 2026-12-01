import { IMG_CACHE_NAME } from './cacheNames';
import type { ImageStore } from './imageCache';

// The same Cache API cache the service worker serves /img/ from, so an image saved here is also
// found by the worker (RESEARCH Pattern 3). The page writes it directly, so it works whether or not
// a worker controls the page.
export function openImageStore(): ImageStore {
  const supported = typeof caches !== 'undefined';
  let opened: Promise<Cache> | null = null;
  const cache = () => (opened ??= caches.open(IMG_CACHE_NAME));

  return {
    supported,
    origin: supported && typeof location !== 'undefined' ? location.origin : '',
    async keys() {
      const requests = await (await cache()).keys();
      return new Set(requests.map((request) => request.url));
    },
    async put(url, response) {
      await (await cache()).put(url, response);
    },
    async delete(url) {
      await (await cache()).delete(url, { ignoreVary: true });
    },
  };
}
