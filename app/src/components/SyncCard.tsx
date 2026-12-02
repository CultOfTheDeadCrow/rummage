import { useState } from 'react';
import { View } from 'react-native';

import { formatKey } from '../sync/key';
import { getSyncEngine } from '../sync/syncEngine';
import { useSyncState } from '../sync/syncStore';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { PrimaryButton } from './PrimaryButton';
import { SwitchRow } from './SwitchRow';
import { SyncStatusLine } from './SyncStatusLine';

const DESCRIPTION_ON =
  'Saves your counts under your sync key and shares them with your other devices.';
const DESCRIPTION_OFF = 'Your counts stay on this device until you turn sync on.';

/**
 * The "Sync & backup" card of Settings (UI-SPEC Y1): the Sync switch, the status line with Sync now,
 * and the sync key block. Plan 06-13 adds the QR code and the two key rows.
 */
export function SyncCard() {
  const { color, space, radius } = useTheme();
  const sync = useSyncState();
  // What the switch shows. After a failed save the on-screen value stays for the session (Y4).
  const [shown, setShown] = useState<boolean | null>(null);

  // The stored switch value loads with the sync state, so it is never shown in a guessed state.
  if (!sync.loaded) return null;
  const enabled = shown ?? sync.enabled;

  const onChange = (value: boolean) => {
    setShown(value);
    getSyncEngine()
      .setEnabled(value)
      .then(
        () => setShown(null),
        (e: unknown) => {
          console.warn('Could not store the Sync switch:', e instanceof Error ? e.name : 'error');
        },
      );
  };

  const divider = {
    height: 1,
    backgroundColor: color.border,
    marginHorizontal: -space.xxl,
  } as const;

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
      <SwitchRow
        label="Sync"
        labelVariant="body"
        description={enabled ? DESCRIPTION_ON : DESCRIPTION_OFF}
        value={enabled}
        onChange={onChange}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.l }}>
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0 }}>
          <SyncStatusLine enabled={enabled} />
        </View>
        {enabled ? (
          <PrimaryButton
            label="Sync now"
            variant="secondary"
            disabled={sync.running}
            busy={sync.running}
            onPress={() => void getSyncEngine().sync('manual')}
          />
        ) : null}
      </View>
      <View style={divider} />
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
    </View>
  );
}
