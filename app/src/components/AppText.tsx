import type { ComponentRef, Ref } from 'react';
import { Text, type TextProps } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import type { Palette, Theme } from '../theme/tokens';

export interface AppTextProps extends TextProps {
  variant?: keyof Theme['type'];
  color?: keyof Palette;
  /** React 19 passes `ref` as an ordinary prop; it reaches the Text (used to move focus to a heading). */
  ref?: Ref<ComponentRef<typeof Text>>;
  /** Web only (react-native-web forwards it): -1 makes a heading focusable from code, not from Tab. */
  tabIndex?: 0 | -1;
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
