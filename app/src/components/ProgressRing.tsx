import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { percentFound } from '../format';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';

export interface ProgressRingProps {
  found: number;
  required: number;
  /** 64 on the set card, 48 in the sorting header, 44 on a pile chip (DESIGN.md). */
  size?: number;
  /**
   * Draws the ring only: no progressbar role, no label, hidden from assistive tech. For a ring
   * inside something that carries the spoken label itself (the pile chip).
   */
  decorative?: boolean;
  /**
   * For a set whose data has not arrived (Y8): the empty track only, no percentage text and no
   * progressbar value, hidden from assistive tech (the card speaks for it). Never reads as 0%.
   */
  pending?: boolean;
  /** Centre content in place of the percentage (the pile chip puts its swatch here). */
  children?: ReactNode;
}

// Stroke widths from DESIGN.md "ProgressRing": 6 at 64, 5 at 48 and 44.
function strokeFor(size: number): number {
  return size >= 64 ? 6 : 5;
}

// Two circles with strokeDasharray (works on web and native). The percentage is always written
// out as text (or a check at 100% on the 64 px ring, UI-SPEC Deviation 4) and the wrapper carries a
// spoken label, so progress is never shown by colour alone. react-native-web drops the React Native
// accessibilityValue, so the aria value props are set explicitly for the DOM.
export function ProgressRing({
  found,
  required,
  size = 64,
  decorative = false,
  pending = false,
  children,
}: ProgressRingProps) {
  const { color } = useTheme();
  const percent = percentFound(found, required);
  const complete = required > 0 && found >= required;

  const stroke = strokeFor(size);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const centre = size / 2;

  const showCheck = !pending && complete && size >= 64 && children === undefined;

  const accessibility =
    decorative || pending
      ? ({
          accessible: false,
          accessibilityElementsHidden: true,
          importantForAccessibility: 'no-hide-descendants',
          'aria-hidden': true,
        } as const)
      : ({
          accessible: true,
          accessibilityRole: 'progressbar',
          accessibilityLabel: `${percent} percent found`,
          accessibilityValue: { min: 0, max: 100, now: percent },
          role: 'progressbar',
          'aria-label': `${percent} percent found`,
          'aria-valuenow': percent,
          'aria-valuemin': 0,
          'aria-valuemax': 100,
        } as const);

  return (
    <View
      {...accessibility}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle
          testID="ring-track"
          cx={centre}
          cy={centre}
          r={radius}
          stroke={color.border}
          strokeWidth={stroke}
          fill="none"
        />
        {/* A zero-length dash with a round cap still paints a dot, so 0% draws the track only. */}
        {!pending && percent > 0 ? (
          <Circle
            testID="ring-fill"
            cx={centre}
            cy={centre}
            r={radius}
            stroke={complete ? color.success : color.accent}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={[(circumference * percent) / 100, circumference]}
            rotation={-90}
            origin={`${centre}, ${centre}`}
            fill="none"
          />
        ) : null}
      </Svg>
      {pending ? null : children !== undefined ? (
        children
      ) : showCheck ? (
        <View testID="ring-check">
          <Icon name="check" size={22} color="success" />
        </View>
      ) : (
        <AppText
          variant={size >= 64 ? 'ringValue' : 'ringValueSmall'}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {`${percent}%`}
        </AppText>
      )}
    </View>
  );
}
