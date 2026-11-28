import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../../components/AppText';
import { useTheme } from '../../theme/ThemeProvider';

export default function SetsScreen() {
  const { color, space } = useTheme();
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
      <AppText variant="screenTitle">Rummage</AppText>
    </View>
  );
}
