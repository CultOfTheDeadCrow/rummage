import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { noticeCopy } from '../sync/syncStatus';
import { useSyncState } from '../sync/syncStore';
import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';

const ACTION = 'Open Settings';

/**
 * The quiet action-needed line on the Sets screen (UI-SPEC Y7, D-13). Only the two errors the user
 * must act on show here (a clock ahead, a rejected key), only while Sync is on, and it goes away on
 * the next successful sync. Offline never reaches it. No fill, no border, no dismiss control, and not
 * a live region: it is static content, like the install banner.
 */
export function SyncNotice() {
  const { space, size } = useTheme();
  const router = useRouter();
  const { enabled, lastError } = useSyncState();
  const sentence = noticeCopy(lastError);
  if (!enabled || sentence === null) return null;

  return (
    <Pressable
      testID="sync-notice"
      accessibilityRole="button"
      accessibilityLabel={`${sentence} ${ACTION}.`}
      onPress={() => router.navigate('/settings')}
      style={{
        minHeight: size.touch,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
      }}
    >
      <View style={{ alignSelf: 'flex-start', height: 18, justifyContent: 'center' }}>
        <Icon name="alert" size={16} color="textSoft" />
      </View>
      <AppText variant="meta" color="textSoft" style={{ flex: 1, minWidth: 0 }}>
        {`${sentence} `}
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
