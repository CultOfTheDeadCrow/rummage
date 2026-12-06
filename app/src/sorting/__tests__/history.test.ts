import { HISTORY_KEEP, HISTORY_PAGE } from '../../data/repositories';
import type { ChangeEntry } from '../../data/types';
import { sorting } from '../../theme/tokens';
import { entryText, relativeTime, undoChange } from '../history';

// Plan 03-05: the wording, the times and the undo rule of the Recent changes sheet (D-05 to D-07).
// Dates are built with local-time constructors so no case depends on the machine's time zone.

function entry(overrides: Partial<ChangeEntry> = {}): ChangeEntry {
  return {
    id: 1,
    setNum: 'T-1',
    partNum: '3001',
    colorId: 4,
    partName: 'Brick 2 x 4',
    colorName: 'Red',
    from: 3,
    to: 4,
    kind: 'step',
    at: '2026-11-28T10:00:00.000Z',
    ...overrides,
  };
}

describe('entryText', () => {
  it('words a +1 step', () => {
    expect(entryText(entry({ from: 3, to: 4 }))).toBe('+1 Brick 2 x 4 · Red');
  });

  it('words a -1 step with U+2212, not a hyphen', () => {
    const text = entryText(entry({ from: 4, to: 3 }));
    expect(text).toBe('−1 Brick 2 x 4 · Red');
    expect(text).not.toContain('-');
  });

  it('words a fill as Filled <a>→<b>', () => {
    expect(
      entryText(
        entry({ kind: 'fill', from: 0, to: 12, partName: 'Plate 1 x 2', colorName: 'Black' }),
      ),
    ).toBe('Filled 0→12 Plate 1 x 2 · Black');
  });

  it('words the undo of a fill by its applied delta', () => {
    expect(
      entryText(
        entry({ kind: 'undo', from: 12, to: 0, partName: 'Plate 1 x 2', colorName: 'Black' }),
      ),
    ).toBe('−12 Plate 1 x 2 · Black');
  });

  it('words a sync entry as Synced from another device, whatever its totals are', () => {
    const sync = entry({
      kind: 'sync',
      partNum: '',
      colorId: 0,
      partName: '',
      colorName: '',
      from: 4,
      to: 9,
    });
    expect(entryText(sync)).toBe('Synced from another device');
    expect(entryText({ ...sync, from: 9, to: 4 })).toBe('Synced from another device');
  });

  it('words an undo that adds parts as +n', () => {
    expect(entryText(entry({ kind: 'undo', from: 2, to: 5 }))).toBe('+3 Brick 2 x 4 · Red');
  });
});

describe('relativeTime', () => {
  const now = new Date(2026, 10, 28, 15, 0); // 28 Nov 2026 15:00 local
  const at = (date: Date) => date.toISOString();

  it('says Just now under a minute', () => {
    expect(relativeTime(at(new Date(2026, 10, 28, 14, 59, 30)), now)).toBe('Just now');
  });

  it('counts minutes up to 59', () => {
    expect(relativeTime(at(new Date(2026, 10, 28, 14, 55)), now)).toBe('5 min ago');
    expect(relativeTime(at(new Date(2026, 10, 28, 14, 1)), now)).toBe('59 min ago');
    expect(relativeTime(at(new Date(2026, 10, 28, 14, 59)), now)).toBe('1 min ago');
  });

  it('counts hours on the same calendar day', () => {
    expect(relativeTime(at(new Date(2026, 10, 28, 12, 0)), now)).toBe('3 h ago');
    expect(relativeTime(at(new Date(2026, 10, 28, 13, 59)), now)).toBe('1 h ago');
  });

  it('says Yesterday for the previous calendar day, even less than a day ago', () => {
    expect(relativeTime(at(new Date(2026, 10, 27, 22, 0)), now)).toBe('Yesterday');
    expect(relativeTime(at(new Date(2026, 10, 27, 0, 5)), now)).toBe('Yesterday');
    // 2 h before 01:00 is the previous evening: Yesterday, not "2 h ago".
    expect(relativeTime(at(new Date(2026, 10, 27, 23, 0)), new Date(2026, 10, 28, 1, 0))).toBe(
      'Yesterday',
    );
  });

  it('gives <d> <Mon> from two days back', () => {
    expect(relativeTime(at(new Date(2026, 10, 25, 9, 0)), now)).toBe('25 Nov');
    expect(relativeTime(at(new Date(2026, 9, 3, 9, 0)), now)).toBe('3 Oct');
  });

  it('says Just now for a timestamp in the future', () => {
    expect(relativeTime(at(new Date(2026, 10, 28, 15, 5)), now)).toBe('Just now');
  });
});

describe('undoChange', () => {
  it('applies the opposite delta and is enabled', () => {
    expect(undoChange(entry({ from: 3, to: 5 }), 5, 12)).toEqual({ delta: -2, disabled: false });
  });

  it('clamps at 0 after later taps, and is still enabled while that changes the count', () => {
    expect(undoChange(entry({ from: 3, to: 5 }), 1, 12)).toEqual({ delta: -2, disabled: false });
  });

  it('is disabled when the clamped result equals the current count', () => {
    expect(undoChange(entry({ from: 3, to: 5 }), 0, 12).disabled).toBe(true);
    // -1 (5 -> 4): the opposite is +1, which cannot go above required.
    expect(undoChange(entry({ from: 5, to: 4 }), 12, 12)).toEqual({ delta: 1, disabled: true });
  });

  it('undoes a fill by the whole fill', () => {
    expect(undoChange(entry({ kind: 'fill', from: 0, to: 12 }), 12, 12)).toEqual({
      delta: -12,
      disabled: false,
    });
  });

  it('never restores an absolute value: later taps are kept', () => {
    // The entry took 3 -> 5; two more taps made the count 7. Undo is -2, so 5, not 3.
    const { delta } = undoChange(entry({ from: 3, to: 5 }), 7, 12);
    expect(7 + delta).toBe(5);
  });
});

describe('undoChange of a sync entry', () => {
  const sync = entry({ kind: 'sync', partNum: '', colorId: 0, partName: '', colorName: '' });

  it('is disabled for every count, so the row has no Undo (D-15)', () => {
    for (const found of [0, 3, 12]) {
      expect(undoChange({ ...sync, from: 2, to: 9 }, found, 12).disabled).toBe(true);
    }
    expect(undoChange({ ...sync, from: 2, to: 9 }, 5, 0)).toEqual({ delta: 0, disabled: true });
  });
});

describe('history limit', () => {
  it('is the one value of the sorting tokens', () => {
    expect(HISTORY_PAGE).toBe(sorting.historyLimit);
    expect(HISTORY_PAGE).toBe(10);
    expect(HISTORY_KEEP).toBe(200);
  });
});
