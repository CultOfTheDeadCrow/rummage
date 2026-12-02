import { useCallback, useEffect, useRef } from 'react';
import { ScrollView, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

import { sorting } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { PileChip, type PileChipProps } from './PileChip';

export type RailChipProps = Pick<PileChipProps, 'name' | 'swatchHex' | 'store'>;

export interface PileRailProps {
  /** Family ids in rail order (frozen by the screen). */
  order: readonly string[];
  selected: string | null;
  orientation: 'horizontal' | 'vertical';
  /** Name, swatch and store of one chip. */
  chipProps: (familyId: string) => RailChipProps;
  onSelect: (familyId: string) => void;
  /** False under reduced motion: the selected chip is then scrolled into view without animation. */
  animateScroll: boolean;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// The pile rail (SORT-02): one chip per family. It scrolls, and the selected chip is scrolled into
// view when it changes (Next can select a chip that is off screen) and when the rail first shows.
export function PileRail({
  order,
  selected,
  orientation,
  chipProps,
  onSelect,
  animateScroll,
}: PileRailProps) {
  const { color, space } = useTheme();
  const scroller = useRef<ScrollViewInstance>(null);
  const boxes = useRef(new Map<string, Box>());
  const viewport = useRef({ width: 0, height: 0 });
  const placed = useRef(false);
  const horizontal = orientation === 'horizontal';

  // Where a chip starts along the scrolling axis in the current order: the content's leading
  // padding plus the chips before it and their gaps. Worked out from the chips' sizes rather than
  // read from their last measured position, because a re-ordered chip moves without resizing and
  // the platform then reports no new layout. Falls back to the measured box when a size is unknown.
  const startOf = useCallback(
    (familyId: string): number | null => {
      const box = boxes.current.get(familyId);
      let at = horizontal ? space.screenX : space.l;
      for (const id of order) {
        if (id === familyId) return at;
        const before = boxes.current.get(id);
        if (!before) return box ? (horizontal ? box.x : box.y) : null;
        at += (horizontal ? before.width : before.height) + space.s;
      }
      return null;
    },
    [horizontal, order, space],
  );

  // Centres the chip in the rail along the scrolling axis (the scroller clamps to its content).
  const reveal = useCallback(
    (familyId: string, animated: boolean) => {
      const box = boxes.current.get(familyId);
      const start = startOf(familyId);
      if (!box || start === null || !scroller.current) return;
      const view = viewport.current;
      if (horizontal) {
        if (view.width === 0) return;
        scroller.current.scrollTo({
          x: Math.max(0, start - (view.width - box.width) / 2),
          animated,
        });
      } else {
        if (view.height === 0) return;
        scroller.current.scrollTo({
          y: Math.max(0, start - (view.height - box.height) / 2),
          animated,
        });
      }
    },
    [horizontal, startOf],
  );

  // A different pile was selected: bring its chip into view.
  const last = useRef<string | null>(selected);
  useEffect(() => {
    if (selected === null || selected === last.current) return;
    last.current = selected;
    reveal(selected, animateScroll);
  }, [selected, animateScroll, reveal]);

  // The user picked another pile order: the selected chip moved, so bring it into view again.
  const lastOrder = useRef(order);
  useEffect(() => {
    if (order === lastOrder.current) return;
    lastOrder.current = order;
    if (selected !== null) reveal(selected, animateScroll);
  }, [order, selected, animateScroll, reveal]);

  // First placement: once the rail and the selected chip are measured, jump to it without animation.
  const settle = useCallback(() => {
    if (placed.current || selected === null) return;
    if (!boxes.current.has(selected)) return;
    const view = viewport.current;
    if (view.width === 0 && view.height === 0) return;
    placed.current = true;
    reveal(selected, false);
  }, [selected, reveal]);

  const onRailLayout = useCallback(
    (e: LayoutChangeEvent) => {
      viewport.current = {
        width: e.nativeEvent.layout.width,
        height: e.nativeEvent.layout.height,
      };
      settle();
    },
    [settle],
  );

  return (
    <ScrollView
      ref={scroller}
      testID="pile-rail"
      horizontal={horizontal}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      onLayout={onRailLayout}
      style={
        horizontal
          ? { flexGrow: 0 }
          : {
              // The side column: 116 wide with a 1 px line on its right (UI-SPEC Layout shell).
              width: sorting.railSideWidth,
              flexGrow: 0,
              flexShrink: 0,
              borderRightWidth: 1,
              borderRightColor: color.border,
            }
      }
      contentContainerStyle={
        horizontal
          ? { gap: space.s, paddingHorizontal: space.screenX }
          : {
              gap: space.s,
              paddingVertical: space.l,
              paddingLeft: space.l,
              // The 1 px border takes from the width: 12 + 92 + 11 + 1 = 116, so a chip fits.
              paddingRight: space.l - 1,
            }
      }
    >
      {order.map((familyId) => {
        const props = chipProps(familyId);
        return (
          <PileChip
            key={familyId}
            familyId={familyId}
            name={props.name}
            swatchHex={props.swatchHex}
            store={props.store}
            selected={familyId === selected}
            onSelect={onSelect}
            onLayout={(e) => {
              boxes.current.set(familyId, e.nativeEvent.layout);
              settle();
            }}
          />
        );
      })}
    </ScrollView>
  );
}
