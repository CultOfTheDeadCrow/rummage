import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { copyText } from '../sync/clipboard';
import { formatKey } from '../sync/key';
import { getSyncEngine } from '../sync/syncEngine';
import { useSyncState } from '../sync/syncStore';
import { useTheme } from '../theme/ThemeProvider';
import { sync as syncTokens } from '../theme/tokens';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { InviteCodeField } from './InviteCodeField';
import { PrimaryButton } from './PrimaryButton';
import { SwitchRow } from './SwitchRow';
import { SyncKeyBox } from './SyncKeyBox';
import { SyncStatusLine } from './SyncStatusLine';

// Visually hidden but present for assistive tech (the "Key copied" announcement).
const HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  opacity: 0,
} as const;

const DESCRIPTION_ON =
  'Saves your counts under your sync key and shares them with your other devices.';
const DESCRIPTION_OFF = 'Your counts stay on this device until you turn sync on.';

interface KeyRowProps {
  label: string;
  onPress: () => void;
  disabled: boolean;
  /** The label colour while enabled; a disabled row always reads `disabled`. */
  tone?: 'text' | 'danger';
  chevron?: boolean;
}

// One row of the key actions (UI-SPEC Y4): at least 44 high, a button role. Disabled while Sync is
// off, with no press state; the hint under the rows says why.
function KeyRow({ label, onPress, disabled, tone = 'text', chevron = false }: KeyRowProps) {
  const { space, size } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: size.touch,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: space.l,
      }}
    >
      <AppText variant="body" color={disabled ? 'disabled' : tone} style={{ flexShrink: 1 }}>
        {label}
      </AppText>
      {chevron ? (
        <Icon name="chevronRight" size={20} color={disabled ? 'disabled' : 'textMuted'} />
      ) : null}
    </Pressable>
  );
}

/**
 * The "Sync & backup" card of Settings (UI-SPEC Y1): the Sync switch, the status line with Sync now,
 * and the sync key block. Plan 06-13 adds the QR code and the two key rows.
 */
export function SyncCard() {
  const { color, space, radius } = useTheme();
  const router = useRouter();
  const sync = useSyncState();
  // What the switch shows. After a failed save the on-screen value stays for the session (Y4).
  const [shown, setShown] = useState<boolean | null>(null);
  // Copy key: `Copied` for sync.copiedMs, or the copy-by-hand line after a failure.
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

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

  // Called straight from the press, so the clipboard fallback still runs inside the gesture.
  const onCopy = () => {
    if (!sync.key) return;
    copyText(formatKey(sync.key)).then(
      () => {
        setCopyFailed(false);
        setCopied(true);
        if (copiedTimer.current) clearTimeout(copiedTimer.current);
        copiedTimer.current = setTimeout(() => setCopied(false), syncTokens.copiedMs);
      },
      () => {
        setCopied(false);
        setCopyFailed(true);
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
      {enabled && sync.lastError === 'invite-required' ? (
        <InviteCodeField
          initial={sync.inviteCode}
          rejected={sync.inviteCode !== null}
          onSave={(code) => getSyncEngine().setInviteCode(code)}
        />
      ) : null}
      <View style={divider} />
      <View style={{ gap: space.l }}>
        <View style={{ gap: space.xs }}>
          <AppText variant="meta" color="textMuted">
            Your sync key
          </AppText>
          {sync.key ? (
            <SyncKeyBox keyText={sync.key} />
          ) : (
            <AppText variant="body" color="textMuted">
              {sync.keyFailed
                ? "Couldn't create a sync key on this device. Sync stays off until one exists."
                : 'Creating your sync key…'}
            </AppText>
          )}
        </View>
        {/* Two equal buttons wrap under each other at large text; plan 06-13 adds Show QR code. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 140 }}>
            <PrimaryButton
              label={copied ? 'Copied' : 'Copy key'}
              accessibilityLabel="Copy key"
              disabled={!sync.key}
              onPress={onCopy}
            />
          </View>
        </View>
        <AppText accessibilityLiveRegion="polite" style={HIDDEN}>
          {copied ? 'Key copied' : ''}
        </AppText>
        {copyFailed ? (
          <AppText variant="meta" color="danger" role="alert" accessibilityLiveRegion="assertive">
            {"Couldn't copy the key. Select the text above and copy it by hand."}
          </AppText>
        ) : null}
        <AppText variant="meta" color="textMuted">
          {
            "Anyone with this key can see and change your progress. Save it in your password manager: without it, your progress can't be restored."
          }
        </AppText>
      </View>
      <View style={divider} />
      <View>
        <KeyRow
          label="Use an existing sync key"
          chevron
          disabled={!enabled}
          onPress={() => router.push('/sync-key')}
        />
      </View>
    </View>
  );
}
