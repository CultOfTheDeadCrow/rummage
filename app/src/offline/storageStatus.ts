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

/**
 * The Settings "Storage used" value (SETT-01, D-20). Decimal units (1 MB = 1,000,000 bytes):
 * "Less than 0.1 MB", one decimal below 10 MB, whole megabytes up to 999 MB, then "1.2 GB".
 * Rounds in integer tenths so a value that rounds up to 10.0 MB prints "10 MB" and one that
 * rounds up to 1000 MB prints "1.0 GB". "Unknown" without a reading.
 */
export function formatStorageUsed(bytes: number | null): string {
  if (bytes === null) return 'Unknown';
  if (bytes < 100_000) return 'Less than 0.1 MB';
  const tenthsOfMb = Math.round(bytes / 100_000);
  if (tenthsOfMb < 100) return `${(tenthsOfMb / 10).toFixed(1)} MB`;
  const wholeMb = Math.round(bytes / 1_000_000);
  if (wholeMb < 1000) return `${wholeMb} MB`;
  return `${(Math.round(bytes / 100_000_000) / 10).toFixed(1)} GB`;
}
