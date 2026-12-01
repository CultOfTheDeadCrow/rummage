// The platform-split seam for the service worker (OFFL-02): serviceWorker.web.ts registers /sw.js,
// serviceWorker.native.ts does nothing. Never rejects.
export declare function registerServiceWorker(): Promise<void>;
