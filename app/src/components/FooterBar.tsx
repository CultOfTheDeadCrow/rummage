import { useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatCount } from '../format';
import { nextPile, piecesLeft } from '../sorting/piles';
import type { SortingStore } from '../sorting/store';
import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';

export interface FooterBarProps {
  store: SortingStore;
  /** The pile on screen. */
  familyId: string;
  /** The family name verbatim. */
  pileName: string;
  /** The rail order frozen at entry or at the last selection: Next never follows a live re-sort. */
  order: readonly string[];
  nameOf: (familyId: string) => string;
  onNext: (familyId: string) => void;
}

// The footer of the sorting screen (SORT-07): how many pieces are left in this pile, where missing
// parts go, and a Next button to the next pile with parts left, in the frozen rail order. It reads
// the live totals, so the number moves in the same frame as a tile.
export function FooterBar({ store, familyId, pileName, order, nameOf, onNext }: FooterBarProps) {
  const { color, radius, space, size, type } = useTheme();
  const insets = useSafeAreaInsets();
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);

  const total = store.pileTotal(familyId);
  const left = total ? piecesLeft(total) : 0;
  const next = nextPile(order, familyId, store.pileTotals());

  return (
    <View
      style={{
        backgroundColor: color.barBg,
        borderTopWidth: 1,
        borderTopColor: color.border,
        paddingHorizontal: space.xxl,
        paddingTop: space.l,
        paddingBottom: Math.max(space.l, insets.bottom),
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.l,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="tileTitle">{`${formatCount(left)} left in ${pileName.toLowerCase()}`}</AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={2}>
          Missing parts go to your shopping list as you go
        </AppText>
      </View>
      {next !== null ? (
        <Pressable
          role="button"
          accessibilityRole="button"
          aria-label={`Next: ${nameOf(next)}`}
          accessibilityLabel={`Next: ${nameOf(next)}`}
          onPress={() => onNext(next)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.xs,
            height: size.buttonMedium,
            paddingHorizontal: space.xxl,
            borderRadius: radius.button,
            backgroundColor: color.accent,
            maxWidth: '58%',
            flexShrink: 1,
            // Momentary press feedback, the one place opacity is allowed (UI-SPEC).
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <AppText
            variant="body"
            color="onAccent"
            numberOfLines={2}
            style={{ flexShrink: 1, fontFamily: fontFamily(type.body.family, 600) }}
          >
            {`Next: ${nameOf(next)}`}
          </AppText>
          <Icon name="arrowRight" size={16} strokeWidth={2.5} color="onAccent" />
        </Pressable>
      ) : null}
    </View>
  );
}
