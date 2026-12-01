import type { StorageProtection } from './storageStatus';
import { ensurePersistence, readProtection } from './storageStatus';

function storageApi() {
  return typeof navigator === 'undefined' ? undefined : navigator.storage;
}

let requested: Promise<StorageProtection> | null = null;

/** One request per page load (StrictMode runs effects twice). */
export function requestPersistentStorage(): Promise<StorageProtection> {
  if (!requested) requested = ensurePersistence(storageApi());
  return requested;
}

export function readStorageProtection(): Promise<StorageProtection> {
  return readProtection(storageApi());
}
