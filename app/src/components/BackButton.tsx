import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';

// Screens whose header holds a Back or Cancel control sit 54 px from the top (DESIGN.md "Layout
// rules"); used as `Math.max(HEADER_TOP, insets.top + space.l)`.
export const HEADER_TOP = 54;

// The Back control of the stack screens (set placeholder, spike). It always works: with history it
// goes back, on a deep link with no history it lands on the Sets tab.
export function BackButton() {
  const { space, size } = useTheme();
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={back}
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.tight,
        minHeight: size.touch,
        minWidth: size.touch,
      }}
    >
      <Icon name="back" size={20} />
      <AppText variant="body" style={{ fontFamily: fontFamily('body', 600) }}>
        Back
      </AppText>
    </Pressable>
  );
}
