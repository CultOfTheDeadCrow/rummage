import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { qrMatrix } from '../sync/qr';
import { useTheme } from '../theme/ThemeProvider';
import { sync } from '../theme/tokens';
import { AppText } from './AppText';

const LABEL = 'QR code of your sync key. The key is also shown as text above.';
const CAPTION =
  "Point your other device's camera at this code, copy the text it reads, then paste it into Rummage. Anyone who can see this code can read your key.";
const FAILURE = "Couldn't draw the QR code. Copy the key text instead.";

/** The drawing: one path with a `M x y h1 v1 h-1 z` per dark module, shifted by the quiet zone. */
function drawing(keyText: string): { path: string; modules: number } | null {
  try {
    const matrix = qrMatrix(keyText);
    const quiet = sync.qrQuietModules;
    let path = '';
    matrix.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
      }),
    );
    return { path, modules: matrix.length + 2 * quiet };
  } catch {
    return null;
  }
}

export interface QrCodeProps {
  /** The cleaned 26-character key. It is encoded as it is and never put in a label. */
  keyText: string;
}

/**
 * The key as a QR code another device's camera can read (UI-SPEC Y3, D-01): dark modules on a white
 * field with a quiet zone, drawn as one SVG path so a few hundred modules are not a few hundred
 * views. There is no scanner in the app: the other device's camera reads the code and copies the
 * text. The tile has an accessible label that does not speak the key. If the matrix cannot be built,
 * a line says so and the key text and Copy key still work.
 */
export function QrCode({ keyText }: QrCodeProps) {
  const { space, radius, qr } = useTheme();
  const drawn = useMemo(() => drawing(keyText), [keyText]);

  if (drawn === null) {
    return (
      <AppText variant="meta" color="textMuted" role="alert" testID="qr-failure">
        {FAILURE}
      </AppText>
    );
  }

  return (
    <View style={{ alignItems: 'center', gap: space.l }}>
      <View
        testID="qr-tile"
        role="img"
        aria-label={LABEL}
        accessible
        accessibilityLabel={LABEL}
        style={{
          width: sync.qrSize,
          height: sync.qrSize,
          borderRadius: radius.small,
          overflow: 'hidden',
          backgroundColor: qr.light,
        }}
      >
        <Svg
          width={sync.qrSize}
          height={sync.qrSize}
          viewBox={`0 0 ${drawn.modules} ${drawn.modules}`}
          aria-hidden
        >
          <Rect width={drawn.modules} height={drawn.modules} fill={qr.light} />
          <Path d={drawn.path} fill={qr.dark} />
        </Svg>
      </View>
      <AppText variant="meta" color="textMuted" style={{ textAlign: 'center' }}>
        {CAPTION}
      </AppText>
    </View>
  );
}
