import type { ImageStore } from './imageCache';

// Native builds come later (APP-02): no Cache API, so nothing is saved and nothing is requested.
export function openImageStore(): ImageStore {
  return {
    supported: false,
    origin: '',
    keys: async () => new Set<string>(),
    put: async () => {},
    delete: async () => {},
  };
}
