import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { percentFound } from '../format';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

export interface ProgressRingProps {
  found: number;
  required: number;
  /** 64 on the set card, 48 in the sorting header, 44 on a pile chip (DESIGN.md). */
  size?: number;
}

// Stroke widths from DESIGN.md "ProgressRing": 6 at 64, 5 at 48 and 44.
function strokeFor(size: number): number {
  return size >= 64 ? 6 : 5;
}

// Two circles with strokeDasharray (works on web and native). The percentage is always written
// out as text and the wrapper carries a spoken label, so progress is never shown by colour alone.
export function ProgressRing({ found, required, size = 64 }: ProgressRingProps) {
  const { color } = useTheme();
  const percent = percentFound(found, required);
  const complete = required > 0 && found >= required;

  const stroke = strokeFor(size);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const centre = size / 2;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${percent} percent found`}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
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
        {percent > 0 ? (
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
      <AppText variant="number" style={{ fontSize: size >= 64 ? 16 : 14 }}>
        {`${percent}%`}
      </AppText>
    </View>
  );
}
