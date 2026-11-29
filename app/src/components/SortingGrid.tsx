import { memo, useCallback, useEffect, useRef, type ReactElement } from 'react';
import { FlatList, View } from 'react-native';

import type { Row } from '../sorting/flatten';
import type { SortingStore } from '../sorting/store';
import type { SortingActions } from '../sorting/createSorting';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { PartTile } from './PartTile';

export interface SortingGridProps {
  rows: Row[];
  columns: number;
  tileWidth: number;
  store: SortingStore;
  actions: SortingActions;
  /** Scrolls with the grid (the pile heading, summary and Hide found switch). */
  header?: ReactElement | null;
  /** When this changes the grid jumps back to the top (a different pile was selected). */
  scrollResetKey?: string | null;
}

function rowKey(row: Row): string {
  return row.key;
}

interface TilesRowProps {
  keys: string[];
  columns: number;
  tileWidth: number;
  store: SortingStore;
  actions: SortingActions;
}

// A row of tiles. Short rows are padded with empty cells of the same width, so a lone tile is never
// stretched (UI-SPEC S3 zero-one-many).
const TilesRow = memo(function TilesRow({
  keys,
  columns,
  tileWidth,
  store,
  actions,
}: TilesRowProps) {
  const { space } = useTheme();
  const filler = Math.max(0, columns - keys.length);
  return (
    <View style={{ flexDirection: 'row', gap: space.m, marginBottom: space.m }}>
      {keys.map((key) => (
        <PartTile key={key} partKey={key} width={tileWidth} store={store} actions={actions} />
      ))}
      {Array.from({ length: filler }, (_, i) => (
        <View key={`empty-${i}`} style={{ width: tileWidth }} />
      ))}
    </View>
  );
});

// The one virtualised list of the pile view (SORT-08, SORT-09). It never sees columns: the rows
// come from flatten(). windowSize 7, not the default 21, so only a few screens of rows stay mounted
// (RESEARCH Pitfall 2). FlashList stays the documented fallback behind this component.
export function SortingGrid({
  rows,
  columns,
  tileWidth,
  store,
  actions,
  header,
  scrollResetKey,
}: SortingGridProps) {
  const { space } = useTheme();
  const list = useRef<FlatList<Row>>(null);

  // A new pile starts at the top, not where the previous one was scrolled to (SORT-07).
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [scrollResetKey]);

  const renderItem = useCallback(
    ({ item, index }: { item: Row; index: number }) => {
      switch (item.kind) {
        case 'tiles':
          return (
            <TilesRow
              keys={item.keys}
              columns={columns}
              tileWidth={tileWidth}
              store={store}
              actions={actions}
            />
          );
        case 'heading':
        case 'foundHeading':
          return (
            <AppText
              variant="tileTitle"
              color="textSoft"
              role="heading"
              aria-level={3}
              accessibilityRole="header"
              style={{ paddingTop: index === 0 ? 0 : space.l, paddingBottom: space.s }}
            >
              {item.title}
            </AppText>
          );
        case 'spacer':
          return <View style={{ height: space.xxl }} />;
      }
    },
    [columns, tileWidth, store, actions, space],
  );

  return (
    <FlatList
      ref={list}
      testID="sorting-grid"
      data={rows}
      renderItem={renderItem}
      keyExtractor={rowKey}
      initialNumToRender={8}
      windowSize={7}
      ListHeaderComponent={header ?? undefined}
      contentContainerStyle={{ paddingHorizontal: space.xxl, paddingTop: space.l }}
    />
  );
}
