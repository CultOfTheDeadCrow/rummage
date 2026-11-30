import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import { devImageUri } from '../../sorting/devImages';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { PartImage } from '../PartImage';
import { Stepper } from '../Stepper';

function renderThemed(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

interface Handlers {
  onMinus: jest.Mock;
  onPlus: jest.Mock;
  onFill: jest.Mock;
}

async function renderStepper(
  found: number,
  required: number,
  partName = 'Brick 2 x 4',
): Promise<Handlers> {
  const handlers = { onMinus: jest.fn(), onPlus: jest.fn(), onFill: jest.fn() };
  await renderThemed(
    <Stepper found={found} required={required} partName={partName} colorName="Red" {...handlers} />,
  );
  return handlers;
}

const MINUS = 'One fewer Brick 2 x 4, Red found';
const PLUS = 'Found one more Brick 2 x 4, Red';

function button(name: string, disabled?: boolean) {
  return screen.getByRole('button', disabled === undefined ? { name } : { name, disabled });
}

describe('Stepper', () => {
  it('at 0 of 12: − is disabled, + and the count are not, status "12 to find"', async () => {
    await renderStepper(0, 12);
    expect(button(MINUS, true)).toBeTruthy();
    expect(button(PLUS, false)).toBeTruthy();
    expect(button('Mark all 12 Brick 2 x 4, Red found', false)).toBeTruthy();
    expect(screen.getByText('0 / 12')).toBeTruthy();
    expect(screen.getByText('12 to find')).toBeTruthy();
  });

  it('at 12 of 12: + and the count are disabled, status "All found", the count label says so', async () => {
    await renderStepper(12, 12);
    expect(button(PLUS, true)).toBeTruthy();
    expect(button('Brick 2 x 4, Red, all 12 found', true)).toBeTruthy();
    expect(button(MINUS, false)).toBeTruthy();
    expect(screen.getByText('All found')).toBeTruthy();
  });

  it('groups thousands: 1,250 of 1,500', async () => {
    await renderStepper(1250, 1500);
    expect(screen.getByText('1,250 / 1,500')).toBeTruthy();
    expect(screen.getByText('250 to find')).toBeTruthy();
  });

  it('required 1 reads "0 / 1" and "1 to find"', async () => {
    await renderStepper(0, 1);
    expect(screen.getByText('0 / 1')).toBeTruthy();
    expect(screen.getByText('1 to find')).toBeTruthy();
  });

  it('pressing the count calls onFill once and + calls onPlus; neither calls onMinus', async () => {
    const { onMinus, onPlus, onFill } = await renderStepper(3, 12);
    await fireEvent.press(button('Mark all 12 Brick 2 x 4, Red found'));
    expect(onFill).toHaveBeenCalledTimes(1);
    await fireEvent.press(button(PLUS));
    expect(onPlus).toHaveBeenCalledTimes(1);
    expect(onMinus).not.toHaveBeenCalled();
  });

  it('disabled controls call nothing', async () => {
    const atZero = await renderStepper(0, 12);
    await fireEvent.press(button(MINUS));
    expect(atZero.onMinus).not.toHaveBeenCalled();
  });

  it('a complete part calls nothing from + or the count', async () => {
    const { onPlus, onFill } = await renderStepper(12, 12);
    await fireEvent.press(button(PLUS));
    await fireEvent.press(button('Brick 2 x 4, Red, all 12 found'));
    expect(onPlus).not.toHaveBeenCalled();
    expect(onFill).not.toHaveBeenCalled();
  });

  it('every control is at least 44 by 44', async () => {
    await renderStepper(3, 12);
    for (const name of [MINUS, PLUS, 'Mark all 12 Brick 2 x 4, Red found']) {
      const style = StyleSheet.flatten(button(name).props.style);
      expect(style.minWidth).toBeGreaterThanOrEqual(44);
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
    }
  });

  it('every control blocks text selection and double-tap zoom on the web', async () => {
    await renderStepper(3, 12);
    for (const name of [MINUS, PLUS, 'Mark all 12 Brick 2 x 4, Red found']) {
      const style = StyleSheet.flatten(button(name).props.style) as Record<string, unknown>;
      expect(style.userSelect).toBe('none');
      expect(style.touchAction).toBe('manipulation');
    }
  });

  it('the count button carries "<found> of <required> found" as its value', async () => {
    await renderStepper(3, 12);
    const count = button('Mark all 12 Brick 2 x 4, Red found');
    expect(count.props.accessibilityValue).toEqual({ text: '3 of 12 found' });
    expect(count.props['aria-valuetext']).toBe('3 of 12 found');
  });

  it('the status line is a polite live region', async () => {
    await renderStepper(3, 12);
    const status = screen.getByText('9 to find');
    expect(status.props['aria-live']).toBe('polite');
  });

  // UI-SPEC Deviation 6: a one-row stepper cannot fit a 3-digit count on a phone tile.
  it('stacks the count above a row with − and +', async () => {
    await renderStepper(3, 12);
    const count = 'Mark all 12 Brick 2 x 4, Red found';
    // Tree order: the count button first, then − and +.
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      count,
      MINUS,
      PLUS,
    ]);
    // − and + share one row that does not contain the count button; the row keeps − at the left
    // edge and + at the right edge.
    let row = button(MINUS).parent;
    while (row && typeof row.type !== 'string') row = row.parent;
    expect(row).toBeTruthy();
    const inRow = within(row!);
    expect(inRow.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      MINUS,
      PLUS,
    ]);
    expect(inRow.queryByRole('button', { name: count })).toBeNull();
    const rowStyle = StyleSheet.flatten(row!.props.style);
    expect(rowStyle.flexDirection).toBe('row');
    expect(rowStyle.justifyContent).toBe('space-between');
  });

  it('never ellipsises the count or the status', async () => {
    await renderStepper(3, 12);
    for (const text of ['3 / 12', '9 to find']) {
      const node = screen.getByText(text);
      expect(node.props.numberOfLines).toBeUndefined();
      expect(node.props.ellipsizeMode).toBeUndefined();
    }
  });

  it('the count button grows with its text: minimum 44 by 44, no fixed height or width', async () => {
    await renderStepper(3, 12);
    const style = StyleSheet.flatten(button('Mark all 12 Brick 2 x 4, Red found').props.style);
    expect(style.minHeight).toBe(44);
    expect(style.minWidth).toBe(44);
    expect(style.height).toBeUndefined();
    expect(style.width).toBeUndefined();
  });
});

// The image area is hidden from assistive tech on purpose, so the queries must include hidden nodes.
const HIDDEN = { includeHiddenElements: true };

describe('PartImage', () => {
  const original = process.env.EXPO_PUBLIC_DEV_IMAGES;

  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_DEV_IMAGES;
    else process.env.EXPO_PUBLIC_DEV_IMAGES = original;
  });

  // A part number whose rule gives no sample image, so the real imgUrl path is used.
  function partWithoutSample(): string {
    for (let i = 0; i < 100; i++) {
      const partNum = `P${i}`;
      if (devImageUri(partNum, 'C91A09') === null) return partNum;
    }
    throw new Error('every part got a sample image');
  }

  it('with no imgUrl shows the part number', async () => {
    await renderThemed(<PartImage partNum="3004" colorHex="05131D" imgUrl={null} />);
    expect(screen.getByText('3004', HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('part-image', HIDDEN)).toBeNull();
  });

  it('in production loads the part own /img/ URL, and an error swaps to the placeholder', async () => {
    // Phase 4 serves /img/ through the web image's caching proxy, so production uses imgUrl.
    delete process.env.EXPO_PUBLIC_DEV_IMAGES;
    await renderThemed(<PartImage partNum="3004" colorHex="05131D" imgUrl="/img/parts/3004.jpg" />);
    const image = screen.getByTestId('part-image', HIDDEN);
    expect(image.props.source).toEqual({ uri: '/img/parts/3004.jpg' });
    expect(screen.getByText('3004', HIDDEN)).toBeTruthy(); // the placeholder shows while loading
    await fireEvent(image, 'error');
    expect(screen.queryByTestId('part-image', HIDDEN)).toBeNull();
    expect(screen.getByText('3004', HIDDEN)).toBeTruthy();
  });

  it('with the dev flag on shows the image, and an error swaps to the placeholder in place', async () => {
    process.env.EXPO_PUBLIC_DEV_IMAGES = '1';
    const partNum = partWithoutSample();
    await renderThemed(<PartImage partNum={partNum} colorHex="C91A09" imgUrl="/img/missing.jpg" />);
    const image = screen.getByTestId('part-image', HIDDEN);
    expect(screen.getByText(partNum, HIDDEN)).toBeTruthy(); // the placeholder shows while loading
    await fireEvent(image, 'error');
    expect(screen.queryByTestId('part-image', HIDDEN)).toBeNull();
    expect(screen.getByText(partNum, HIDDEN)).toBeTruthy();
  });
});

describe('devImageUri', () => {
  const original = process.env.EXPO_PUBLIC_DEV_IMAGES;

  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_DEV_IMAGES;
    else process.env.EXPO_PUBLIC_DEV_IMAGES = original;
  });

  it('is null whenever the dev flag is not "1"', () => {
    delete process.env.EXPO_PUBLIC_DEV_IMAGES;
    expect(devImageUri('3004', '05131D')).toBeNull();
    process.env.EXPO_PUBLIC_DEV_IMAGES = '0';
    expect(devImageUri('3004', '05131D')).toBeNull();
  });

  it('with the flag on gives an inline svg for about one part in three and null for the rest', () => {
    process.env.EXPO_PUBLIC_DEV_IMAGES = '1';
    const results = Array.from({ length: 60 }, (_, i) => devImageUri(`part-${i}`, 'C91A09'));
    const svgs = results.filter((r) => r !== null);
    expect(svgs.length).toBeGreaterThan(5);
    expect(svgs.length).toBeLessThan(40);
    for (const uri of svgs) {
      expect(uri).toMatch(/^data:image\/svg\+xml;utf8,/);
      expect(decodeURIComponent(uri.split(',')[1])).toContain('rummage-dev-sample');
    }
    // Deterministic: the same part always gives the same answer.
    expect(devImageUri('part-7', 'C91A09')).toBe(devImageUri('part-7', 'C91A09'));
  });
});
