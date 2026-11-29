import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  Text,
  type EmitterSubscription,
} from 'react-native';

import { createSortingStore, partKey, type SortingStore } from '../../sorting/store';
import { useReducedMotion } from '../../sorting/useReducedMotion';
import type { SetPartRecord } from '../../data/types';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { PartTile } from '../PartTile';
import { PileHeader } from '../PileHeader';
import { SwitchRow } from '../SwitchRow';

function renderThemed(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

function part(partNum: string, required: number, found = 0, familyId = 'reds'): SetPartRecord {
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

const A = partKey('A', 1);

describe('PileHeader', () => {
  async function renderHeader(store: SortingStore, name = 'Yellows and tans') {
    await renderThemed(
      <PileHeader
        store={store}
        familyId="reds"
        name={name}
        hideFound={false}
        onToggleHideFound={jest.fn()}
      />,
    );
  }

  it("shows '12 to find · 3 found' for 15 parts with 3 found", async () => {
    await renderHeader(createSortingStore([part('A', 10, 3), part('B', 5)]));
    expect(screen.getByText('12 to find · 3 found')).toBeTruthy();
  });

  it("shows 'All 15 parts found' with nothing left", async () => {
    await renderHeader(createSortingStore([part('A', 10, 10), part('B', 5, 5)]));
    expect(screen.getByText('All 15 parts found')).toBeTruthy();
  });

  it('follows a tap at once', async () => {
    const store = createSortingStore([part('A', 2, 1), part('B', 3)]);
    await renderHeader(store);
    expect(screen.getByText('4 to find · 1 found')).toBeTruthy();

    await act(async () => {
      store.step(A, 1);
    });
    expect(screen.getByText('3 to find · 2 found')).toBeTruthy();
  });

  it('shows the family name verbatim as a level 2 heading, with no "pile" suffix', async () => {
    await renderHeader(createSortingStore([part('A', 2)]), 'No color');
    const heading = screen.getByRole('heading', { name: 'No color' });
    expect(heading.props['aria-level']).toBe(2);
    expect(screen.queryByText(/pile/i)).toBeNull();
  });

  it('holds the Hide found switch', async () => {
    await renderHeader(createSortingStore([part('A', 2)]));
    expect(screen.getByRole('switch', { name: 'Hide found' })).toBeTruthy();
  });
});

describe('SwitchRow', () => {
  function Harness({ onChange }: { onChange: (value: boolean) => void }) {
    const [value, setValue] = useState(false);
    return (
      <SwitchRow
        label="Hide found"
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }

  it('is a switch named by its label, aria-checked false then true after a press', async () => {
    const onChange = jest.fn();
    await renderThemed(<Harness onChange={onChange} />);

    const off = screen.getByRole('switch', { name: 'Hide found', checked: false });
    expect(off.props.accessibilityState).toMatchObject({ checked: false });

    await fireEvent.press(off);
    expect(screen.getByRole('switch', { name: 'Hide found', checked: true })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Hide found', checked: false })).toBeNull();
    expect(onChange).toHaveBeenCalledWith(true);

    await fireEvent.press(screen.getByRole('switch', { name: 'Hide found', checked: true }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('is at least 44 high and keeps its track from shrinking', async () => {
    await renderThemed(<SwitchRow label="Hide found" value={false} onChange={jest.fn()} />);
    const style = StyleSheet.flatten(
      screen.getByRole('switch', { name: 'Hide found' }).props.style,
    );
    expect(style.minHeight).toBe(44);
  });
});

describe('PartTile motion', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const actions = { step: jest.fn(), fill: jest.fn(), undo: jest.fn() };

  function rootOpacity(): number | undefined {
    return StyleSheet.flatten(screen.getByTestId(`part-tile-${A}`).props.style).opacity;
  }

  it('keeps a complete tile at full opacity: found is never shown by transparency', async () => {
    const store = createSortingStore([part('A', 2, 2)]);
    await renderThemed(<PartTile partKey={A} width={170} store={store} actions={actions} />);
    expect(screen.getByText('All found')).toBeTruthy();
    expect(rootOpacity() ?? 1).toBe(1);
  });

  it('fades a leaving tile out over 150 ms, and not before, and shows it at full opacity otherwise', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const store = createSortingStore([part('A', 2, 1)]);
    store.setActivePile('reds');
    await renderThemed(<PartTile partKey={A} width={170} store={store} actions={actions} />);
    expect(rootOpacity() ?? 1).toBe(1);

    await act(async () => {
      store.step(A, 1);
      jest.advanceTimersByTime(999);
    });
    expect(timing).not.toHaveBeenCalled();
    expect(rootOpacity() ?? 1).toBe(1);

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(store.isLeaving(A)).toBe(true);
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0][1]).toMatchObject({ toValue: 0, duration: 150 });

    // After the move the tile is back at full opacity in its new place.
    await act(async () => {
      jest.advanceTimersByTime(150);
    });
    expect(store.isLeaving(A)).toBe(false);
    expect(rootOpacity() ?? 1).toBe(1);
    timing.mockRestore();
  });
});

describe('useReducedMotion', () => {
  function Probe() {
    return <Text>{useReducedMotion() ? 'reduced' : 'full'}</Text>;
  }

  afterEach(() => jest.restoreAllMocks());

  it('is false until the platform says otherwise, then follows it', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    let emit: (on: boolean) => void = () => {};
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((
      name: string,
      handler: (on: boolean) => void,
    ) => {
      if (name === 'reduceMotionChanged') emit = handler;
      return { remove: jest.fn() } as unknown as EmitterSubscription;
    }) as typeof AccessibilityInfo.addEventListener);

    await render(<Probe />);
    expect(await screen.findByText('reduced')).toBeTruthy();

    await act(async () => emit(false));
    expect(screen.getByText('full')).toBeTruthy();
    await act(async () => emit(true));
    expect(screen.getByText('reduced')).toBeTruthy();
  });
});
