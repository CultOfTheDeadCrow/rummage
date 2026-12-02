import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Profiler, type ReactElement } from 'react';

import type { SetPartRecord } from '../../data/types';
import type { CatalogLookup } from '../../sorting/catalogLookup';
import { createSorting, type Sorting } from '../../sorting/createSorting';
import {
  closePartDetail,
  getPartDetailKey,
  openPartDetail,
  resetPartDetail,
  subscribePartDetail,
} from '../../sorting/partDetail';
import { partKey } from '../../sorting/store';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { PartDetailModal } from '../PartDetailModal';
import { PartTile } from '../PartTile';

// Plan 06-02 (D-19, UI-SPEC Y11): the part detail store, the dialog's content and states, the failure
// banner inside it, and the guarantee that opening it re-renders no tile.

const FAILURE = "Couldn't save. Tap to retry.";

function part(partNum: string, name: string, categoryId: number): SetPartRecord {
  return {
    setNum: 'D-1',
    partNum,
    colorId: 72,
    required: 12,
    found: 0,
    name,
    colorName: 'Dark Bluish Gray',
    colorHex: '6C6E68',
    isTrans: false,
    familyId: 'dark-grays',
    categoryId,
    elementId: null,
    sizeKey: null,
    imgUrl: null,
  };
}

const PARTS = [part('A', 'Axle Connector', 12), part('B', 'Odd Part', 999)];
const KEY_A = partKey('A', 72);
const KEY_B = partKey('B', 72);

const LOOKUP: CatalogLookup = {
  known: true,
  familyName: (id) => id,
  familySwatchHex: () => null,
  familyOrder: () => 0,
  categoryName: (id) => (id === 12 ? 'Technic Connectors' : null),
  categoryOrder: () => 0,
};

function wiring(apply?: () => Promise<null>): Sorting {
  return createSorting(PARTS, (p, change) =>
    apply
      ? apply()
      : Promise.resolve({
          found: change.kind === 'step' ? 1 : 12,
          entry: null,
        }),
  );
}

function themed(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

function modal(s: Sorting): ReactElement {
  return <PartDetailModal store={s.store} actions={s.actions} queue={s.queue} lookup={LOOKUP} />;
}

afterEach(async () => {
  await act(async () => resetPartDetail());
});

describe('partDetail store', () => {
  it('notifies on open and on close, and reads the key then null', async () => {
    const listener = jest.fn();
    const stop = subscribePartDetail(listener);
    expect(getPartDetailKey()).toBeNull();
    await act(async () => openPartDetail(KEY_A));
    expect(getPartDetailKey()).toBe(KEY_A);
    await act(async () => closePartDetail());
    expect(getPartDetailKey()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('replaces the open key when another is opened', async () => {
    await act(async () => openPartDetail(KEY_A));
    await act(async () => openPartDetail(KEY_B));
    expect(getPartDetailKey()).toBe(KEY_B);
  });
});

describe('PartDetailModal', () => {
  it('renders nothing while no part is open', async () => {
    await themed(modal(wiring()));
    expect(screen.queryByRole('button', { name: 'Close part details' })).toBeNull();
  });

  it('shows the name, part number, colour name, category and the Stepper', async () => {
    await themed(modal(wiring()));
    await act(async () => openPartDetail(KEY_A));
    expect(screen.getByText('Axle Connector')).toBeTruthy();
    expect(screen.getByText('Part number')).toBeTruthy();
    expect(screen.getByText('Colour')).toBeTruthy();
    expect(screen.getByText('Dark Bluish Gray')).toBeTruthy();
    expect(screen.getByText('Category')).toBeTruthy();
    expect(screen.getByText('Technic Connectors')).toBeTruthy();
    expect(screen.getByText('0 / 12')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close part details' })).toBeTruthy();
  });

  it('omits the Category row for a category the catalog does not know', async () => {
    await themed(modal(wiring()));
    await act(async () => openPartDetail(KEY_B));
    expect(screen.getByText('Odd Part')).toBeTruthy();
    expect(screen.queryByText('Category')).toBeNull();
  });

  it('counts through the same store as the tile and closes from Close', async () => {
    const s = wiring();
    await themed(modal(s));
    await act(async () => openPartDetail(KEY_A));
    await fireEvent.press(
      screen.getByRole('button', { name: 'Found one more Axle Connector, Dark Bluish Gray' }),
    );
    expect(s.store.getFound(KEY_A)).toBe(1);
    expect(screen.getByText('1 / 12')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Close part details' }));
    expect(getPartDetailKey()).toBeNull();
  });

  it('shows the save failure banner inside the detail', async () => {
    const s = wiring(() => Promise.resolve(null));
    await themed(modal(s));
    await act(async () => openPartDetail(KEY_A));
    expect(screen.queryByText(FAILURE)).toBeNull();
    await act(async () => s.actions.step(KEY_A, 1));
    expect(await screen.findByRole('button', { name: FAILURE })).toBeTruthy();
  });
});

describe('PartTile body', () => {
  it('opens the detail from the body, never from the Stepper, and the body never counts', async () => {
    const s = wiring();
    await themed(
      <>
        <PartTile partKey={KEY_A} width={170} store={s.store} actions={s.actions} />
        {modal(s)}
      </>,
    );
    const body = screen.getByRole('button', { name: 'Axle Connector, Dark Bluish Gray, details' });
    expect(body.props.accessibilityHint).toBe('Opens a larger picture and details.');

    await fireEvent.press(
      screen.getByRole('button', { name: 'Found one more Axle Connector, Dark Bluish Gray' }),
    );
    expect(getPartDetailKey()).toBeNull();
    expect(s.store.getFound(KEY_A)).toBe(1);

    await fireEvent.press(body);
    expect(getPartDetailKey()).toBe(KEY_A);
    expect(s.store.getFound(KEY_A)).toBe(1);
  });

  it('is not re-rendered when the detail opens or closes', async () => {
    const s = wiring();
    const onRender = jest.fn();
    await themed(
      <>
        <Profiler id="tile" onRender={onRender}>
          <PartTile partKey={KEY_A} width={170} store={s.store} actions={s.actions} />
        </Profiler>
        {modal(s)}
      </>,
    );
    onRender.mockClear();
    await act(async () => openPartDetail(KEY_A));
    await act(async () => closePartDetail());
    expect(onRender).not.toHaveBeenCalled();
  });
});
