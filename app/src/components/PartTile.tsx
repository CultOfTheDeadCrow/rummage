import { memo, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { Animated, Platform, View } from 'react-native';

import type { SortingActions } from '../sorting/createSorting';
import type { SortingStore } from '../sorting/store';
import { sorting } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { PartImage } from './PartImage';
import { Stepper } from './Stepper';

export interface PartTileProps {
  partKey: string;
  width: number;
  store: SortingStore;
  actions: SortingActions;
}

// One part of the pile (DESIGN.md "PartTile", UI-SPEC): image area, name, "<colour> · <part number>"
// and the stepper. It reads its own count from the store, so a tap re-renders this tile and no other
// (SORT-09). The tile itself is not pressable: only the three stepper controls change a count.
export const PartTile = memo(function PartTile({ partKey, width, store, actions }: PartTileProps) {
  const { color, radius, space } = useTheme();
  const part = store.part(partKey);
  const subscribe = useCallback(
    (cb: () => void) => store.subscribeKey(partKey, cb),
    [store, partKey],
  );
  const found = useSyncExternalStore(subscribe, () => store.getFound(partKey));
  const complete = found >= part.required;

  // A part that is about to move into the Found section fades out (D-09). The fade is motion during
  // a move, never a state: at every other time the tile is at full opacity, complete or not
  // (UI-SPEC Color, SORT-10).
  const leaving = useSyncExternalStore(subscribe, () => store.isLeaving(partKey));
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (leaving) {
      Animated.timing(opacity, {
        toValue: 0,
        duration: sorting.fadeMs,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    } else {
      opacity.stopAnimation();
      opacity.setValue(1);
    }
  }, [leaving, opacity]);

  const onMinus = useCallback(() => actions.step(partKey, -1), [actions, partKey]);
  const onPlus = useCallback(() => actions.step(partKey, 1), [actions, partKey]);
  const onFill = useCallback(() => actions.fill(partKey), [actions, partKey]);

  return (
    <Animated.View
      testID={`part-tile-${partKey}`}
      style={{
        opacity,
        width,
        backgroundColor: color.surface,
        borderRadius: radius.tile,
        padding: space.m,
        borderWidth: 1.5,
        borderColor: complete ? color.successBorder : color.surface,
        gap: space.s,
      }}
    >
      <PartImage partNum={part.partNum} colorHex={part.colorHex} imgUrl={part.imgUrl} />

      <View style={{ flex: 1, gap: space.tight }}>
        <AppText variant="tileTitle" numberOfLines={2}>
          {part.name}
        </AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={2}>
          {`${part.colorName} · ${part.partNum}`}
        </AppText>
      </View>

      <Stepper
        found={found}
        required={part.required}
        partName={part.name}
        colorName={part.colorName}
        onMinus={onMinus}
        onPlus={onPlus}
        onFill={onFill}
      />
    </Animated.View>
  );
});
