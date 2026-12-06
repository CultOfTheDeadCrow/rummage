import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

const QUESTION = 'Using Rummage on another device? ';
const ACTION = 'Enter your sync key';

/**
 * The key offer under the empty Sets list (UI-SPEC Y7, D-04): one quiet pressable row that opens the
 * in-app key entry screen. The screen decides when to show it (zero sets, Sync on, everything loaded).
 */
export function KeyOffer() {
  const { size } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      testID="key-offer"
      accessibilityRole="button"
      accessibilityLabel={`${QUESTION}${ACTION}`}
      onPress={() => router.push('/sync-key')}
      style={{ minHeight: size.touch, justifyContent: 'center' }}
    >
      <AppText variant="meta" color="textMuted">
        {QUESTION}
        <AppText
          variant="meta"
          color="text"
          style={{ fontFamily: fontFamily('body', 600), textDecorationLine: 'underline' }}
        >
          {ACTION}
        </AppText>
      </AppText>
    </Pressable>
  );
}
