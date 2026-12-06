import type { ComponentRef, Ref } from 'react';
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
  /** Work is running for this button: exposes aria-busy (use with `disabled`). */
  busy?: boolean;
  /**
   * `secondary` is outlined with no accent anywhere (UI-SPEC Component Inventory). `destructive` is
   * outlined in the danger colour with a danger label: the words always say what it does, the colour
   * only accompanies them.
   */
  variant?: 'primary' | 'secondary' | 'destructive';
  /** A button that shows or hides something (Show QR code): exposes aria-expanded. */
  expanded?: boolean;
  /** Defaults to the label; give it when the visible label is a bare verb ("Undo"). */
  accessibilityLabel?: string;
  /** The Pressable, so focus can be moved to the button (the confirm dialog opens on Cancel). */
  buttonRef?: Ref<ComponentRef<typeof Pressable>>;
}

// The one accent-filled button (DESIGN.md): accent background, onAccent text, 44 px minimum height.
// Disabled falls back to surfaceRaised with the disabled text colour. The secondary variant has the
// same size and radius with a transparent fill, a 1 px borderStrong border and a `text` label.
export function PrimaryButton({
  label,
  icon,
  onPress,
  disabled = false,
  busy = false,
  variant = 'primary',
  expanded,
  accessibilityLabel,
  buttonRef,
}: PrimaryButtonProps) {
  const { color, radius, space, size } = useTheme();
  const secondary = variant === 'secondary';
  const destructive = variant === 'destructive';
  const textColor = disabled
    ? 'disabled'
    : destructive
      ? 'danger'
      : secondary
        ? 'text'
        : 'onAccent';

  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, busy, ...(expanded === undefined ? null : { expanded }) }}
      aria-expanded={expanded}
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
        ...(destructive
          ? {
              backgroundColor: 'transparent',
              borderWidth: 1,
              borderColor: disabled ? color.disabled : color.danger,
            }
          : secondary
            ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: color.borderStrong }
            : { backgroundColor: disabled ? color.surfaceRaised : color.accent }),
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
