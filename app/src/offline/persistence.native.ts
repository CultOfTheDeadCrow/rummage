import type { StorageProtection } from './storageStatus';

// Native storage is not subject to browser eviction; the Settings row reads "Unknown" there.
export async function requestPersistentStorage(): Promise<StorageProtection> {
  return 'unknown';
}

export async function readStorageProtection(): Promise<StorageProtection> {
  return 'unknown';
}

// No browser estimate on native; the Settings row reads "Unknown" there.
export async function readStorageUsage(): Promise<number | null> {
  return null;
}
