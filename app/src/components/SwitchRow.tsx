import { Pressable, View, type ViewStyle } from 'react-native';

import { sorting } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

// Web-only: no text selection and no double-tap zoom on the toggle.
const WEB_TOUCH = { userSelect: 'none', touchAction: 'manipulation' } as unknown as ViewStyle;

const INSET = 3;

export interface SwitchRowProps {
  /** The visible label; it is also the accessible name. */
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

// A labelled on/off switch (UI-SPEC "Pile view"): one pressable row at least 44 high with role
// switch and aria-checked, so the state is announced and never only a colour. The label wraps under
// large text scaling; the track keeps its size.
export function SwitchRow({ label, value, onChange }: SwitchRowProps) {
  const { color, size, space } = useTheme();
  const knobTravel = sorting.switchTrackWidth - sorting.switchKnob - 2 * INSET;

  return (
    <Pressable
      role="switch"
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityState={{ checked: value }}
      aria-label={label}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      style={{
        ...WEB_TOUCH,
        minHeight: size.touch,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
      }}
    >
      <AppText variant="meta" color="textSoft" style={{ flexShrink: 1 }}>
        {label}
      </AppText>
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
        <View
          style={{
            position: 'absolute',
            left: INSET + (value ? knobTravel : 0),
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
