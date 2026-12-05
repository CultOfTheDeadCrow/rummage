import { relativeTime } from '../sorting/history';

// The words of the sync status (UI-SPEC "Settings: status line (Y1)" and the error table). Pure and
// free of React so Jest can pin every state. Errors are stored as a short code and mapped to copy
// here, at display time, so the copy can change without a data migration (D-13).

export type StatusKind = 'syncing' | 'synced' | 'never' | 'off' | 'error';

export interface StatusInput {
  enabled: boolean;
  /** A sync is running AND has been for sync.syncingDelayMs; the caller applies the delay. */
  running: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  /** The latest attempt could not reach the server. Never an error. */
  offlineNow: boolean;
}

export interface StatusLine {
  kind: StatusKind;
  /** The main line. Empty only for kind 'off' when the device never synced. */
  text: string;
  /** A second, quieter line, or null. */
  sub: string | null;
}

export const OFFLINE_SUB = "You're offline. Changes sync when you're back online.";

const ERROR_COPY: Record<string, string> = {
  'clock-ahead':
    "Your device's clock is more than 5 minutes ahead, so the server refused your changes. Fix the date and time on this device, then tap Sync now.",
  'key-rejected':
    "The server didn't accept your sync key. Check the key above, or generate a new one.",
  server:
    'The sync server had a problem. Your counts are safe on this device. Sync will try again.',
  'rate-limited': 'Too many sync requests. Sync will try again in a minute.',
  'invite-required':
    'This sync server needs an invite code before it saves a new sync key. Enter the code below. Your counts are safe on this device.',
  'capacity-reached':
    "The sync server is full and can't take new sync keys right now. Your counts are safe on this device. Tap Sync now to try again.",
  refused:
    'The server refused this progress because it is too large. Your counts are safe on this device.',
};

const NOTICE_COPY: Record<string, string> = {
  'clock-ahead': "Sync is paused because this device's clock is ahead.",
  'key-rejected': "Sync can't use your sync key.",
  'invite-required': 'Sync needs an invite code.',
};

/** The Settings copy for a stored error code; an unknown code reads as a server problem. */
export function errorCopy(code: string): string {
  return ERROR_COPY[code] ?? ERROR_COPY.server;
}

/** The Sets-screen sentence for the errors the user must act on; null for every other code. */
export function noticeCopy(code: string | null): string | null {
  return code === null ? null : (NOTICE_COPY[code] ?? null);
}

/** `Synced 2 min ago`, `Last synced yesterday`: the time with its first letter lower-cased. */
function withTime(prefix: string, atIso: string, now: Date): string {
  const time = relativeTime(atIso, now);
  return `${prefix} ${time.charAt(0).toLowerCase()}${time.slice(1)}`;
}

/** `Synced <time>` for the status line. */
export function syncedText(atIso: string, now: Date): string {
  return withTime('Synced', atIso, now);
}

/** The status line for the sync state at `now` (UI-SPEC status table). */
export function statusLine(state: StatusInput, now: Date): StatusLine {
  const { lastSyncedAt } = state;
  if (!state.enabled) {
    return {
      kind: 'off',
      text: lastSyncedAt ? withTime('Last synced', lastSyncedAt, now) : '',
      sub: null,
    };
  }
  if (state.running) return { kind: 'syncing', text: 'Syncing…', sub: null };
  if (state.lastError !== null) {
    return {
      kind: 'error',
      text: errorCopy(state.lastError),
      sub: lastSyncedAt ? `${withTime('Last synced', lastSyncedAt, now)}.` : null,
    };
  }
  if (lastSyncedAt) {
    return {
      kind: 'synced',
      text: syncedText(lastSyncedAt, now),
      sub: state.offlineNow ? OFFLINE_SUB : null,
    };
  }
  return {
    kind: 'never',
    text: state.offlineNow ? "Not synced yet. It will sync when you're online." : 'Not synced yet',
    sub: null,
  };
}
