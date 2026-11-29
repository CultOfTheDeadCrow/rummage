import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { SetFile, SetFilePart } from '../../data/types';
import { catalogLookup } from '../../sorting/catalogLookup';
import { createSorting } from '../../sorting/createSorting';
import { flatten, type PileItem } from '../../sorting/flatten';
import { partKey } from '../../sorting/store';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { FooterBar } from '../FooterBar';
import { SortingGrid } from '../SortingGrid';

// Plan 03-08 (WR-03): the footer and the pile view are padded by max(16, inset) per side.

const T0 = '2026-11-29T10:00:00.000Z';
const SET = 'G-1';

function metrics(left: number, right: number) {
  return {
    frame: { x: 0, y: 0, width: 844, height: 390 },
    insets: { top: 0, left, right, bottom: 0 },
  };
}

async function renderIn(ui: ReactElement, left = 0, right = 0) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics(left, right)}>
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

function filePart(partNum: string, name: string): SetFilePart {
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
    quantity: 4,
    imgUrl: null,
  };
}

async function build() {
  const repos = createMemoryRepositories();
  const file: SetFile = {
    setNum: SET,
    name: 'Grid Set',
    year: 2026,
    imgUrl: null,
    dataVersion: 'test',
    parts: [filePart('A', 'Part A'), filePart('B', 'Part B')],
    spares: [],
  };
  await repos.sets.addSet(file, T0);
  const parts = await repos.sets.loadParts(SET);
  const sorting = createSorting(parts, (p, change) =>
    repos.progress.applyChange(p.setNum, p.partNum, p.colorId, change, T0),
  );
  const items: PileItem[] = parts.map((p) => ({
    key: partKey(p.partNum, p.colorId),
    categoryId: p.categoryId,
    sizeKey: p.sizeKey,
    name: p.name,
    partNum: p.partNum,
    colorName: p.colorName,
    colorId: p.colorId,
    complete: false,
  }));
  const rows = flatten(items, 2, { lookup: catalogLookup(null) });
  return { sorting, rows };
}

describe('FooterBar side padding', () => {
  async function footer(left: number, right: number) {
    const { sorting } = await build();
    await renderIn(
      <FooterBar
        store={sorting.store}
        familyId="reds"
        pileName="Reds"
        order={['reds']}
        nameOf={() => 'Reds'}
        onNext={jest.fn()}
      />,
      left,
      right,
    );
    return StyleSheet.flatten(screen.getByTestId('footer-bar').props.style);
  }

  it('is padded by the safe-area insets above 16 on each side', async () => {
    const style = await footer(47, 59);
    expect(style.paddingLeft).toBe(47);
    expect(style.paddingRight).toBe(59);
  });

  it('is padded by 16 on both sides without insets', async () => {
    const style = await footer(0, 0);
    expect(style.paddingLeft).toBe(16);
    expect(style.paddingRight).toBe(16);
  });
});

describe('SortingGrid side padding', () => {
  it('lays its content out with the given left and right padding and 12 on top', async () => {
    const { sorting, rows } = await build();
    await renderIn(
      <SortingGrid
        rows={rows}
        columns={2}
        tileWidth={150}
        padLeft={47}
        padRight={16}
        store={sorting.store}
        actions={sorting.actions}
      />,
    );
    const grid = screen.getByTestId('sorting-grid');
    const style = StyleSheet.flatten(grid.props.contentContainerStyle);
    expect(style.paddingLeft).toBe(47);
    expect(style.paddingRight).toBe(16);
    expect(style.paddingTop).toBe(12);
  });
});
