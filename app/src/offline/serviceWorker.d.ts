// The platform-split seam for the service worker (OFFL-02): serviceWorker.web.ts registers /sw.js,
// serviceWorker.native.ts does nothing. Never rejects.
export declare function registerServiceWorker(): Promise<void>;

/**
 * Tells the waiting worker to take over; the page reloads once when it has (D-10). Resolves false
 * when no worker is waiting. Only the user's tap on the update banner may call it.
 */
export declare function activateWaitingWorker(): Promise<boolean>;
