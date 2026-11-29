import { useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatCount } from '../format';
import { gridSidePadding } from '../sorting/flatten';
import { nextPile, piecesLeft } from '../sorting/piles';
import type { SortingStore } from '../sorting/store';
import { fontFamily } from '../theme/fonts';
import { layout } from '../theme/tokens';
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

interface NextButtonProps {
  /** The next pile, or null when there is none. */
  next: string | null;
  /** True when this pile has pieces left (tells "Last pile" from "All piles done"). */
  pileHasLeft: boolean;
  nameOf: (familyId: string) => string;
  onNext: (familyId: string) => void;
  /** The stand-out layout: the button fills the footer's width. */
  wide: boolean;
}

// Next has three states: another pile has parts left ("Next: <Pile>"), only this pile has parts
// left ("Last pile", disabled), or everything is found ("All piles done", disabled).
function NextButton({ next, pileHasLeft, nameOf, onNext, wide }: NextButtonProps) {
  const { color, radius, space, size, type } = useTheme();
  const disabled = next === null;
  const label =
    next !== null ? `Next: ${nameOf(next)}` : pileHasLeft ? 'Last pile' : 'All piles done';
  const textColor = disabled ? 'disabled' : 'onAccent';

  return (
    <Pressable
      role="button"
      accessibilityRole="button"
      aria-label={label}
      accessibilityLabel={label}
      aria-disabled={disabled}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        if (next !== null) onNext(next);
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.xs,
        height: size.buttonMedium,
        paddingHorizontal: space.xxl,
        borderRadius: radius.button,
        backgroundColor: disabled ? color.surfaceRaised : color.accent,
        ...(wide
          ? { alignSelf: 'center' as const, width: '100%' as const, maxWidth: layout.contentMax }
          : { maxWidth: '58%' as const, flexShrink: 1 }),
        // Momentary press feedback, the one place opacity is allowed (UI-SPEC).
        opacity: pressed && !disabled ? 0.85 : 1,
      })}
    >
      <AppText
        variant="body"
        color={textColor}
        numberOfLines={2}
        style={{ flexShrink: 1, fontFamily: fontFamily(type.body.family, 600) }}
      >
        {label}
      </AppText>
      <Icon name="arrowRight" size={16} strokeWidth={2.5} color={textColor} />
    </Pressable>
  );
}

// The footer of the sorting screen (SORT-07): how many pieces are left in this pile, where missing
// parts go, and a Next button to the next pile with parts left, in the frozen rail order. It reads
// the live totals, so the number moves in the same frame as a tile. When the pile is done and
// another pile waits, the button spans the footer so the next step stands out (D-15).
export function FooterBar({ store, familyId, pileName, order, nameOf, onNext }: FooterBarProps) {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = gridSidePadding(insets);
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);

  const total = store.pileTotal(familyId);
  const left = total ? piecesLeft(total) : 0;
  const next = nextPile(order, familyId, store.pileTotals());
  const pileDone = left === 0;
  const wide = pileDone && next !== null;

  const title = pileDone
    ? `Nothing left in ${pileName.toLowerCase()}`
    : `${formatCount(left)} left in ${pileName.toLowerCase()}`;

  const text = (
    <View style={{ flex: wide ? undefined : 1, minWidth: 0 }}>
      <AppText variant="tileTitle" numberOfLines={2}>
        {title}
      </AppText>
      <AppText variant="caption" color="textMuted" numberOfLines={2}>
        Missing parts go to your shopping list as you go
      </AppText>
    </View>
  );

  return (
    <View
      testID="footer-bar"
      style={{
        backgroundColor: color.barBg,
        borderTopWidth: 1,
        borderTopColor: color.border,
        paddingLeft: pad.left,
        paddingRight: pad.right,
        paddingTop: space.l,
        paddingBottom: Math.max(space.l, insets.bottom),
        flexDirection: wide ? 'column' : 'row',
        alignItems: wide ? 'stretch' : 'center',
        gap: space.l,
      }}
    >
      {text}
      <NextButton next={next} pileHasLeft={!pileDone} nameOf={nameOf} onNext={onNext} wide={wide} />
    </View>
  );
}
