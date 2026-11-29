import { View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { sorting } from '../theme/tokens';
import { AppText } from './AppText';

export interface PartImageProps {
  partNum: string;
  /** Six hex digits, no '#'. */
  colorHex: string;
  imgUrl: string | null;
}

// The image area of a tile. Stub: the placeholder only; the image paths follow their tests.
export function PartImage({ partNum }: PartImageProps) {
  const { color, radius, space } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{
        height: sorting.tileImageHeight,
        borderRadius: radius.small,
        backgroundColor: color.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: space.tight,
      }}
    >
      <AppText variant="number" color="textSoft" numberOfLines={1} ellipsizeMode="middle">
        {partNum}
      </AppText>
    </View>
  );
}
