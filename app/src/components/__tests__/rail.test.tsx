import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { SetPartRecord } from '../../data/types';
import { createSortingStore, partKey, type SortingStore } from '../../sorting/store';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { FooterBar } from '../FooterBar';
import { PileChip } from '../PileChip';
import { PileDoneBanner } from '../PileHeader';
import { SortingHeader } from '../SortingHeader';

jest.mock('expo-router', () => ({
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn() }),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderThemed(ui: ReactElement) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

function part(partNum: string, required: number, found: number, familyId: string): SetPartRecord {
  return {
    setNum: 'T-1',
    partNum,
    colorId: 1,
    required,
    found,
    name: `Part ${partNum}`,
    colorName: 'Red',
    colorHex: 'C91A09',
    isTrans: false,
    familyId,
    categoryId: 1,
    elementId: null,
    sizeKey: null,
    imgUrl: null,
  };
}

const nameOf = (id: string) => ({ reds: 'Reds', grays: 'Light grays' })[id] ?? id;

describe('PileChip', () => {
  function chip(store: SortingStore, selected = false, onSelect = jest.fn()) {
    return renderThemed(
      <PileChip
        familyId="reds"
        name="Reds"
        swatchHex="C91A09"
        selected={selected}
        store={store}
        onSelect={onSelect}
      />,
    );
  }

  it("is labelled 'Reds, 24 left' and shows '24 left'", async () => {
    await chip(createSortingStore([part('A', 30, 6, 'reds')]));
    expect(screen.getByRole('button', { name: 'Reds, 24 left' })).toBeTruthy();
    expect(screen.getByText('Reds')).toBeTruthy();
    expect(screen.getByText('24 left')).toBeTruthy();
  });

  it("is labelled 'Reds, done' and shows 'Done' with nothing left", async () => {
    await chip(createSortingStore([part('A', 5, 5, 'reds')]));
    expect(screen.getByRole('button', { name: 'Reds, done' })).toBeTruthy();
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.queryByText(/ left$/)).toBeNull();
  });

  it('sets aria-pressed true when selected and false otherwise', async () => {
    const store = createSortingStore([part('A', 5, 0, 'reds')]);
    const view = await chip(store, true);
    expect(screen.getByRole('button', { name: 'Reds, 5 left' }).props['aria-pressed']).toBe(true);
    await view.unmount();
    await chip(store, false);
    expect(screen.getByRole('button', { name: 'Reds, 5 left' }).props['aria-pressed']).toBe(false);
  });

  it('selects its family when pressed', async () => {
    const onSelect = jest.fn();
    await chip(createSortingStore([part('A', 5, 0, 'reds')]), false, onSelect);
    await fireEvent.press(screen.getByRole('button', { name: 'Reds, 5 left' }));
    expect(onSelect).toHaveBeenCalledWith('reds');
  });

  it('follows a tap and switches to Done at once', async () => {
    const store = createSortingStore([part('A', 2, 1, 'reds')]);
    await chip(store);
    expect(screen.getByText('1 left')).toBeTruthy();
    await act(async () => {
      store.step(partKey('A', 1), 1);
    });
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reds, done' })).toBeTruthy();
  });
});

describe('FooterBar', () => {
  async function footer(store: SortingStore, familyId = 'reds', order = ['reds', 'grays']) {
    const onNext = jest.fn();
    await renderThemed(
      <FooterBar
        store={store}
        familyId={familyId}
        pileName={nameOf(familyId)}
        order={order}
        nameOf={nameOf}
        onNext={onNext}
      />,
    );
    return { onNext };
  }

  it("reads '24 left in reds' and 'Next: Light grays'", async () => {
    const { onNext } = await footer(
      createSortingStore([part('A', 30, 6, 'reds'), part('B', 4, 0, 'grays')]),
    );
    expect(screen.getByText('24 left in reds')).toBeTruthy();
    expect(screen.getByText('Missing parts go to your shopping list as you go')).toBeTruthy();
    const next = screen.getByRole('button', { name: 'Next: Light grays' });
    await fireEvent.press(next);
    expect(onNext).toHaveBeenCalledWith('grays');
  });

  it("reads 'Last pile', disabled, when only this pile has parts left", async () => {
    const { onNext } = await footer(
      createSortingStore([part('A', 30, 6, 'reds'), part('B', 4, 4, 'grays')]),
    );
    const button = screen.getByRole('button', { name: 'Last pile' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onNext).not.toHaveBeenCalled();
  });

  it("reads 'All piles done', disabled, when everything is found", async () => {
    await footer(createSortingStore([part('A', 3, 3, 'reds'), part('B', 4, 4, 'grays')]));
    expect(screen.getByRole('button', { name: 'All piles done' })).toBeDisabled();
    expect(screen.getByText('Nothing left in reds')).toBeTruthy();
  });

  it("reads 'Nothing left in reds' with a full-width Next when the pile is done and another waits", async () => {
    await footer(createSortingStore([part('A', 3, 3, 'reds'), part('B', 4, 0, 'grays')]));
    expect(screen.getByText('Nothing left in reds')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Next: Light grays' });
    expect(button).toBeEnabled();
    const style = Array.isArray(button.props.style)
      ? Object.assign({}, ...button.props.style.flat())
      : button.props.style;
    expect(style.width).toBe('100%');
    expect(style.maxWidth).toBe(640);
  });

  it('keeps the Next button at most 58% wide while the pile has parts left', async () => {
    await footer(createSortingStore([part('A', 3, 0, 'reds'), part('B', 4, 0, 'grays')]));
    const button = screen.getByRole('button', { name: 'Next: Light grays' });
    const style = Array.isArray(button.props.style)
      ? Object.assign({}, ...button.props.style.flat())
      : button.props.style;
    expect(style.maxWidth).toBe('58%');
  });

  it('follows the last tap: the pile finishes and the title changes', async () => {
    const store = createSortingStore([part('A', 1, 0, 'reds'), part('B', 4, 0, 'grays')]);
    await footer(store);
    expect(screen.getByText('1 left in reds')).toBeTruthy();
    await act(async () => {
      store.step(partKey('A', 1), 1);
    });
    expect(screen.getByText('Nothing left in reds')).toBeTruthy();
  });

  it('follows the frozen order, not a live re-sort', async () => {
    // grays comes first in the frozen order and has parts left, so it is next from reds.
    await footer(createSortingStore([part('A', 3, 0, 'reds'), part('B', 4, 0, 'grays')]), 'reds', [
      'grays',
      'reds',
    ]);
    expect(screen.getByRole('button', { name: 'Next: Light grays' })).toBeTruthy();
  });
});

describe('PileDoneBanner', () => {
  it("says '<Pile> done' only while nothing is left, and never otherwise", async () => {
    const store = createSortingStore([part('A', 1, 0, 'reds')]);
    await renderThemed(<PileDoneBanner store={store} familyId="reds" name="Reds" />);
    expect(screen.queryByText('Reds done')).toBeNull();
    await act(async () => {
      store.step(partKey('A', 1), 1);
    });
    expect(screen.getByText('Reds done')).toBeTruthy();
    expect(
      screen.getByText('Everything in this pile is found. Tap Next for the next pile.'),
    ).toBeTruthy();
    await act(async () => {
      store.step(partKey('A', 1), -1);
    });
    expect(screen.queryByText('Reds done')).toBeNull();
  });
});

describe('SortingHeader', () => {
  function header(store: SortingStore) {
    return renderThemed(<SortingHeader name="Racing Leopard" setNum="1403-1" store={store} />);
  }

  it('reads the set name as a level 1 heading and Back as "Back to sets"', async () => {
    await header(createSortingStore([part('A', 3, 0, 'reds')]));
    expect(screen.getByRole('heading', { name: 'Racing Leopard' }).props['aria-level']).toBe(1);
    expect(screen.getByRole('button', { name: 'Back to sets' })).toBeTruthy();
  });

  it('reads the sub line at 2, 1 and 0 parts left', async () => {
    const store = createSortingStore([part('A', 2, 0, 'reds')]);
    await header(store);
    expect(screen.getByText('1403-1 · 2 parts still to find')).toBeTruthy();
    await act(async () => {
      store.step(partKey('A', 1), 1);
    });
    expect(screen.getByText('1403-1 · 1 part still to find')).toBeTruthy();
    await act(async () => {
      store.step(partKey('A', 1), 1);
    });
    expect(screen.getByText('1403-1 · All parts found')).toBeTruthy();
  });

  it("labels the ring '33 percent found' for 1 of 3 and only a complete set reads 100", async () => {
    const store = createSortingStore([part('A', 3, 1, 'reds')]);
    await header(store);
    expect(screen.getByLabelText('33 percent found')).toBeTruthy();
    await act(async () => {
      store.step(partKey('A', 1), 1);
    });
    expect(screen.getByLabelText('66 percent found')).toBeTruthy();
    await act(async () => {
      store.step(partKey('A', 1), 1);
    });
    expect(screen.getByLabelText('100 percent found')).toBeTruthy();
  });

  it('shows the set number only, with no ring, when there is no store', async () => {
    await renderThemed(<SortingHeader name="Empty set" setNum="1-1" />);
    expect(screen.getByText('1-1')).toBeTruthy();
    expect(screen.queryByLabelText(/percent found/)).toBeNull();
  });
});
