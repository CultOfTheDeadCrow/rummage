import { Pressable, View } from 'react-native';

import type { SetRecord } from '../data/types';
import { formatCount, percentFound } from '../format';
import { useOfflineStatus } from '../offline/offlineStore';
import type { CatalogLookup } from '../sorting/catalogLookup';
import { cardState, type CardState } from '../sorting/piles';
import { swatchColor, swatchEdgeColor } from '../theme/swatch';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { PrimaryButton } from './PrimaryButton';
import { ProgressRing } from './ProgressRing';
import { missingText, SetOfflineRetry, SetOfflineStatus } from './SetOfflineStatus';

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
  const offlineStatus = useOfflineStatus(set.setNum);
  const offlineText =
    offlineStatus?.kind === 'downloading'
      ? ', saving for offline'
      : offlineStatus?.kind === 'waiting'
        ? ', waiting to save for offline'
        : offlineStatus?.kind === 'missing'
          ? `, ${missingText(offlineStatus.missing)}`
          : '';

  return (
    // The surface holds the card's button and, below it, Retry as its sibling: never inside the
    // button, so a Retry tap cannot open the set.
    <View style={{ borderRadius: radius.card, overflow: 'hidden', backgroundColor: color.surface }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${set.name}, ${set.setNum}, ${percent} percent found${text ? `, ${text}` : ''}${offlineText}`}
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
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.xs,
                marginTop: space.xs,
              }}
            >
              {state.swatches.map((swatch) => (
                <View
                  key={swatch.familyId}
                  testID="card-swatch"
                  aria-hidden
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: radius.pill,
                    flexShrink: 0,
                    backgroundColor: swatchColor(swatch.swatchHex),
                    borderWidth: 1,
                    borderColor: swatchEdgeColor(swatch.familyId),
                  }}
                />
              ))}
              <AppText variant="meta" color="textSoft" numberOfLines={2} style={{ flexShrink: 1 }}>
                {text}
              </AppText>
            </View>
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
              <View testID="ready-check">
                <Icon name="check" size={16} color="success" />
              </View>
              <AppText variant="meta" color="success">
                Ready to build
              </AppText>
            </View>
          ) : null}
          <SetOfflineStatus setNum={set.setNum} />
        </View>
        <ProgressRing found={set.partsFound} required={set.partsRequired} size={64} />
      </Pressable>
      <SetOfflineRetry setNum={set.setNum} setName={set.name} />
    </View>
  );
}

export interface RestoringSetCardProps {
  setNum: string;
  /** The set's name when it is known before the data arrives; the set number is the title otherwise. */
  name?: string | null;
  state: 'restoring' | 'waiting' | 'failed';
  onRetry: () => void;
}

const RESTORING_LINE = {
  restoring: { text: 'Restoring your counts…', color: 'textSoft', label: 'restoring from sync' },
  waiting: {
    text: 'Waiting for a connection to restore this set',
    color: 'textMuted',
    label: 'waiting for a connection to restore from sync',
  },
  failed: {
    text: "Couldn't restore this set",
    color: 'textMuted',
    label: "couldn't restore from sync",
  },
} as const;

// A set that is on the server but not yet on this device (UI-SPEC Y8, D-12): the card layout with the
// set number as the title, an empty ring (never 0% or Not started) and a state line. It cannot be
// opened, because the set is not here yet. Offline waiting is a neutral line, not an error; a failed
// restore adds a Retry button as a sibling of the card's button, never inside it (like the images'
// Retry).
export function RestoringSetCard({ setNum, name = null, state, onRetry }: RestoringSetCardProps) {
  const title = name ?? setNum;
  const line = RESTORING_LINE[state];
  const { color, radius, space, size } = useTheme();
  return (
    <View style={{ borderRadius: radius.card, overflow: 'hidden', backgroundColor: color.surface }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${line.label}`}
        accessibilityState={{ disabled: true }}
        disabled
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.xl,
          minHeight: size.touch,
          padding: space.xxl,
          borderRadius: radius.card,
          backgroundColor: color.surface,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="cardTitle" numberOfLines={2}>
            {title}
          </AppText>
          <AppText variant="meta" color={line.color} style={{ marginTop: space.xs }}>
            {line.text}
          </AppText>
        </View>
        <ProgressRing found={0} required={0} size={64} pending />
      </Pressable>
      {state === 'failed' ? (
        <View
          style={{
            alignSelf: 'flex-start',
            marginHorizontal: space.xxl,
            marginBottom: space.xxl,
          }}
        >
          <PrimaryButton
            variant="secondary"
            label="Retry"
            accessibilityLabel={`Retry restoring ${setNum}`}
            onPress={onRetry}
          />
        </View>
      ) : null}
    </View>
  );
}
