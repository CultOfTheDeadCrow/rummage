import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { statusLine, type StatusKind } from '../sync/syncStatus';
import { useSyncState } from '../sync/syncStore';
import { useTheme } from '../theme/ThemeProvider';
import { sync as syncTokens, type Palette } from '../theme/tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

const MINUTE_MS = 60_000;

const ICON: Record<StatusKind, { name: IconName; color: keyof Palette } | null> = {
  syncing: { name: 'refresh', color: 'textSoft' },
  synced: { name: 'check', color: 'success' },
  never: null,
  off: { name: 'cloudOff', color: 'textMuted' },
  error: { name: 'alert', color: 'danger' },
};

const TEXT_COLOR: Record<StatusKind, keyof Palette> = {
  syncing: 'textSoft',
  synced: 'success',
  never: 'textMuted',
  off: 'textMuted',
  error: 'danger',
};

// Visually hidden but present for assistive tech: the announcer below is the only live region.
const HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  opacity: 0,
} as const;

export interface SyncStatusLineProps {
  /** The Sync switch as shown on screen (it can differ from the store after a failed save). */
  enabled: boolean;
}

/**
 * The sync status in words with a decorative icon (UI-SPEC Y1). The words re-render every minute so
 * "2 min ago" stays true, but the polite announcement is a separate hidden region that changes only
 * when the status kind changes or a sync completes, so the minute refresh is never read out.
 * "Syncing…" appears only after sync.syncingDelayMs, so a fast sync never flickers.
 */
export function SyncStatusLine({ enabled }: SyncStatusLineProps) {
  const { space } = useTheme();
  const state = useSyncState();
  const [, setTick] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), MINUTE_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!state.running) return;
    const id = setTimeout(() => setSlow(true), syncTokens.syncingDelayMs);
    return () => {
      clearTimeout(id);
      setSlow(false);
    };
  }, [state.running]);

  const line = statusLine(
    {
      enabled,
      running: state.running && slow,
      lastSyncedAt: state.lastSyncedAt,
      lastError: state.lastError,
      offlineNow: state.offlineNow,
    },
    new Date(),
  );

  // The announcement follows the kind, the last completed sync and the error text, not the clock.
  const announceKey = `${line.kind}|${state.lastSyncedAt ?? ''}|${line.kind === 'error' ? line.text : ''}`;
  const [announced, setAnnounced] = useState({ key: announceKey, text: '' });
  if (announced.key !== announceKey) {
    setAnnounced({ key: announceKey, text: [line.text, line.sub].filter(Boolean).join(' ') });
  }

  const icon = ICON[line.kind];
  return (
    <View style={{ gap: space.tight }}>
      {line.text ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.xs }}>
          {icon ? (
            <View style={{ height: 21, justifyContent: 'center' }}>
              <Icon name={icon.name} size={16} color={icon.color} />
            </View>
          ) : null}
          <AppText
            variant="body"
            color={TEXT_COLOR[line.kind]}
            testID="sync-status"
            style={{ flex: 1, minWidth: 0 }}
          >
            {line.text}
          </AppText>
        </View>
      ) : null}
      {line.sub ? (
        <AppText variant="meta" color="textMuted" testID="sync-status-sub">
          {line.sub}
        </AppText>
      ) : null}
      <AppText accessibilityLiveRegion="polite" testID="sync-announce" style={HIDDEN}>
        {announced.text}
      </AppText>
    </View>
  );
}
