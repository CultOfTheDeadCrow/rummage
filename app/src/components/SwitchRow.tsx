import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, View, type ViewStyle } from 'react-native';

import { useReducedMotion } from '../sorting/useReducedMotion';
import { sorting } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

// Web-only: no text selection and no double-tap zoom on the toggle.
const WEB_TOUCH = { userSelect: 'none', touchAction: 'manipulation' } as unknown as ViewStyle;

const INSET = 3;
const SLIDE_MS = 150;

export interface SwitchRowProps {
  /** The visible label; it is also the accessible name. */
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  /** A `meta` `textMuted` line under the label; it is also the accessibility hint. */
  description?: string;
  /** `meta` (default, Hide found) or `body` (the Sync switch). */
  labelVariant?: 'meta' | 'body';
}

// A labelled on/off switch (UI-SPEC "Pile view"): one pressable row at least 44 high with role
// switch and aria-checked, so the state is announced and never only a colour. The label wraps under
// large text scaling; the track keeps its size.
export function SwitchRow({
  label,
  value,
  onChange,
  description,
  labelVariant = 'meta',
}: SwitchRowProps) {
  const { color, size, space } = useTheme();
  const knobTravel = sorting.switchTrackWidth - sorting.switchKnob - 2 * INSET;
  const reducedMotion = useReducedMotion();

  // The knob slides over 150 ms; under reduced motion it jumps.
  const [slide] = useState(() => new Animated.Value(value ? knobTravel : 0));
  useEffect(() => {
    const target = value ? knobTravel : 0;
    if (reducedMotion) {
      slide.setValue(target);
      return;
    }
    Animated.timing(slide, {
      toValue: target,
      duration: SLIDE_MS,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [value, reducedMotion, knobTravel, slide]);

  return (
    <Pressable
      role="switch"
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityState={{ checked: value }}
      aria-label={label}
      accessibilityLabel={label}
      accessibilityHint={description}
      onPress={() => onChange(!value)}
      style={{
        ...WEB_TOUCH,
        minHeight: size.touch,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
      }}
    >
      <View
        style={{
          // With a description the text fills the row and the track sits at the end; without one the
          // track stays next to the label, as in Hide found.
          ...(description ? { flex: 1 } : { flexShrink: 1 }),
          minWidth: 0,
          gap: space.tight,
          paddingVertical: description ? space.s : 0,
        }}
      >
        <AppText
          variant={labelVariant}
          color={labelVariant === 'body' ? 'text' : 'textSoft'}
          style={{ flexShrink: 1 }}
        >
          {label}
        </AppText>
        {description ? (
          <AppText variant="meta" color="textMuted">
            {description}
          </AppText>
        ) : null}
      </View>
      <View
        style={{
          flexShrink: 0,
          width: sorting.switchTrackWidth,
          height: sorting.switchTrackHeight,
          borderRadius: sorting.switchTrackHeight / 2,
          backgroundColor: value ? color.accent : color.borderStrong,
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            left: INSET,
            transform: [{ translateX: slide }],
            width: sorting.switchKnob,
            height: sorting.switchKnob,
            borderRadius: sorting.switchKnob / 2,
            backgroundColor: value ? color.onAccent : color.text,
          }}
        />
      </View>
    </Pressable>
  );
}
