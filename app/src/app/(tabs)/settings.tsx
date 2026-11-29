import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTheme } from '../../theme/ThemeProvider';

// Inlined at export time. Shows which build is running, so a new deploy is visible on the
// device (CONTEXT D-07).
const BUILD_ID = process.env.EXPO_PUBLIC_BUILD_ID ?? 'dev';

// The storage benchmark page exists only in spike builds and in development.
const SPIKE_ENABLED = process.env.EXPO_PUBLIC_SPIKE === '1' || __DEV__;

export default function SettingsScreen() {
  const { color, space, radius, size } = useTheme();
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
        {SPIKE_ENABLED ? (
          <>
            <View style={{ height: 1, backgroundColor: color.border }} />
            {/* An installed home-screen app has no address bar, so the spike needs a way in. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Storage spike"
              onPress={() => router.push('/spike')}
              style={[rowStyle, { minHeight: size.touch, alignItems: 'center' }]}
            >
              <AppText variant="body">Storage spike</AppText>
              <Icon name="chevronRight" size={20} color="textMuted" />
            </Pressable>
          </>
        ) : null}
      </View>
      <AppText variant="caption" color="textMuted" style={{ marginTop: space.xl, lineHeight: 18 }}>
        Set and part data from Rebrickable. Rummage isn’t affiliated with or endorsed by any brick
        manufacturer.
      </AppText>
    </View>
  );
}
