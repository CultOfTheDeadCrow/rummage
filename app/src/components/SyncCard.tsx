import { View } from 'react-native';

import { relativeTime } from '../sorting/history';
import { formatKey } from '../sync/key';
import { useSyncState } from '../sync/syncStore';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

/** "Synced just now", "Synced 2 min ago": the time with its first letter lower-cased (UI-SPEC Y1). */
export function syncedText(atIso: string, now: Date): string {
  const time = relativeTime(atIso, now);
  return `Synced ${time.charAt(0).toLowerCase()}${time.slice(1)}`;
}

/**
 * The "Sync & backup" card of Settings, minimal for now: the sync key (always visible, D-03) and the
 * last sync status in words. Plan 06-09 adds the switch, Copy, the QR code and the key rows.
 */
export function SyncCard() {
  const { color, space, radius } = useTheme();
  const sync = useSyncState();
  const synced = sync.lastSyncedAt !== null;

  return (
    <View
      testID="sync-card"
      style={{
        backgroundColor: color.surface,
        borderRadius: radius.card,
        padding: space.xxl,
        gap: space.l,
      }}
    >
      <AppText variant="cardTitle" accessibilityRole="header">
        Sync & backup
      </AppText>
      <View style={{ gap: space.tight }}>
        <AppText variant="meta" color="textMuted">
          Your sync key
        </AppText>
        {sync.key ? (
          <AppText variant="body" selectable testID="sync-key">
            {formatKey(sync.key)}
          </AppText>
        ) : (
          <AppText variant="body" color="textMuted">
            Creating your sync key…
          </AppText>
        )}
      </View>
      <AppText
        variant="body"
        color={synced ? 'success' : 'textMuted'}
        testID="sync-status"
        accessibilityLiveRegion="polite"
      >
        {synced ? syncedText(sync.lastSyncedAt as string, new Date()) : 'Not synced yet'}
      </AppText>
    </View>
  );
}
