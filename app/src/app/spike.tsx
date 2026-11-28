import { View } from 'react-native';

import { AppText } from '../components/AppText';
import SpikeScreen from '../spike/SpikeScreen';
import { useTheme } from '../theme/ThemeProvider';

// The storage benchmark is a measurement tool for phase 2, not a screen of the app. It is part of
// the build only when EXPO_PUBLIC_SPIKE=1 (or in development), so a normal export serves a note.
const SPIKE_ENABLED = process.env.EXPO_PUBLIC_SPIKE === '1' || __DEV__;

export default function SpikeRoute() {
  const { color, space } = useTheme();
  if (SPIKE_ENABLED) return <SpikeScreen />;
  return (
    <View style={{ flex: 1, backgroundColor: color.bg, padding: space.screenX, paddingTop: 80 }}>
      <AppText variant="body">The storage benchmark is not part of this build.</AppText>
    </View>
  );
}
