import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import type { SetRecord } from '../../data/types';
import { percentFound } from '../../format';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { darkPalette } from '../../theme/tokens';
import { catalogLookup } from '../../sorting/catalogLookup';
import { AppText } from '../AppText';
import { OverflowMenu, type OverflowMenuItem } from '../OverflowMenu';
import { ProgressRing } from '../ProgressRing';
import { SetCard } from '../SetCard';
import { SetsList } from '../SetsList';

function renderThemed(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

function makeSet(overrides: Partial<SetRecord> = {}): SetRecord {
  return {
    setNum: '31388-1',
    name: 'Wild Animals: Family of Koalas',
    year: 2023,
    imgUrl: null,
    dataVersion: 'test',
    addedAt: '2026-11-28T10:00:00.000Z',
    updatedAt: '2026-11-28T10:00:00.000Z',
    deletedAt: null,
    onShoppingList: false,
    currentPile: null,
    partsRequired: 1536,
    partsFound: 0,
    piles: [],
    ...overrides,
  };
}

describe('percentFound', () => {
  it('is floor(100 * found / required)', () => {
    expect(percentFound(0, 1500)).toBe(0);
    expect(percentFound(1499, 1500)).toBe(99);
    expect(percentFound(1500, 1500)).toBe(100);
  });

  it('is 0, not NaN, when nothing is required', () => {
    expect(percentFound(5, 0)).toBe(0);
    expect(percentFound(0, 0)).toBe(0);
  });

  it('never goes above 100', () => {
    expect(percentFound(3, 2)).toBe(100);
  });

  it('never goes below 0', () => {
    expect(percentFound(-4, 10)).toBe(0);
  });
});

describe('ProgressRing', () => {
  it('shows 99% for 1499 of 1500 in the accent colour, with the spoken label', async () => {
    await renderThemed(<ProgressRing found={1499} required={1500} />);
    expect(screen.getByText('99%')).toBeTruthy();
    expect(screen.getByLabelText('99 percent found')).toBeTruthy();
    expect(strokeOf(screen.getByTestId('ring-fill'))).toBe(argb(darkPalette.accent));
  });

  it('shows 100% in the success colour only when the set is complete', async () => {
    await renderThemed(<ProgressRing found={1500} required={1500} size={48} />);
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.getByLabelText('100 percent found')).toBeTruthy();
    expect(strokeOf(screen.getByTestId('ring-fill'))).toBe(argb(darkPalette.success));
  });

  it('shows 0% for 0 of 0 and draws only the track', async () => {
    await renderThemed(<ProgressRing found={0} required={0} />);
    expect(screen.getByText('0%')).toBeTruthy();
    expect(screen.getByLabelText('0 percent found')).toBeTruthy();
    expect(screen.queryByTestId('ring-fill')).toBeNull();
    expect(strokeOf(screen.getByTestId('ring-track'))).toBe(argb(darkPalette.border));
  });

  it('is a progressbar with min 0, max 100 and now equal to the percentage', async () => {
    await renderThemed(<ProgressRing found={1} required={4} />);
    const bar = screen.getByRole('progressbar');
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 25 });
  });

  it('also sets the aria value props, which react-native-web keeps in the DOM', async () => {
    await renderThemed(<ProgressRing found={1} required={4} />);
    const bar = screen.getByRole('progressbar');
    expect(bar.props['aria-valuenow']).toBe(25);
    expect(bar.props['aria-valuemin']).toBe(0);
    expect(bar.props['aria-valuemax']).toBe(100);
  });

  it('carries the aria value props at 0%, so the DOM says 0 and not nothing', async () => {
    await renderThemed(<ProgressRing found={0} required={10} />);
    const bar = screen.getByRole('progressbar');
    expect(bar.props['aria-valuenow']).toBe(0);
    expect(bar.props['aria-valuemax']).toBe(100);
    expect(screen.getByLabelText('0 percent found')).toBeTruthy();
  });

  it('shows a check, not 100%, at size 64 when complete, and keeps the label', async () => {
    await renderThemed(<ProgressRing found={5} required={5} size={64} />);
    expect(screen.queryByText('100%')).toBeNull();
    expect(screen.getByTestId('ring-check')).toBeTruthy();
    expect(screen.getByLabelText('100 percent found')).toBeTruthy();
  });

  it('shows no check below 100% at size 64', async () => {
    await renderThemed(<ProgressRing found={4} required={5} size={64} />);
    expect(screen.queryByTestId('ring-check')).toBeNull();
    expect(screen.getByText('80%')).toBeTruthy();
  });

  it('decorative has no progressbar role and no label', async () => {
    await renderThemed(<ProgressRing found={1} required={4} decorative />);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByLabelText('25 percent found')).toBeNull();
  });

  it('children replace the percent text', async () => {
    await renderThemed(
      <ProgressRing found={1} required={4} size={44}>
        <AppText>12</AppText>
      </ProgressRing>,
    );
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.queryByText('25%')).toBeNull();
  });
});

describe('AppText', () => {
  it('applies the line height of the token', async () => {
    await renderThemed(
      <>
        <AppText variant="meta">meta text</AppText>
        <AppText variant="title">title text</AppText>
      </>,
    );
    expect(StyleSheet.flatten(screen.getByText('meta text').props.style).lineHeight).toBe(18);
    expect(StyleSheet.flatten(screen.getByText('title text').props.style).lineHeight).toBe(26);
  });
});

describe('SetCard', () => {
  it('renders the name exactly as stored, with the set number and grouped part count', async () => {
    await renderThemed(
      <SetCard set={makeSet({ name: 'Sagrada Família' })} onPress={() => undefined} />,
    );
    expect(screen.getByText('Sagrada Família')).toBeTruthy();
    expect(screen.getByText('31388-1 · 1,536 parts')).toBeTruthy();
  });

  it('keeps a typographic apostrophe in the name', async () => {
    await renderThemed(
      <SetCard
        set={makeSet({ setNum: '41204-1', name: 'Olivia Rodrigo’s Flower Bouquet' })}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText('Olivia Rodrigo’s Flower Bouquet')).toBeTruthy();
  });

  it('shows Not started and a 0% ring while nothing is found', async () => {
    await renderThemed(<SetCard set={makeSet({ partsFound: 0 })} onPress={() => undefined} />);
    expect(screen.getByText('Not started')).toBeTruthy();
    expect(screen.getByText('0%')).toBeTruthy();
  });

  it('shows no state line once something is found', async () => {
    await renderThemed(<SetCard set={makeSet({ partsFound: 12 })} onPress={() => undefined} />);
    expect(screen.queryByText('Not started')).toBeNull();
    expect(screen.getByText('0%')).toBeTruthy();
  });

  it('shows the live sorting line from the stored counts', async () => {
    const lookup = catalogLookup({
      families: [{ id: 'reds', name: 'Reds', swatchHex: 'C91A09', sortOrder: 1 }],
      categories: [],
      fetchedAt: 'test',
    });
    const sorting = makeSet({
      partsRequired: 30,
      partsFound: 6,
      piles: [{ familyId: 'reds', required: 30, found: 6 }],
    });
    await renderThemed(<SetCard set={sorting} lookup={lookup} onPress={() => undefined} />);
    expect(screen.getByText('Sorting reds · 24 left')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Wild Animals: Family of Koalas, 31388-1, 20 percent found, Sorting reds · 24 left',
      }),
    ).toBeTruthy();
  });

  it('shows up to 3 decorative swatches in rail order beside the sorting line', async () => {
    const families = ['reds', 'oranges', 'greens', 'blues', 'blacks'].map((id, i) => ({
      id,
      name: id[0].toUpperCase() + id.slice(1),
      swatchHex: '112233',
      sortOrder: i + 1,
    }));
    const lookup = catalogLookup({ families, categories: [], fetchedAt: 'test' });
    const piles = families.map((f) => ({ familyId: f.id, required: 4, found: 1 }));
    const set = makeSet({ partsRequired: 20, partsFound: 5, piles });
    await renderThemed(<SetCard set={set} lookup={lookup} onPress={() => undefined} />);
    expect(screen.getAllByTestId('card-swatch', { includeHiddenElements: true })).toHaveLength(3);
    expect(screen.getByText('Sorting reds · 3 left')).toBeTruthy();
  });

  it('shows fewer swatches when fewer than 3 families are unfinished', async () => {
    const lookup = catalogLookup({
      families: [
        { id: 'reds', name: 'Reds', swatchHex: 'C91A09', sortOrder: 1 },
        { id: 'blues', name: 'Blues', swatchHex: '0055BF', sortOrder: 5 },
      ],
      categories: [],
      fetchedAt: 'test',
    });
    const set = makeSet({
      partsRequired: 8,
      partsFound: 5,
      piles: [
        { familyId: 'reds', required: 4, found: 1 },
        { familyId: 'blues', required: 4, found: 4 },
      ],
    });
    await renderThemed(<SetCard set={set} lookup={lookup} onPress={() => undefined} />);
    expect(screen.getAllByTestId('card-swatch', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('shows Ready to build with a check for a complete set, with no catalog needed', async () => {
    const ready = makeSet({ partsRequired: 30, partsFound: 30 });
    await renderThemed(<SetCard set={ready} lookup={null} onPress={() => undefined} />);
    expect(screen.getByText('Ready to build')).toBeTruthy();
    expect(screen.getByTestId('ready-check')).toBeTruthy();
    expect(screen.getByLabelText('100 percent found')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Wild Animals: Family of Koalas, 31388-1, 100 percent found, Ready to build',
      }),
    ).toBeTruthy();
  });

  it('is a button labelled with the name, number and percentage, and calls onPress', async () => {
    const onPress = jest.fn();
    await renderThemed(<SetCard set={makeSet()} onPress={onPress} />);
    const card = screen.getByRole('button', {
      name: 'Wild Animals: Family of Koalas, 31388-1, 0 percent found, Not started',
    });
    await fireEvent.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('SetsList', () => {
  it('shows the empty state for no sets', async () => {
    await renderThemed(<SetsList sets={[]} onOpen={() => undefined} />);
    expect(screen.getByText('No sets yet. Add one to start sorting.')).toBeTruthy();
  });

  it('tells two sets with the same name apart by their set numbers', async () => {
    const sets = [makeSet({ setNum: '31388-1' }), makeSet({ setNum: '31388-2' })];
    await renderThemed(<SetsList sets={sets} onOpen={() => undefined} />);
    expect(screen.getAllByText('Wild Animals: Family of Koalas')).toHaveLength(2);
    expect(screen.getByText('31388-1 · 1,536 parts')).toBeTruthy();
    expect(screen.getByText('31388-2 · 1,536 parts')).toBeTruthy();
  });

  it('renders the cards in the order given', async () => {
    const sets = [
      makeSet({ setNum: '9-1', name: 'Newest' }),
      makeSet({ setNum: '1-1', name: 'Middle' }),
      makeSet({ setNum: '5-1', name: 'Oldest' }),
    ];
    await renderThemed(<SetsList sets={sets} onOpen={() => undefined} />);
    const names = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string);
    expect(names).toEqual([
      'Newest, 9-1, 0 percent found, Not started',
      'Middle, 1-1, 0 percent found, Not started',
      'Oldest, 5-1, 0 percent found, Not started',
    ]);
  });

  it('opens the tapped set by its number', async () => {
    const onOpen = jest.fn();
    const sets = [makeSet({ setNum: '31388-1' }), makeSet({ setNum: '31388-2' })];
    await renderThemed(<SetsList sets={sets} onOpen={onOpen} />);
    await fireEvent.press(screen.getAllByRole('button')[1]);
    expect(onOpen).toHaveBeenCalledWith('31388-2');
  });
});

describe('OverflowMenu (Y10)', () => {
  const onSelect = jest.fn();
  const items: OverflowMenuItem[] = [
    { kind: 'heading', key: 'h', label: 'Sort piles' },
    { kind: 'radio', key: 'a', label: 'Most left first', checked: false, onSelect },
    { kind: 'radio', key: 'b', label: 'Catalog order', checked: true, onSelect },
    { kind: 'divider', key: 'd' },
    { key: 'remove', label: 'Remove set', icon: 'trash', danger: true, onSelect },
  ];

  async function openMenu() {
    await renderThemed(<OverflowMenu label="More actions" items={items} />);
    await fireEvent.press(screen.getByLabelText('More actions'));
  }

  it('exposes the options as menuitemradio with aria-checked, exactly one checked', async () => {
    await openMenu();
    const most = screen.getByLabelText('Most left first');
    const catalog = screen.getByLabelText('Catalog order');
    expect(most.props.role).toBe('menuitemradio');
    expect(catalog.props.role).toBe('menuitemradio');
    expect(most.props.accessibilityState?.checked).toBe(false);
    expect(catalog.props.accessibilityState?.checked).toBe(true);
    // Remove set stays a plain menu item, not a radio.
    expect(screen.getByLabelText('Remove set').props.role).toBe('menuitem');
    expect(screen.getByLabelText('Remove set').props.accessibilityState?.checked).toBeUndefined();
  });

  it('shows the heading as plain text that cannot be pressed', async () => {
    await openMenu();
    const heading = screen.getByText('Sort piles');
    expect(screen.queryByLabelText('Sort piles')).toBeNull();
    onSelect.mockClear();
    await fireEvent.press(heading);
    expect(onSelect).not.toHaveBeenCalled();
    // The menu is still open: only a pressable row closes it.
    expect(screen.getByLabelText('Most left first')).toBeTruthy();
  });

  it('chooses an option and calls onSelect once', async () => {
    await openMenu();
    onSelect.mockClear();
    await fireEvent.press(screen.getByLabelText('Most left first'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

// react-native-svg turns a colour string into { type: 0, payload: <0xAARRGGBB number> } before it
// reaches the native view, so the tests compare against the same encoding.
function argb(hex: string): number {
  return (0xff000000 | parseInt(hex.slice(1), 16)) >>> 0;
}

function strokeOf(node: { props: Record<string, unknown> }): unknown {
  return (node.props.stroke as { payload?: unknown } | undefined)?.payload;
}
