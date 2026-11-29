import { memo } from 'react';
import { Pressable, View } from 'react-native';

import { formatCount } from '../format';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';

export interface StepperProps {
  found: number;
  required: number;
  partName: string;
  colorName: string;
  onMinus: () => void;
  onPlus: () => void;
  /** The count button: fill the part to `required` (D-03). Never a reset. */
  onFill: () => void;
}

// The part tile's counter (DESIGN.md "Stepper", UI-SPEC): a - button, the count (one tap fills the
// part) and a + button, each at least 44 px. The labels are the UI-SPEC copy. react-native-web
// drops several RN accessibility props, so role, aria-label and aria-disabled are set next to them
// (RESEARCH Pitfall 1).
export const Stepper = memo(function Stepper({
  found,
  required,
  partName,
  colorName,
  onMinus,
  onPlus,
  onFill,
}: StepperProps) {
  const { color, radius, space, size } = useTheme();
  const complete = found >= required;
  const minusDisabled = found <= 0;
  const subject = `${partName}, ${colorName}`;

  const minusLabel = `One fewer ${subject} found`;
  const plusLabel = `Found one more ${subject}`;
  const countLabel = complete
    ? `${subject}, all ${formatCount(required)} found`
    : `Mark all ${formatCount(required)} ${subject} found`;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, height: size.touch }}>
      <Pressable
        role="button"
        accessibilityRole="button"
        aria-label={minusLabel}
        accessibilityLabel={minusLabel}
        aria-disabled={minusDisabled}
        accessibilityState={{ disabled: minusDisabled }}
        disabled={minusDisabled}
        onPress={onMinus}
        style={({ pressed }) => ({
          width: size.touch,
          height: size.touch,
          minWidth: size.touch,
          minHeight: size.touch,
          borderRadius: radius.control,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed && !minusDisabled ? color.border : color.surfaceRaised,
        })}
      >
        <Icon
          name="minus"
          size={18}
          strokeWidth={2.5}
          color={minusDisabled ? 'disabled' : 'text'}
        />
      </Pressable>

      <Pressable
        role="button"
        accessibilityRole="button"
        aria-label={countLabel}
        accessibilityLabel={countLabel}
        aria-disabled={complete}
        accessibilityState={{ disabled: complete }}
        disabled={complete}
        onPress={onFill}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: size.touch,
          height: size.touch,
          minHeight: size.touch,
          borderRadius: radius.control,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed && !complete ? color.surfaceRaised : 'transparent',
        })}
      >
        <AppText variant="number" numberOfLines={1}>
          {`${formatCount(found)} / ${formatCount(required)}`}
        </AppText>
        <AppText
          variant="micro"
          color={complete ? 'success' : 'accent'}
          numberOfLines={1}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {complete ? 'All found' : `${formatCount(required - found)} to find`}
        </AppText>
      </Pressable>

      <Pressable
        role="button"
        accessibilityRole="button"
        aria-label={plusLabel}
        accessibilityLabel={plusLabel}
        aria-disabled={complete}
        accessibilityState={{ disabled: complete }}
        disabled={complete}
        onPress={onPlus}
        style={({ pressed }) => ({
          width: size.touch,
          height: size.touch,
          minWidth: size.touch,
          minHeight: size.touch,
          borderRadius: radius.control,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: complete ? color.surfaceRaised : color.accent,
          // Momentary press feedback on a filled button (UI-SPEC), never a state signal.
          opacity: pressed && !complete ? 0.85 : 1,
        })}
      >
        <Icon name="plus" size={18} strokeWidth={2.5} color={complete ? 'disabled' : 'onAccent'} />
      </Pressable>
    </View>
  );
});
