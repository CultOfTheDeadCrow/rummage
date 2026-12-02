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

/** The estimated bytes this origin stores; null without the estimate API or when the read fails. */
export async function readStorageUsage(): Promise<number | null> {
  const api = storageApi();
  if (!api || typeof api.estimate !== 'function') return null;
  try {
    const { usage } = await api.estimate();
    return typeof usage === 'number' && Number.isFinite(usage) && usage >= 0 ? usage : null;
  } catch {
    return null;
  }
}
