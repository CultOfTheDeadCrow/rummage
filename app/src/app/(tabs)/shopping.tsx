import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../theme/ThemeProvider';

export default function ShoppingScreen() {
  const { color, type, space } = useTheme();
  const insets = useSafeAreaInsets();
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
        Shopping list
      </Text>
      <Text style={{ color: color.textMuted, fontSize: type.bodySmall.size, marginTop: space.l }}>
        Missing parts from your sets will show up here.
      </Text>
    </View>
  );
}
