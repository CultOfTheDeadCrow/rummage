import { View } from 'react-native';

import { AppText } from '../../components/AppText';
import { useScreenTopPadding } from '../../theme/screenTop';
import { useTheme } from '../../theme/ThemeProvider';

export default function ShoppingScreen() {
  const { color, space } = useTheme();
  const topPadding = useScreenTopPadding('tab');
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: color.bg,
        paddingHorizontal: space.screenX,
        paddingTop: topPadding,
      }}
    >
      <AppText variant="screenTitle">Shopping list</AppText>
      <AppText variant="bodySmall" color="textMuted" style={{ marginTop: space.l }}>
        Missing parts from your sets will show up here.
      </AppText>
    </View>
  );
}
