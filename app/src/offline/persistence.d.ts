// The platform-split seam for persistent storage (OFFL-04): persistence.web.ts talks to
// navigator.storage, persistence.native.ts answers 'unknown'. Neither ever rejects.
import type { StorageProtection } from './storageStatus';

/** Asks for protected storage (once per page load). Called from OfflineStartup, never from Settings. */
export declare function requestPersistentStorage(): Promise<StorageProtection>;
/** Reads the current answer without prompting. */
export declare function readStorageProtection(): Promise<StorageProtection>;
/** Bytes the origin uses (navigator.storage.estimate().usage), or null when it cannot be read. */
export declare function readStorageUsage(): Promise<number | null>;
