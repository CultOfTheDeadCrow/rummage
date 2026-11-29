import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';

// Screens whose header holds a Back or Cancel control sit 54 px from the top (DESIGN.md "Layout
// rules"); used as `Math.max(HEADER_TOP, insets.top + space.l)`.
export const HEADER_TOP = 54;

export interface BackButtonProps {
  /**
   * The icon-only Back of the sorting header (UI-SPEC Deviation 3): a chevron in a 44 x 44 target,
   * pulled left so the chevron lines up with the screen edge, labelled "Back to sets".
   */
  compact?: boolean;
}

// The Back control of the stack screens (set screen, spike). It always works: with history it
// goes back, on a deep link with no history it lands on the Sets tab.
export function BackButton({ compact = false }: BackButtonProps) {
  const { space, size } = useTheme();
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (compact) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to sets"
        onPress={back}
        style={{
          width: size.touch,
          height: size.touch,
          marginLeft: -space.m,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="back" size={22} />
      </Pressable>
    );
  }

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
