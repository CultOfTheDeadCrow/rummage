import { useLocalSearchParams } from 'expo-router';
import { useMemo, useSyncExternalStore } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isValidSetNum } from '../../catalog/setNum';
import { AppText } from '../../components/AppText';
import { BackButton, HEADER_TOP } from '../../components/BackButton';
import { Banner } from '../../components/Banner';
import { SortingGrid } from '../../components/SortingGrid';
import { formatCount } from '../../format';
import { columnsFor, contentWidthFor, flatten, type PileItem } from '../../sorting/flatten';
import { initialPile } from '../../sorting/piles';
import { partKey, type SortingStore } from '../../sorting/store';
import { useSortingSet } from '../../sorting/useSortingSet';
import type { WriteQueue } from '../../sorting/writeQueue';
import { useTheme } from '../../theme/ThemeProvider';

// The part of the header that changes with every tap: "<setNum> · N parts still to find". It reads
// the live totals, so it moves in the same frame as the tile.
function SubLine({ setNum, store }: { setNum: string; store: SortingStore }) {
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);
  const { required, found } = store.setTotals();
  const left = Math.max(0, required - found);
  const text =
    left === 0
      ? 'All parts found'
      : left === 1
        ? '1 part still to find'
        : `${formatCount(left)} parts still to find`;
  return (
    <AppText variant="meta" color="textMuted" numberOfLines={2}>
      {`${setNum} · ${text}`}
    </AppText>
  );
}

// D-02: while a write has failed the count on screen is the stored one, and this banner says so.
// It sits in the layout flow below the grid, never over a tile; one tap re-applies the failed
// changes once, in order.
function SaveFailureBanner({ queue }: { queue: WriteQueue }) {
  const { space } = useTheme();
  const failures = useSyncExternalStore(queue.subscribeFailures, queue.failures);
  if (failures.length === 0) return null;
  return (
    <View style={{ marginHorizontal: space.xxl, marginTop: space.s, marginBottom: space.s }}>
      <Banner
        tone="danger"
        title="Couldn't save. Tap to retry."
        onPress={() => void queue.retry()}
      />
    </View>
  );
}

// The sorting screen (D-13): the header, then one pile of part tiles in a virtualised grid.
export default function SetScreen() {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ setNum?: string | string[] }>();
  const raw = Array.isArray(params.setNum) ? params.setNum[0] : params.setNum;
  const setNum = isValidSetNum(raw) ? raw : null;
  const state = useSortingSet(setNum);

  // The screen uses the full window width (UI-SPEC Deviation 5): the column count follows it.
  const contentWidth = contentWidthFor(width, insets, false);
  const columns = columnsFor(contentWidth);
  const tileWidth = (contentWidth - space.m * (columns - 1)) / columns;

  const ready = state.status === 'ready' ? state : null;
  const pile = ready
    ? initialPile(ready.set.piles, ready.set.currentPile, ready.lookup.familyOrder)
    : null;

  const rows = useMemo(() => {
    if (!ready || pile === null) return [];
    const items: PileItem[] = ready.parts
      .filter((p) => p.familyId === pile)
      .map((p) => {
        const key = partKey(p.partNum, p.colorId);
        return {
          key,
          categoryId: p.categoryId,
          sizeKey: p.sizeKey,
          name: p.name,
          partNum: p.partNum,
          colorName: p.colorName,
          colorId: p.colorId,
          complete: ready.store.isComplete(key),
        };
      });
    return flatten(items, columns, { lookup: ready.lookup });
  }, [ready, pile, columns]);

  const headerPaddingX = Math.max(space.screenX, insets.left, insets.right);

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s,
          paddingHorizontal: headerPaddingX,
          paddingTop: Math.max(HEADER_TOP, insets.top + space.l),
        }}
      >
        <BackButton />
        {state.status === 'ready' || state.status === 'empty' ? (
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="title" numberOfLines={1}>
              {state.set.name}
            </AppText>
            {state.status === 'ready' ? (
              <SubLine setNum={state.set.setNum} store={state.store} />
            ) : (
              <AppText variant="meta" color="textMuted">
                {state.set.setNum}
              </AppText>
            )}
          </View>
        ) : null}
      </View>

      {/* While the lookup is pending only Back and the background show, so the not-found message
          never flashes. */}
      {state.status === 'missing' ? (
        <AppText
          variant="body"
          color="textMuted"
          style={{ marginTop: space.xxl, marginHorizontal: headerPaddingX }}
        >
          {"This set isn't on this device."}
        </AppText>
      ) : null}

      {state.status === 'failed' ? (
        <AppText
          variant="body"
          color="textMuted"
          style={{ marginTop: space.xxl, marginHorizontal: headerPaddingX }}
        >
          {"Couldn't read this set. Your data is not deleted. Go back and open it again."}
        </AppText>
      ) : null}

      {state.status === 'empty' ? (
        <AppText
          variant="body"
          color="textMuted"
          style={{ marginTop: space.xxl, marginHorizontal: headerPaddingX }}
        >
          This set has no parts to sort.
        </AppText>
      ) : null}

      {ready ? (
        <View style={{ flex: 1, marginTop: space.m, paddingBottom: insets.bottom }}>
          <SortingGrid
            rows={rows}
            columns={columns}
            tileWidth={tileWidth}
            store={ready.store}
            actions={ready.actions}
          />
          <SaveFailureBanner queue={ready.queue} />
        </View>
      ) : null}
    </View>
  );
}
