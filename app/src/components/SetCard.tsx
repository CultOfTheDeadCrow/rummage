import { Pressable, View } from 'react-native';

import type { SetRecord } from '../data/types';
import { formatCount, percentFound } from '../format';
import type { CatalogLookup } from '../sorting/catalogLookup';
import { cardState, type CardState } from '../sorting/piles';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { ProgressRing } from './ProgressRing';

export interface SetCardProps {
  set: SetRecord;
  onPress: () => void;
  /** Family names and orders from the cached catalog; null until it is known (no guessed state). */
  lookup?: CatalogLookup | null;
}

// The words of the state line, or null when the card has none. The shopping-list state is Phase 7.
function stateText(state: CardState): string | null {
  switch (state.kind) {
    case 'not-started':
      return 'Not started';
    case 'sorting':
      return `Sorting ${state.name.toLowerCase()} · ${formatCount(state.left)} left`;
    case 'ready':
      return 'Ready to build';
    default:
      return null;
  }
}

// A set on the Sets screen (DESIGN.md "SetCard", UI-SPEC "Sets card live state"): the state line
// comes from the stored counts and the remembered pile (D-16), never from a guess.
export function SetCard({ set, onPress, lookup = null }: SetCardProps) {
  const { color, radius, space, size } = useTheme();
  const percent = percentFound(set.partsFound, set.partsRequired);
  const state = cardState(set, lookup);
  const text = stateText(state);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${set.name}, ${set.setNum}, ${percent} percent found${text ? `, ${text}` : ''}`}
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
        {state.kind === 'not-started' ? (
          <AppText variant="meta" color="textMuted" style={{ marginTop: space.xs }}>
            Not started
          </AppText>
        ) : null}
        {state.kind === 'sorting' ? (
          <AppText
            variant="meta"
            color="textSoft"
            numberOfLines={2}
            style={{ marginTop: space.xs }}
          >
            {text}
          </AppText>
        ) : null}
        {state.kind === 'ready' ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.tight,
              marginTop: space.xs,
            }}
          >
            <Icon name="check" size={16} color="success" />
            <AppText variant="meta" color="success">
              Ready to build
            </AppText>
          </View>
        ) : null}
      </View>
      <ProgressRing found={set.partsFound} required={set.partsRequired} size={64} />
    </Pressable>
  );
}
