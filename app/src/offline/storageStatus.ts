// Persistent-storage rules (OFFL-04, D-15). Platform-neutral and free of `navigator` so Jest can
// run it with fake storage objects: persistence.web.ts passes the real `navigator.storage`.

export type StorageProtection = 'protected' | 'not-protected' | 'unknown';

/** The part of `navigator.storage` the app uses. Either method may be missing. */
export interface StorageApi {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}

/**
 * Asks the browser to protect the data, unless it already does. Called on each cold start (so also
 * the first one) while `persisted()` is false: WebKit and Chromium grant by heuristic and never
 * show a prompt, so asking again costs nothing and a later grant is picked up. Never rejects.
 */
export async function ensurePersistence(api: StorageApi | undefined): Promise<StorageProtection> {
  if (!api || typeof api.persisted !== 'function' || typeof api.persist !== 'function') {
    return 'unknown';
  }
  try {
    if (await api.persisted()) return 'protected';
  } catch {
    return 'unknown';
  }
  try {
    return (await api.persist()) ? 'protected' : 'not-protected';
  } catch {
    return 'not-protected';
  }
}

/** Reads the current answer without ever calling `persist()` (Settings must never prompt). */
export async function readProtection(api: StorageApi | undefined): Promise<StorageProtection> {
  if (!api || typeof api.persisted !== 'function') return 'unknown';
  try {
    return (await api.persisted()) ? 'protected' : 'not-protected';
  } catch {
    return 'unknown';
  }
}

export interface StorageRowCopy {
  value: string;
  sub: string;
  tone: 'success' | 'text' | 'textMuted';
}

/** The Settings Storage row text (UI-SPEC "Settings Storage row"). State is always words. */
export function storageRowCopy(
  state: StorageProtection | 'checking',
  standalone: boolean,
): StorageRowCopy {
  switch (state) {
    case 'checking':
      return {
        value: 'Checking…',
        sub: 'Checking whether your data is protected.',
        tone: 'textMuted',
      };
    case 'protected':
      return {
        value: 'Protected',
        sub: "Kept by the browser, won't be cleared when space runs low.",
        tone: 'success',
      };
    case 'not-protected':
      return {
        value: 'Not protected',
        sub: standalone
          ? "Your browser hasn't granted protected storage."
          : 'Installing to the Home Screen helps.',
        tone: 'text',
      };
    case 'unknown':
      return {
        value: 'Unknown',
        sub: "This browser can't say whether your data is protected.",
        tone: 'textMuted',
      };
  }
}

/** The Settings "Storage used" value (SETT-01, D-20). Decimal units; "Unknown" without a reading. */
export function formatStorageUsed(bytes: number | null): string {
  if (bytes === null) return 'Unknown';
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}
