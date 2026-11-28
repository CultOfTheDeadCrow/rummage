import { Pressable } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export interface PrimaryButtonProps {
  label: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
}

// The one accent-filled button (DESIGN.md): accent background, onAccent text, 44 px minimum height.
// Disabled falls back to surfaceRaised with the disabled text colour.
export function PrimaryButton({ label, icon, onPress, disabled = false }: PrimaryButtonProps) {
  const { color, radius, space, size } = useTheme();
  const textColor = disabled ? 'disabled' : 'onAccent';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.xs,
        minHeight: size.touch,
        paddingHorizontal: space.xl,
        borderRadius: radius.control,
        backgroundColor: disabled ? color.surfaceRaised : color.accent,
        // Momentary press feedback, the one place opacity is allowed (UI-SPEC).
        opacity: pressed && !disabled ? 0.85 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={16} strokeWidth={2.5} color={textColor} /> : null}
      <AppText variant="body" color={textColor} style={{ fontFamily: fontFamily('body', 600) }}>
        {label}
      </AppText>
    </Pressable>
  );
}
