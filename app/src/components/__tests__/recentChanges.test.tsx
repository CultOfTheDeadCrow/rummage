import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RepositoriesProvider } from '../../data/RepositoriesProvider';
import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { Repositories } from '../../data/repositories';
import type { ApplyResult, Change, SetFile, SetFilePart } from '../../data/types';
import { createSorting, type Sorting } from '../../sorting/createSorting';
import { partKey } from '../../sorting/store';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { darkPalette } from '../../theme/tokens';
import { PrimaryButton } from '../PrimaryButton';
import { RecentChangesSheet } from '../RecentChangesSheet';

// Plan 03-05: the states of the Recent changes sheet (UI-SPEC S8) and the secondary button.

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const T0 = '2026-11-29T10:00:00.000Z';
const SET = 'H-1';
const TITLE = 'Recent changes';
const FOOTNOTE = 'History stays on this device.';
const FAILURE = "Couldn't save. Tap to retry.";

function part(partNum: string, name: string, quantity: number): SetFilePart {
  return {
    partNum,
    name,
    colorId: 4,
    colorName: 'Red',
    colorHex: 'C91A09',
    isTrans: false,
    familyId: 'reds',
    categoryId: 1,
    elementId: null,
    sizeKey: null,
    quantity,
    imgUrl: null,
  };
}

function setFile(): SetFile {
  return {
    setNum: SET,
    name: 'History Set',
    year: 2026,
    imgUrl: null,
    dataVersion: 'test',
    parts: [part('A', 'Part A', 12), part('B', 'Part B', 12)],
    spares: [],
  };
}

const KEY_A = partKey('A', 4);
const KEY_B = partKey('B', 4);

interface Harness {
  repos: Repositories;
  sorting: Sorting;
  onClose: jest.Mock;
}

/** Stores some changes first (`seed`), then builds the sorting wiring from what is stored. */
async function harness(
  seed: (repos: Repositories) => Promise<void> = async () => undefined,
  apply?: (change: Change) => Promise<ApplyResult | null>,
): Promise<Harness> {
  const repos = createMemoryRepositories();
  await repos.sets.addSet(setFile(), T0);
  await seed(repos);
  const parts = await repos.sets.loadParts(SET);
  const sorting = createSorting(parts, (p, change) =>
    apply
      ? apply(change)
      : repos.progress.applyChange(
          p.setNum,
          p.partNum,
          p.colorId,
          change,
          new Date().toISOString(),
        ),
  );
  return { repos, sorting, onClose: jest.fn() };
}

async function step(repos: Repositories, partNum: string, delta: 1 | -1, at = new Date()) {
  await repos.progress.applyChange(SET, partNum, 4, { kind: 'step', delta }, at.toISOString());
}

async function renderSheet(h: Harness, visible = true) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <RepositoriesProvider repositories={h.repos}>
          <RecentChangesSheet
            visible={visible}
            setNum={SET}
            onClose={h.onClose}
            store={h.sorting.store}
            actions={h.sorting.actions}
            queue={h.sorting.queue}
          />
        </RepositoriesProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

function renderThemed(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

function undoButtons() {
  return screen.getAllByRole('button', { name: /^Undo: / });
}

describe('RecentChangesSheet', () => {
  it("with no entries shows 'No changes yet.' and no footnote", async () => {
    await renderSheet(await harness());
    expect(await screen.findByText('No changes yet.')).toBeTruthy();
    expect(screen.queryByText(FOOTNOTE)).toBeNull();
    expect(screen.queryAllByRole('button', { name: /^Undo: / })).toHaveLength(0);
  });

  it('shows the header only until the stored list has loaded', async () => {
    const h = await harness();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const list = h.repos.progress.listChanges.bind(h.repos.progress);
    h.repos.progress.listChanges = async (setNum, options) => {
      await gate;
      return list(setNum, options);
    };
    await renderSheet(h);
    expect(screen.getByText(TITLE)).toBeTruthy();
    expect(screen.queryByText('No changes yet.')).toBeNull();
    await act(async () => release());
    expect(await screen.findByText('No changes yet.')).toBeTruthy();
  });

  it('shows the first 10 of 12 stored changes, newest first, with the footnote', async () => {
    const h = await harness(async (repos) => {
      // Alternating parts so each row is told apart: the newest change is on Part B.
      for (let i = 0; i < 6; i++) {
        await step(repos, 'A', 1);
        await step(repos, 'B', 1);
      }
    });
    await renderSheet(h);
    expect(await screen.findByText(FOOTNOTE)).toBeTruthy();
    const rows = undoButtons();
    expect(rows).toHaveLength(10);
    expect(rows[0].props.accessibilityLabel).toBe('Undo: +1 Part B · Red');
    expect(rows[1].props.accessibilityLabel).toBe('Undo: +1 Part A · Red');
  });

  it('offers Show older only when more entries exist, and names how many', async () => {
    const few = await harness(async (repos) => step(repos, 'A', 1));
    await renderSheet(few);
    await screen.findByText(FOOTNOTE);
    expect(screen.queryByRole('button', { name: /older change/ })).toBeNull();
  });

  it('reads `Show older changes` for one older entry and `Show 10 older changes` for ten', async () => {
    const one = await harness(async (repos) => {
      for (let i = 0; i < 6; i++) {
        await step(repos, 'A', 1);
        if (i < 5) await step(repos, 'B', 1);
      }
    }); // 11 entries: 10 shown, 1 older
    const { unmount } = await renderSheet(one);
    await screen.findByText(FOOTNOTE);
    expect(undoButtons()).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'Show older changes' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show 10 older changes' })).toBeNull();
    unmount();

    const ten = await harness(async (repos) => {
      for (let i = 0; i < 10; i++) {
        await step(repos, 'A', 1);
        await step(repos, 'B', 1);
      }
    }); // 20 entries: 10 shown, 10 older
    await renderSheet(ten);
    await screen.findByText(FOOTNOTE);
    expect(screen.getByRole('button', { name: 'Show 10 older changes' })).toBeTruthy();
  });

  it('appends 10 more per Show older until every entry is listed, then the button goes', async () => {
    const h = await harness(async (repos) => {
      for (let i = 0; i < 12; i++) {
        await step(repos, 'A', 1);
        await step(repos, 'B', 1);
      }
    }); // 24 entries
    await renderSheet(h);
    await screen.findByText(FOOTNOTE);
    expect(undoButtons()).toHaveLength(10);

    await fireEvent.press(screen.getByRole('button', { name: 'Show 10 older changes' }));
    await screen.findByRole('button', { name: 'Show older changes' });
    expect(undoButtons()).toHaveLength(20);

    await fireEvent.press(screen.getByRole('button', { name: 'Show older changes' }));
    await act(async () => undefined);
    expect(undoButtons()).toHaveLength(24);
    expect(screen.queryByRole('button', { name: /older change/ })).toBeNull();
    // The footnote stays under the list.
    expect(screen.getByText(FOOTNOTE)).toBeTruthy();
  });

  it('shows one row with no divider, and the footnote after it', async () => {
    const h = await harness(async (repos) => step(repos, 'A', 1));
    await renderSheet(h);
    expect(await screen.findByText(FOOTNOTE)).toBeTruthy();
    expect(undoButtons()).toHaveLength(1);
    const row = screen.getByTestId(/^change-row-/);
    expect(StyleSheet.flatten(row.props.style).borderTopWidth ?? 0).toBe(0);
  });

  it('puts a divider between rows only', async () => {
    const h = await harness(async (repos) => {
      await step(repos, 'A', 1);
      await step(repos, 'B', 1);
    });
    await renderSheet(h);
    await screen.findByText(FOOTNOTE);
    const [first, second] = screen.getAllByTestId(/^change-row-/);
    expect(StyleSheet.flatten(first.props.style).borderTopWidth ?? 0).toBe(0);
    expect(StyleSheet.flatten(second.props.style).borderTopWidth).toBe(1);
  });

  it('words an entry and its time', async () => {
    const h = await harness(async (repos) => step(repos, 'A', 1));
    await renderSheet(h);
    expect(await screen.findByText('+1 Part A · Red')).toBeTruthy();
    expect(screen.getByText('Just now')).toBeTruthy();
  });

  it('shows a sync entry as one row with its words, an icon and no Undo button (D-15)', async () => {
    const h = await harness(async (repos) => {
      await step(repos, 'A', 1);
      // A merge from another device: one summary row written with the merge, newest of the set.
      await repos.sync.applyRemoteSet(
        SET,
        {
          updatedAt: new Date(Date.now() + 1000).toISOString(),
          deletedAt: null,
          dataVersion: 'test',
          onShoppingList: false,
          currentPile: null,
          found: [['B', 4, 5]],
        },
        new Date().toISOString(),
      );
    });
    await renderSheet(h);
    expect(await screen.findByText('Synced from another device')).toBeTruthy();
    const [syncRow, stepRow] = screen.getAllByTestId(/^change-row-/);
    // The sync row has no Undo and no empty slot; the step row below it keeps its Undo.
    expect(within(syncRow).queryAllByRole('button')).toHaveLength(0);
    expect(within(stepRow).getAllByRole('button')).toHaveLength(1);
    expect(undoButtons()).toHaveLength(1);
    expect(undoButtons()[0].props.accessibilityLabel).toBe('Undo: +1 Part A · Red');
    expect(within(syncRow).getByText('Just now')).toBeTruthy();
  });

  it('applies the opposite delta on Undo and removes that step, adding none', async () => {
    const h = await harness(async (repos) => step(repos, 'A', 1));
    await renderSheet(h);
    const undo = await screen.findByRole('button', { name: 'Undo: +1 Part A · Red' });
    expect(h.sorting.store.getFound(KEY_A)).toBe(1);

    await fireEvent.press(undo);
    expect(h.sorting.store.getFound(KEY_A)).toBe(0); // optimistic, same store as a tap

    // The row leaves the sheet at once and no new row takes the top.
    expect(screen.queryAllByRole('button', { name: /^Undo: / })).toHaveLength(0);
    expect(await screen.findByText('No changes yet.')).toBeTruthy();
    await act(async () => h.sorting.queue.idle());
    expect(await h.repos.progress.listChanges(SET)).toEqual([]);
    expect(await h.repos.sets.loadParts(SET)).toEqual(
      expect.arrayContaining([expect.objectContaining({ partNum: 'A', found: 0 })]),
    );
  });

  it('keeps later taps: undo is a delta, not the old value', async () => {
    const h = await harness(async (repos) => step(repos, 'A', 1));
    await renderSheet(h);
    const undo = await screen.findByRole('button', { name: 'Undo: +1 Part A · Red' });
    await act(async () => h.sorting.actions.step(KEY_A, 1)); // 1 -> 2 after the entry
    await fireEvent.press(undo);
    expect(h.sorting.store.getFound(KEY_A)).toBe(1); // not 0
  });

  it('disables Undo when the opposite delta changes nothing', async () => {
    const h = await harness(async (repos) => {
      await step(repos, 'A', 1); // 0 -> 1
      await step(repos, 'A', -1); // 1 -> 0: the count is 0 again
    });
    await renderSheet(h);
    await screen.findByText(FOOTNOTE);
    // The older +1 would need -1 at 0: nothing to undo. The newer -1 would add one back.
    expect(screen.getByRole('button', { name: 'Undo: +1 Part A · Red' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Undo: −1 Part A · Red' })).toBeEnabled();
  });

  it('puts the row back and shows the banner when the undo write fails', async () => {
    let failing = true;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const h = await harness(
      async (repos) => step(repos, 'A', 1),
      async (change) => {
        await gate; // the write is in flight while the row and the count are checked
        if (failing) return null;
        return h.repos.progress.applyChange(SET, 'A', 4, change, new Date().toISOString());
      },
    );
    await renderSheet(h);
    const undo = await screen.findByRole('button', { name: 'Undo: +1 Part A · Red' });
    await fireEvent.press(undo);
    // The row leaves at once, with the count, before the write answers.
    expect(h.sorting.store.getFound(KEY_A)).toBe(0);
    expect(screen.queryAllByRole('button', { name: /^Undo: / })).toHaveLength(0);
    await act(async () => release());

    // The write fails: the count reverts, the row is back in its place, the banner shows.
    expect(await screen.findByRole('button', { name: FAILURE })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Undo: +1 Part A · Red' })).toBeTruthy();
    expect(h.sorting.store.getFound(KEY_A)).toBe(1);
    expect(screen.queryByText('No changes yet.')).toBeNull();

    // One retry stores it: the banner and the row both go.
    failing = false;
    await fireEvent.press(screen.getByRole('button', { name: FAILURE }));
    await act(async () => undefined);
    expect(screen.queryByText(FAILURE)).toBeNull();
    expect(h.sorting.store.getFound(KEY_A)).toBe(0);
    expect(screen.queryAllByRole('button', { name: /^Undo: / })).toHaveLength(0);
  });

  it('shows the failure banner above the list, keeps the sheet open, and retries on press', async () => {
    let failing = true;
    const h = await harness(
      async (repos) => step(repos, 'A', 1),
      async (change) => {
        if (failing) return null;
        return { found: change.kind === 'step' ? 2 : 0, entry: null };
      },
    );
    await renderSheet(h);
    await screen.findByText(FOOTNOTE);
    expect(screen.queryByText(FAILURE)).toBeNull();

    await act(async () => h.sorting.actions.step(KEY_B, 1));
    const banner = await screen.findByRole('button', { name: FAILURE });
    expect(banner).toBeTruthy();
    expect(screen.getByText(TITLE)).toBeTruthy(); // still open
    expect(h.onClose).not.toHaveBeenCalled();
    expect(h.sorting.store.getFound(KEY_B)).toBe(0); // reverted to the stored count

    failing = false;
    await fireEvent.press(banner);
    await act(async () => undefined);
    expect(screen.queryByText(FAILURE)).toBeNull();
  });

  it('closes from the Close button and from the scrim', async () => {
    const h = await harness();
    await renderSheet(h);
    await fireEvent.press(await screen.findByRole('button', { name: 'Close recent changes' }));
    expect(h.onClose).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('recent-changes-scrim'));
    expect(h.onClose).toHaveBeenCalledTimes(2);
  });

  it('has a level-2 heading and no scrim in the accessibility tree', async () => {
    await renderSheet(await harness());
    const heading = await screen.findByRole('heading', { name: TITLE });
    expect(heading.props['aria-level']).toBe(2);
    expect(screen.getByTestId('recent-changes-scrim').props.accessible).toBe(false);
  });

  it('renders nothing while not visible', async () => {
    await renderSheet(await harness(), false);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('makes every pressable at least 44 by 44', async () => {
    const h = await harness(async (repos) => step(repos, 'A', 1));
    await renderSheet(h);
    await screen.findByText(FOOTNOTE);
    const close = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Close recent changes' }).props.style,
    );
    expect(close.width).toBeGreaterThanOrEqual(44);
    expect(close.height).toBeGreaterThanOrEqual(44);
    const undo = StyleSheet.flatten(undoButtons()[0].props.style);
    expect(undo.minHeight).toBeGreaterThanOrEqual(44);
  });
});

describe('PrimaryButton variants', () => {
  function styleOf(name: string) {
    return StyleSheet.flatten(screen.getByRole('button', { name }).props.style);
  }

  it('secondary has a transparent fill, a borderStrong border and the text colour label', async () => {
    await renderThemed(<PrimaryButton variant="secondary" label="Undo" onPress={jest.fn()} />);
    const style = styleOf('Undo');
    expect(style.backgroundColor).toBe('transparent');
    expect(style.borderWidth).toBe(1);
    expect(style.borderColor).toBe(darkPalette.borderStrong);
    expect(StyleSheet.flatten(screen.getByText('Undo').props.style).color).toBe(darkPalette.text);
    // No accent anywhere on a secondary button.
    expect(JSON.stringify(style)).not.toContain(darkPalette.accent);
  });

  it('secondary disabled keeps the outline and uses the disabled text colour', async () => {
    await renderThemed(
      <PrimaryButton variant="secondary" label="Undo" onPress={jest.fn()} disabled />,
    );
    expect(styleOf('Undo').borderColor).toBe(darkPalette.borderStrong);
    expect(StyleSheet.flatten(screen.getByText('Undo').props.style).color).toBe(
      darkPalette.disabled,
    );
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('primary is unchanged: accent fill, onAccent label', async () => {
    await renderThemed(<PrimaryButton label="Next" onPress={jest.fn()} />);
    expect(styleOf('Next').backgroundColor).toBe(darkPalette.accent);
    expect(StyleSheet.flatten(screen.getByText('Next').props.style).color).toBe(
      darkPalette.onAccent,
    );
  });

  it('accessibilityLabel replaces the label for assistive tech only', async () => {
    const onPress = jest.fn();
    await renderThemed(
      <PrimaryButton
        variant="secondary"
        label="Undo"
        accessibilityLabel="Undo: +1 Brick"
        onPress={onPress}
      />,
    );
    expect(screen.getByText('Undo')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo: +1 Brick' }));
    expect(onPress).toHaveBeenCalled();
  });
});
