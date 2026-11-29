import { useState } from 'react';
import { Image, View } from 'react-native';

import { devImagesEnabled, devImageUri } from '../sorting/devImages';
import { useTheme } from '../theme/ThemeProvider';
import { sorting } from '../theme/tokens';
import { AppText } from './AppText';

export interface PartImageProps {
  partNum: string;
  /** Six hex digits, no '#'. */
  colorHex: string;
  imgUrl: string | null;
}

// The image area of a tile (UI-SPEC PartImage, D-17, D-18). In this phase production always shows
// the placeholder: the part number, centred, on surfaceRaised. With the dev flag a sample image or
// the part's own imgUrl is drawn over it; while it loads, or after a load error, the placeholder
// shows in place with no layout change and no retry loop. Hidden from assistive tech: the tile's
// meta line already carries the part number.
export function PartImage({ partNum, colorHex, imgUrl }: PartImageProps) {
  const { color, radius, space } = useTheme();
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const uri = devImagesEnabled() ? (devImageUri(partNum, colorHex) ?? imgUrl) : null;
  const showImage = uri !== null && state !== 'failed';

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
        overflow: 'hidden',
      }}
    >
      {state !== 'loaded' ? (
        <AppText variant="number" color="textSoft" numberOfLines={1} ellipsizeMode="middle">
          {partNum}
        </AppText>
      ) : null}
      {showImage ? (
        <Image
          testID="part-image"
          source={{ uri }}
          resizeMode="contain"
          onLoad={() => setState('loaded')}
          onError={() => setState('failed')}
          style={{
            position: 'absolute',
            top: space.tight,
            right: space.tight,
            bottom: space.tight,
            left: space.tight,
          }}
        />
      ) : null}
    </View>
  );
}
