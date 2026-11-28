import { Pressable, View } from 'react-native';

import type { SetRecord } from '../data/types';
import { formatCount, percentFound } from '../format';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { ProgressRing } from './ProgressRing';

export interface SetCardProps {
  set: SetRecord;
  onPress: () => void;
}

// A set on the Sets screen (DESIGN.md "SetCard"). Only the nothing-found state line is drawn
// here; the sorting, shopping-list and ready-to-build lines arrive with Phases 3 and 7.
export function SetCard({ set, onPress }: SetCardProps) {
  const { color, radius, space, size } = useTheme();
  const percent = percentFound(set.partsFound, set.partsRequired);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${set.name}, ${set.setNum}, ${percent} percent found`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xl,
        minHeight: size.touch,
        padding: space.xxl,
        borderRadius: radius.card,
        backgroundColor: pressed ? color.surfaceRaised : color.surface,
      })}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="cardTitle" numberOfLines={2}>
          {set.name}
        </AppText>
        <AppText
          variant="meta"
          color="textMuted"
          numberOfLines={1}
          style={{ marginTop: space.tight }}
        >
          {`${set.setNum} · ${formatCount(set.partsRequired)} parts`}
        </AppText>
        {set.partsFound === 0 ? (
          <AppText variant="meta" color="textMuted" style={{ marginTop: space.xs }}>
            Not started
          </AppText>
        ) : null}
      </View>
      <ProgressRing found={set.partsFound} required={set.partsRequired} size={64} />
    </Pressable>
  );
}
