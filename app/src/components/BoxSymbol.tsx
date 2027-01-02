import { memo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import type { BoxId } from '../boxes/boxFor';
import { BOX_SYMBOLS } from '../boxes/symbols';
import { useTheme } from '../theme/ThemeProvider';

export interface BoxSymbolProps {
  box: BoxId;
  size: number;
}

// The sticker of a storage box: the dark drawing on a white field in every theme, so it looks exactly
// like the printed one. Hidden from assistive tech: the tile's label and the detail's text name the
// box in words.
export const BoxSymbol = memo(function BoxSymbol({ box, size }: BoxSymbolProps) {
  const { radius, sticker } = useTheme();
  return (
    <View
      testID={`box-symbol-${box}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: radius.small,
        backgroundColor: sticker.light,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <SvgXml xml={BOX_SYMBOLS[box]} width={size - 8} height={size - 8} />
    </View>
  );
});
