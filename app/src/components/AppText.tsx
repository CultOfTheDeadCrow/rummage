import { Text, type TextProps } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import type { Palette, Theme } from '../theme/tokens';

export interface AppTextProps extends TextProps {
  variant?: keyof Theme['type'];
  color?: keyof Palette;
}

// The one text component: type style from the theme, colour from the theme palette.
export function AppText({ variant = 'body', color = 'text', style, ...rest }: AppTextProps) {
  const theme = useTheme();
  const t = theme.type[variant];
  return (
    <Text
      {...rest}
      style={[
        {
          color: theme.color[color],
          fontFamily: fontFamily(t.family, t.weight),
          fontSize: t.size,
          lineHeight: t.lineHeight,
          ...('letterSpacing' in t ? { letterSpacing: t.letterSpacing } : null),
          ...(variant === 'number' ? { fontVariant: ['tabular-nums' as const] } : null),
        },
        style,
      ]}
    />
  );
}
