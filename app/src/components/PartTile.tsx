import { memo, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { Animated, Platform, Pressable, View } from 'react-native';

import { BOX_NAMES, boxFor } from '../boxes/boxFor';
import { useBoxSymbols } from '../boxes/boxSetting';
import type { SortingActions } from '../sorting/createSorting';
import { openPartDetail, registerTileBody } from '../sorting/partDetail';
import type { SortingStore } from '../sorting/store';
import { boxes, sorting } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { BoxSymbol } from './BoxSymbol';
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
// (SORT-09). The image and the two text lines are one pressable that opens the part detail (D-19);
// the Stepper is a sibling outside it, so a stepper tap never opens the detail and a tap on the body
// never changes a count: only the three stepper controls change a count.
export const PartTile = memo(function PartTile({ partKey, width, store, actions }: PartTileProps) {
  const { color, radius, space, size } = useTheme();
  const part = store.part(partKey);
  const box = useBoxSymbols() ? boxFor(part) : null;
  const label = `${part.name}, ${part.colorName}${box ? `, box ${BOX_NAMES[box]}` : ''}, details`;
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
  const onOpen = useCallback(() => openPartDetail(partKey), [partKey]);
  // The body registers while mounted, so closing the detail can give focus back to it.
  const bodyRef = useCallback((node: unknown) => registerTileBody(partKey, node), [partKey]);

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
      <Pressable
        ref={bodyRef}
        testID={`tile-body-${partKey}`}
        role="button"
        accessibilityRole="button"
        aria-label={label}
        accessibilityLabel={label}
        accessibilityHint="Opens a larger picture and details."
        onPress={onOpen}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: size.touch,
          gap: space.s,
          borderRadius: radius.small,
          backgroundColor: pressed ? color.surfaceRaised : 'transparent',
        })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <PartImage partNum={part.partNum} colorHex={part.colorHex} imgUrl={part.imgUrl} />
          </View>
          {box ? <BoxSymbol box={box} size={boxes.tileSymbol} /> : null}
        </View>

        <View style={{ gap: space.tight }}>
          <AppText variant="tileTitle" numberOfLines={2}>
            {part.name}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={2}>
            {`${part.colorName} · ${part.partNum}`}
          </AppText>
        </View>
      </Pressable>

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
