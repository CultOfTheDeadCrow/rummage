import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { BackButton } from '../components/BackButton';
import SpikeScreen from '../spike/SpikeScreen';
import { useScreenTopPadding } from '../theme/screenTop';
import { useTheme } from '../theme/ThemeProvider';
import { layout } from '../theme/tokens';

// The storage benchmark is a measurement tool for phase 2, not a screen of the app. It is part of
// the build only when EXPO_PUBLIC_SPIKE=1 (or in development), so a normal export serves a note.
const SPIKE_ENABLED = process.env.EXPO_PUBLIC_SPIKE === '1' || __DEV__;

export default function SpikeRoute() {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
  const topPadding = useScreenTopPadding('header');
  if (SPIKE_ENABLED) return <SpikeScreen />;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: color.bg,
        paddingHorizontal: space.screenX,
        paddingTop: topPadding,
        paddingBottom: insets.bottom,
      }}
    >
      <View
        style={{
          width: '100%',
          maxWidth: layout.contentMax,
          alignSelf: 'center',
          gap: space.xxl,
        }}
      >
        <BackButton />
        <AppText variant="body">The storage benchmark is not part of this build.</AppText>
      </View>
    </View>
  );
}
