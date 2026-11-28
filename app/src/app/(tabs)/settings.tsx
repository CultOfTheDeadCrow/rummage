import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../../components/AppText';
import { useTheme } from '../../theme/ThemeProvider';

// Inlined at export time. Shows which build is running, so a new deploy is visible on the
// device (CONTEXT D-07).
const BUILD_ID = process.env.EXPO_PUBLIC_BUILD_ID ?? 'dev';

export default function SettingsScreen() {
  const { color, space, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const rowStyle = {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space.xl,
  } as const;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: color.bg,
        paddingHorizontal: space.screenX,
        paddingTop: Math.max(space.screenTop, insets.top + space.l),
      }}
    >
      <AppText variant="screenTitle">Settings</AppText>
      <View
        style={{
          backgroundColor: color.surface,
          borderRadius: radius.card,
          paddingHorizontal: space.xxl,
          marginTop: space.section,
        }}
      >
        <View style={rowStyle}>
          <AppText variant="body">Build</AppText>
          <AppText variant="body" color="textMuted">
            {BUILD_ID}
          </AppText>
        </View>
        <View style={{ height: 1, backgroundColor: color.border }} />
        <View style={rowStyle}>
          <AppText variant="body">Set data</AppText>
          <AppText variant="body" color="textMuted">
            Rebrickable
          </AppText>
        </View>
      </View>
    </View>
  );
}
