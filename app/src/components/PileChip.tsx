import { memo, useSyncExternalStore } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';

import { formatCount } from '../format';
import { piecesLeft } from '../sorting/piles';
import type { SortingStore } from '../sorting/store';
import { swatchColor, swatchEdgeColor } from '../theme/swatch';
import { sorting } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { ProgressRing } from './ProgressRing';

export interface PileChipProps {
  familyId: string;
  /** The family name verbatim (UI-SPEC: never shortened, up to 2 lines). */
  name: string;
  /** Six hex digits without '#', or null when no colour is known. */
  swatchHex: string | null;
  selected: boolean;
  store: SortingStore;
  onSelect: (familyId: string) => void;
  /** The rail measures its chips to scroll the selected one into view. */
  onLayout?: (e: LayoutChangeEvent) => void;
}

const SWATCH = 32;

// One pile on the rail (SORT-02): a 44 px ring (accent while parts remain, success when done) around
// the family swatch, the name, and "N left" or "Done". State is never colour alone: the text, the
// family name and aria-pressed always accompany the ring and the border. The ring is decorative; the
// chip's own label carries the full spoken state. It reads its own totals, so a tap re-renders this
// chip and no other.
export const PileChip = memo(function PileChip({
  familyId,
  name,
  swatchHex,
  selected,
  store,
  onSelect,
  onLayout,
}: PileChipProps) {
  const { color, radius, space } = useTheme();
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);
  const total = store.pileTotal(familyId);
  const required = total?.required ?? 0;
  const found = total?.found ?? 0;
  const left = total ? piecesLeft(total) : 0;
  const done = left === 0;
  const label = done ? `${name}, done` : `${name}, ${formatCount(left)} left`;

  return (
    <Pressable
      testID={`pile-chip-${familyId}`}
      role="button"
      accessibilityRole="button"
      aria-label={label}
      accessibilityLabel={label}
      aria-pressed={selected}
      accessibilityState={{ selected }}
      onPress={() => onSelect(familyId)}
      onLayout={onLayout}
      style={({ pressed }) => ({
        width: sorting.chipWidth,
        alignItems: 'center',
        gap: space.xs,
        paddingTop: 10,
        paddingBottom: 8,
        paddingHorizontal: space.tight,
        borderRadius: radius.chip,
        borderWidth: 1.5,
        borderColor: selected ? color.accent : color.border,
        backgroundColor: selected ? color.surfaceRaised : pressed ? color.surface : 'transparent',
      })}
    >
      <ProgressRing found={found} required={required} size={44} decorative>
        <View
          style={{
            width: SWATCH,
            height: SWATCH,
            borderRadius: SWATCH / 2,
            borderWidth: 1.5,
            borderColor: swatchEdgeColor(familyId),
            backgroundColor: swatchColor(swatchHex),
          }}
        />
      </ProgressRing>
      <AppText variant="chipName" numberOfLines={2} style={{ textAlign: 'center' }}>
        {name}
      </AppText>
      <AppText variant="caption" color={done ? 'success' : 'textMuted'}>
        {done ? 'Done' : `${formatCount(left)} left`}
      </AppText>
    </Pressable>
  );
});
