import { memo, useCallback, useEffect, useLayoutEffect, useRef, type ReactElement } from 'react';
import { FlatList, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import type { Row } from '../sorting/flatten';
import { createScrollRetry } from '../sorting/scrollRetry';
import type { SortingStore } from '../sorting/store';
import type { SortingActions } from '../sorting/createSorting';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { PartTile } from './PartTile';

export interface SortingGridProps {
  rows: Row[];
  columns: number;
  tileWidth: number;
  /** Left and right padding of the content: 16, or the safe-area inset when larger (WR-03). */
  padLeft: number;
  padRight: number;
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

// The row at the top of the view, remembered so it can stay there when the columns change: a tile
// row by its first part (a part's key survives a re-cut into rows, a row's key does not), any other
// row by its own key.
type Anchor = { part: string } | { row: string };

// Stable object: FlatList does not support a changing viewabilityConfig.
const VIEWABILITY = { itemVisiblePercentThreshold: 50 } as const;

function anchorOf(row: Row): Anchor {
  return row.kind === 'tiles' ? { part: row.keys[0] } : { row: row.key };
}

function indexOfAnchor(rows: readonly Row[], anchor: Anchor): number {
  if ('part' in anchor) {
    return rows.findIndex((r) => r.kind === 'tiles' && r.keys.includes(anchor.part));
  }
  return rows.findIndex((r) => r.key === anchor.row);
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
// come from flatten(). The side padding comes from the safe area (WR-03), the same amount the
// column arithmetic takes off. windowSize 7, not the default 21, so only a few screens of rows stay mounted
// (RESEARCH Pitfall 2). FlashList stays the documented fallback behind this component.
export function SortingGrid({
  rows,
  columns,
  tileWidth,
  padLeft,
  padRight,
  store,
  actions,
  header,
  scrollResetKey,
}: SortingGridProps) {
  const { space } = useTheme();
  const list = useRef<FlatList<Row>>(null);

  // First visible row and scroll offset, kept for the column-change anchor (RESEARCH Pattern 5).
  // FlatList needs a stable onViewableItemsChanged, so it is a callback with no dependencies.
  const firstVisible = useRef<Anchor | null>(null);
  const offsetY = useRef(0);
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { item?: Row; isViewable: boolean }[] }) => {
      const row = viewableItems.find((v) => v.isViewable && v.item !== undefined)?.item;
      firstVisible.current = row ? anchorOf(row) : null;
    },
    [],
  );
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offsetY.current = e.nativeEvent.contentOffset.y;
  }, []);

  // When the column count changes the rows are cut again, and viewability then reports the new
  // layout over the old. The row that was first in view is frozen here, in the layout effect of the
  // commit that brings the new count, before that report (RESEARCH Pitfall 3). Not frozen at the top
  // of the list, where the header must stay in view.
  const frozen = useRef<Anchor | null>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    frozen.current = offsetY.current > 0 ? firstVisible.current : null;
  }, [columns]);

  // A new pile starts at the top, not where the previous one was scrolled to (SORT-07).
  useEffect(() => {
    frozen.current = null;
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [scrollResetKey]);

  // The row's height is not known before it was rendered, so scrollToIndex can fail for a row far
  // outside the window: go to its estimated offset, then try once more on the next frame, with the
  // index kept inside the current rows (IN-04). The retry is re-armed before each anchor restore.
  const rowCount = useRef(rows.length);
  useEffect(() => {
    rowCount.current = rows.length;
  }, [rows]);
  const retry = useRef<ReturnType<typeof createScrollRetry> | null>(null);
  useEffect(() => {
    retry.current = createScrollRetry({
      rowCount: () => rowCount.current,
      scrollToOffset: (offset) => list.current?.scrollToOffset({ offset, animated: false }),
      scrollToIndex: (index) => list.current?.scrollToIndex({ index, animated: false }),
      nextFrame: (callback) => {
        requestAnimationFrame(callback);
      },
    });
  }, []);
  const onScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => retry.current?.onFailed(info),
    [],
  );

  // Put the frozen row back at the top once the new rows are in.
  useEffect(() => {
    const anchor = frozen.current;
    frozen.current = null;
    if (anchor === null) return;
    const index = indexOfAnchor(rows, anchor);
    if (index >= 0) {
      retry.current?.reset();
      list.current?.scrollToIndex({ index, animated: false });
    }
    // Only a change of the columns anchors; a later rows change (a part moving) must not scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns]);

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
      viewabilityConfig={VIEWABILITY}
      onViewableItemsChanged={onViewableItemsChanged}
      onScroll={onScroll}
      scrollEventThrottle={16}
      onScrollToIndexFailed={onScrollToIndexFailed}
      ListHeaderComponent={header ?? undefined}
      contentContainerStyle={{ paddingLeft: padLeft, paddingRight: padRight, paddingTop: space.l }}
    />
  );
}
