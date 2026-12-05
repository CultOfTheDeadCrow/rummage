import { errorCopy, noticeCopy, statusLine, type StatusInput } from '../syncStatus';

// The words of the sync status (UI-SPEC "Settings: status line (Y1)", error table, Sets notice).

const NOW = new Date('2026-12-02T12:00:00.000Z');
const TWO_MIN_AGO = '2026-12-02T11:58:00.000Z';
const OFFLINE_SUB = "You're offline. Changes sync when you're back online.";

function input(overrides: Partial<StatusInput> = {}): StatusInput {
  return {
    enabled: true,
    running: false,
    lastSyncedAt: null,
    lastError: null,
    offlineNow: false,
    ...overrides,
  };
}

describe('statusLine', () => {
  it('says Syncing… while a sync has run past the delay', () => {
    expect(statusLine(input({ running: true, lastSyncedAt: TWO_MIN_AGO }), NOW)).toEqual({
      kind: 'syncing',
      text: 'Syncing…',
      sub: null,
    });
  });

  it('says Synced with the time, first letter lower-cased', () => {
    expect(statusLine(input({ lastSyncedAt: TWO_MIN_AGO }), NOW)).toEqual({
      kind: 'synced',
      text: 'Synced 2 min ago',
      sub: null,
    });
    expect(statusLine(input({ lastSyncedAt: '2026-12-02T11:59:50.000Z' }), NOW).text).toBe(
      'Synced just now',
    );
    expect(statusLine(input({ lastSyncedAt: '2026-12-01T09:00:00.000Z' }), NOW).text).toBe(
      'Synced yesterday',
    );
  });

  it('never synced, online and offline', () => {
    expect(statusLine(input(), NOW)).toEqual({
      kind: 'never',
      text: 'Not synced yet',
      sub: null,
    });
    expect(statusLine(input({ offlineNow: true }), NOW)).toEqual({
      kind: 'never',
      text: "Not synced yet. It will sync when you're online.",
      sub: null,
    });
  });

  it('synced earlier and offline now keeps the Synced line and adds the neutral offline line', () => {
    expect(statusLine(input({ lastSyncedAt: TWO_MIN_AGO, offlineNow: true }), NOW)).toEqual({
      kind: 'synced',
      text: 'Synced 2 min ago',
      sub: OFFLINE_SUB,
    });
  });

  it('Sync off says Last synced <time>, and nothing when it never synced', () => {
    expect(statusLine(input({ enabled: false, lastSyncedAt: TWO_MIN_AGO }), NOW)).toEqual({
      kind: 'off',
      text: 'Last synced 2 min ago',
      sub: null,
    });
    expect(statusLine(input({ enabled: false }), NOW)).toEqual({
      kind: 'off',
      text: '',
      sub: null,
    });
  });

  it('Sync off ignores a stored error and a running flag', () => {
    const off = statusLine(
      input({ enabled: false, running: true, lastError: 'server', lastSyncedAt: TWO_MIN_AGO }),
      NOW,
    );
    expect(off.kind).toBe('off');
  });

  it.each(['clock-ahead', 'key-rejected', 'server', 'rate-limited', 'refused'])(
    'error %s shows its copy, with the last sync under it when there was one',
    (code) => {
      expect(statusLine(input({ lastError: code }), NOW)).toEqual({
        kind: 'error',
        text: errorCopy(code),
        sub: null,
      });
      expect(statusLine(input({ lastError: code, lastSyncedAt: TWO_MIN_AGO }), NOW)).toEqual({
        kind: 'error',
        text: errorCopy(code),
        sub: 'Last synced 2 min ago.',
      });
    },
  );

  it('offline is never an error', () => {
    expect(statusLine(input({ offlineNow: true, lastSyncedAt: TWO_MIN_AGO }), NOW).kind).toBe(
      'synced',
    );
  });
});

describe('errorCopy', () => {
  it('has the UI-SPEC copy for the five codes', () => {
    expect(errorCopy('clock-ahead')).toBe(
      "Your device's clock is more than 5 minutes ahead, so the server refused your changes. Fix the date and time on this device, then tap Sync now.",
    );
    expect(errorCopy('key-rejected')).toBe(
      "The server didn't accept your sync key. Check the key above, or generate a new one.",
    );
    expect(errorCopy('server')).toBe(
      'The sync server had a problem. Your counts are safe on this device. Sync will try again.',
    );
    expect(errorCopy('rate-limited')).toBe(
      'Too many sync requests. Sync will try again in a minute.',
    );
    expect(errorCopy('refused')).toBe(
      'The server refused this progress because it is too large. Your counts are safe on this device.',
    );
  });

  it('reads an unknown stored code as a server problem', () => {
    expect(errorCopy('something-new')).toBe(errorCopy('server'));
  });
});

describe('invite and capacity errors', () => {
  it('have their own copy in the action', () => {
    expect(errorCopy('invite-required')).toBe(
      'This sync server needs an invite code before it saves a new sync key. Enter the code below. Your counts are safe on this device.',
    );
    expect(errorCopy('capacity-reached')).toBe(
      "The sync server is full and can't take new sync keys right now. Your counts are safe on this device. Tap Sync now to try again.",
    );
  });

  it('are an error status line with that text', () => {
    for (const code of ['invite-required', 'capacity-reached']) {
      expect(statusLine(input({ lastError: code }), NOW)).toEqual({
        kind: 'error',
        text: errorCopy(code),
        sub: null,
      });
    }
  });
});

describe('noticeCopy', () => {
  it('gives the Sets sentence for clock-ahead and key-rejected only', () => {
    expect(noticeCopy('clock-ahead')).toBe("Sync is paused because this device's clock is ahead.");
    expect(noticeCopy('key-rejected')).toBe("Sync can't use your sync key.");
    expect(noticeCopy('server')).toBeNull();
    expect(noticeCopy('rate-limited')).toBeNull();
    expect(noticeCopy('refused')).toBeNull();
    expect(noticeCopy('invite-required')).toBe('Sync needs an invite code.');
    expect(noticeCopy('capacity-reached')).toBeNull();
    expect(noticeCopy(null)).toBeNull();
  });
});
