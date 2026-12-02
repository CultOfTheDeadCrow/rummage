import {
  ensurePersistence,
  formatStorageUsed,
  readProtection,
  storageRowCopy,
  type StorageApi,
} from '../storageStatus';

function fake(persisted: boolean | Error, persist?: boolean | Error) {
  const calls = { persisted: 0, persist: 0 };
  const api: StorageApi = {
    persisted: async () => {
      calls.persisted += 1;
      if (persisted instanceof Error) throw persisted;
      return persisted;
    },
    persist: async () => {
      calls.persist += 1;
      if (persist instanceof Error) throw persist;
      return persist ?? false;
    },
  };
  return { api, calls };
}

describe('ensurePersistence', () => {
  it('is unknown without a storage object or without the methods, and calls nothing', async () => {
    expect(await ensurePersistence(undefined)).toBe('unknown');
    expect(await ensurePersistence({})).toBe('unknown');
    expect(await ensurePersistence({ persisted: async () => true })).toBe('unknown');
  });

  it('does not ask again when the storage is already protected', async () => {
    const { api, calls } = fake(true);
    expect(await ensurePersistence(api)).toBe('protected');
    expect(calls.persist).toBe(0);
  });

  it('asks once when not protected and reports a grant', async () => {
    const { api, calls } = fake(false, true);
    expect(await ensurePersistence(api)).toBe('protected');
    expect(calls.persist).toBe(1);
  });

  it('asks once when not protected and reports a refusal', async () => {
    const { api, calls } = fake(false, false);
    expect(await ensurePersistence(api)).toBe('not-protected');
    expect(calls.persist).toBe(1);
  });

  it('is unknown when persisted() rejects and not protected when persist() rejects', async () => {
    expect(await ensurePersistence(fake(new Error('x')).api)).toBe('unknown');
    expect(await ensurePersistence(fake(false, new Error('x')).api)).toBe('not-protected');
  });
});

describe('readProtection', () => {
  it('reports true, false, missing and rejecting, and never calls persist()', async () => {
    const yes = fake(true);
    const no = fake(false, true);
    const broken = fake(new Error('x'), true);
    expect(await readProtection(yes.api)).toBe('protected');
    expect(await readProtection(no.api)).toBe('not-protected');
    expect(await readProtection(broken.api)).toBe('unknown');
    expect(await readProtection(undefined)).toBe('unknown');
    expect(await readProtection({})).toBe('unknown');
    expect(yes.calls.persist + no.calls.persist + broken.calls.persist).toBe(0);
  });
});

describe('storageRowCopy', () => {
  it('has the five UI-SPEC pairs with their tones', () => {
    expect(storageRowCopy('checking', false)).toEqual({
      value: 'Checking…',
      sub: 'Checking whether your data is protected.',
      tone: 'textMuted',
    });
    expect(storageRowCopy('protected', false)).toEqual({
      value: 'Protected',
      sub: "Kept by the browser, won't be cleared when space runs low.",
      tone: 'success',
    });
    expect(storageRowCopy('not-protected', false)).toEqual({
      value: 'Not protected',
      sub: 'Installing to the Home Screen helps.',
      tone: 'text',
    });
    expect(storageRowCopy('not-protected', true)).toEqual({
      value: 'Not protected',
      sub: "Your browser hasn't granted protected storage.",
      tone: 'text',
    });
    expect(storageRowCopy('unknown', false)).toEqual({
      value: 'Unknown',
      sub: "This browser can't say whether your data is protected.",
      tone: 'textMuted',
    });
  });
});

describe('formatStorageUsed', () => {
  it('reads Unknown without a reading', () => {
    expect(formatStorageUsed(null)).toBe('Unknown');
  });

  it('reads Less than 0.1 MB below 100,000 bytes', () => {
    expect(formatStorageUsed(0)).toBe('Less than 0.1 MB');
    expect(formatStorageUsed(99_999)).toBe('Less than 0.1 MB');
  });

  it('prints one decimal below 10 MB', () => {
    expect(formatStorageUsed(100_000)).toBe('0.1 MB');
    expect(formatStorageUsed(4_210_000)).toBe('4.2 MB');
    expect(formatStorageUsed(9_940_000)).toBe('9.9 MB');
  });

  it('prints whole megabytes from 9.95 MB, so it never reads 10.0 MB', () => {
    expect(formatStorageUsed(9_950_000)).toBe('10 MB');
    expect(formatStorageUsed(9_990_000)).toBe('10 MB');
    expect(formatStorageUsed(123_400_000)).toBe('123 MB');
    expect(formatStorageUsed(999_000_000)).toBe('999 MB');
  });

  it('switches to gigabytes with one decimal from 1,000 MB', () => {
    expect(formatStorageUsed(1_234_000_000)).toBe('1.2 GB');
    expect(formatStorageUsed(12_340_000_000)).toBe('12.3 GB');
  });
});
