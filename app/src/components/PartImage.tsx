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
  /** The picture area's height; the tile's `sorting.tileImageHeight` when omitted. */
  height?: number;
  /** The part detail modal's picture: the placeholder number is set large (the `title` type). */
  large?: boolean;
}

// The image area of a tile (UI-SPEC PartImage, D-17, D-18). The part's own imgUrl (a same-origin
// `/img/...` path, served by the web image's caching proxy since Phase 4) is drawn over the
// placeholder: the part number, centred, on surfaceRaised. With the dev flag some parts get a
// sample image instead. While it loads, or after a load error, the placeholder shows in place with
// no layout change and no retry loop. Hidden from assistive tech: the tile's meta line already
// carries the part number. In the part detail modal (D-19, UI-SPEC Y11) the same cached image is
// scaled up inside a taller area, and the placeholder number is set large.
export function PartImage({ partNum, colorHex, imgUrl, height, large }: PartImageProps) {
  const { color, radius, space } = useTheme();
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const uri = (devImagesEnabled() ? devImageUri(partNum, colorHex) : null) ?? imgUrl;
  const showImage = uri !== null && state !== 'failed';

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{
        height: height ?? sorting.tileImageHeight,
        borderRadius: radius.small,
        backgroundColor: color.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: space.tight,
        overflow: 'hidden',
      }}
    >
      {state !== 'loaded' ? (
        <AppText
          variant={large ? 'title' : 'number'}
          color="textSoft"
          numberOfLines={1}
          ellipsizeMode="middle"
        >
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
