import { useSyncExternalStore, type ComponentRef, type Ref } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { PileSort } from '../data/types';
import { formatCount } from '../format';
import { PILE_SORT_LABELS, PILE_SORTS } from '../sorting/piles';
import type { SortingStore } from '../sorting/store';
import { useScreenTopPadding } from '../theme/screenTop';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { BackButton } from './BackButton';
import { Icon } from './Icon';
import { OverflowMenu, type OverflowMenuItem } from './OverflowMenu';
import { ProgressRing } from './ProgressRing';

export interface SortingHeaderProps {
  name: string;
  setNum: string;
  /** Absent for a set with no parts: then there is no ring and the sub line is the set number. */
  store?: SortingStore;
  /** Opens the "Recent changes" sheet; without it the header has no history button (D-05). */
  onHistory?: () => void;
  /** The history button, so focus can return to it when the sheet closes. */
  historyButtonRef?: Ref<ComponentRef<typeof Pressable>>;
  /** Opens the remove-set confirmation; without it the header has no "More actions" menu (D-06). */
  onRemove?: () => void;
  /** The "More actions" trigger, so focus can return to it when the dialog closes. */
  moreButtonRef?: Ref<ComponentRef<typeof Pressable>>;
  /** The chosen pile order; with `onPileSort` the "More actions" menu offers the four orders (D-18). */
  pileSort?: PileSort;
  onPileSort?: (sort: PileSort) => void;
}

/** "<setNum> · N parts still to find", singular and "All parts found" included (SORT-01). */
export function subLineText(setNum: string, left: number): string {
  const text =
    left <= 0
      ? 'All parts found'
      : left === 1
        ? '1 part still to find'
        : `${formatCount(left)} parts still to find`;
  return `${setNum} · ${text}`;
}

/** The "Sort piles" heading, the four orders as radio rows and a divider below them (D-18). */
function sortItems(current: PileSort, onChoose: (sort: PileSort) => void): OverflowMenuItem[] {
  return [
    { kind: 'heading', key: 'sort-heading', label: 'Sort piles' },
    ...PILE_SORTS.map((sort) => ({
      kind: 'radio' as const,
      key: `sort-${sort}`,
      label: PILE_SORT_LABELS[sort],
      checked: sort === current,
      onSelect: () => onChoose(sort),
    })),
    { kind: 'divider', key: 'sort-divider' },
  ];
}

// The two parts of the header that change with every tap read the live totals, so they move in the
// same frame as the tile.
function SubLine({ setNum, store }: { setNum: string; store: SortingStore }) {
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);
  const { required, found } = store.setTotals();
  return (
    <AppText variant="meta" color="textMuted" numberOfLines={2}>
      {subLineText(setNum, Math.max(0, required - found))}
    </AppText>
  );
}

function OverallRing({ store }: { store: SortingStore }) {
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);
  const { required, found } = store.setTotals();
  return <ProgressRing found={found} required={required} size={48} />;
}

// The sorting screen's header (SORT-01): a compact Back, the set name and the number with the parts
// still to find, a history button, the "More actions" menu and the overall progress ring. The name
// stays on one line with an ellipsis (two below 360 px wide); the sub line may wrap to two; the ring
// and the controls never shrink.
export function SortingHeader({
  name,
  setNum,
  store,
  onHistory,
  historyButtonRef,
  onRemove,
  moreButtonRef,
  pileSort,
  onPileSort,
}: SortingHeaderProps) {
  const { space, size } = useTheme();
  const insets = useSafeAreaInsets();
  const topPadding = useScreenTopPadding('header');
  const { width } = useWindowDimensions();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s,
        paddingHorizontal: Math.max(space.screenX, insets.left, insets.right),
        paddingTop: topPadding,
        paddingBottom: space.xl,
      }}
    >
      <View style={{ flexShrink: 0 }}>
        <BackButton compact />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="title" role="heading" aria-level={1} numberOfLines={width < 360 ? 2 : 1}>
          {name}
        </AppText>
        {store ? (
          <SubLine setNum={setNum} store={store} />
        ) : (
          <AppText variant="meta" color="textMuted">
            {setNum}
          </AppText>
        )}
      </View>
      {onHistory ? (
        <Pressable
          ref={historyButtonRef}
          role="button"
          accessibilityRole="button"
          aria-label="Recent changes"
          accessibilityLabel="Recent changes"
          onPress={onHistory}
          style={{
            width: size.touch,
            height: size.touch,
            flexShrink: 0,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="history" size={22} />
        </Pressable>
      ) : null}
      {onRemove ? (
        <View style={{ flexShrink: 0 }}>
          <OverflowMenu
            label="More actions"
            items={[
              ...(onPileSort ? sortItems(pileSort ?? 'catalog', onPileSort) : []),
              {
                key: 'remove',
                label: 'Remove set',
                icon: 'trash',
                danger: true,
                onSelect: onRemove,
              },
            ]}
            triggerRef={moreButtonRef}
          />
        </View>
      ) : null}
      {store ? (
        <View style={{ flexShrink: 0 }}>
          <OverallRing store={store} />
        </View>
      ) : null}
    </View>
  );
}
