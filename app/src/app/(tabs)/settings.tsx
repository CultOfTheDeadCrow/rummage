import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../theme/ThemeProvider';

// Inlined at export time. Shows which build is running, so a new deploy is visible on the
// device (CONTEXT D-07).
const BUILD_ID = process.env.EXPO_PUBLIC_BUILD_ID ?? 'dev';

export default function SettingsScreen() {
  const { color, type, space, radius } = useTheme();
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
      <Text
        style={{
          color: color.text,
          fontSize: type.screenTitle.size,
          fontWeight: String(type.screenTitle.weight) as '700',
          letterSpacing: type.screenTitle.letterSpacing,
        }}
      >
        Settings
      </Text>
      <View
        style={{
          backgroundColor: color.surface,
          borderRadius: radius.card,
          paddingHorizontal: space.xxl,
          marginTop: space.section,
        }}
      >
        <View style={rowStyle}>
          <Text style={{ color: color.text, fontSize: type.body.size }}>Build</Text>
          <Text style={{ color: color.textMuted, fontSize: type.body.size }}>{BUILD_ID}</Text>
        </View>
        <View style={{ height: 1, backgroundColor: color.border }} />
        <View style={rowStyle}>
          <Text style={{ color: color.text, fontSize: type.body.size }}>Set data</Text>
          <Text style={{ color: color.textMuted, fontSize: type.body.size }}>Rebrickable</Text>
        </View>
      </View>
    </View>
  );
}
