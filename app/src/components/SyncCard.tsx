import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, View } from 'react-native';

import { copyText } from '../sync/clipboard';
import { formatKey } from '../sync/key';
import { generateNewKey } from '../sync/keyFlows';
import { getSyncEngine } from '../sync/syncEngine';
import { useSyncState } from '../sync/syncStore';
import { subscribeSyncTriggers } from '../sync/triggers';
import { useRepositories } from '../data/RepositoriesProvider';
import { useTheme } from '../theme/ThemeProvider';
import { sync as syncTokens } from '../theme/tokens';
import { AppText } from './AppText';
import { ConfirmDialog } from './ConfirmDialog';
import { focusNodeWhenReady } from './focusNode';
import { Icon } from './Icon';
import { InviteCodeField } from './InviteCodeField';
import { PrimaryButton } from './PrimaryButton';
import { QrCode } from './QrCode';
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
  /** The Pressable, so focus can return to it when a dialog it opened closes. */
  buttonRef?: Ref<ComponentRef<typeof Pressable>>;
}

// One row of the key actions (UI-SPEC Y4): at least 44 high, a button role. Disabled while Sync is
// off, with no press state; the hint under the rows says why.
function KeyRow({
  label,
  onPress,
  disabled,
  tone = 'text',
  chevron = false,
  buttonRef,
}: KeyRowProps) {
  const { space, size } = useTheme();
  return (
    <Pressable
      ref={buttonRef}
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
 * Copy key feedback shared by the card and the new-key dialog: `Copied` for sync.copiedMs, or the
 * copy-by-hand line after a failure. `copy` is called straight from the press, so the clipboard
 * fallback still runs inside the gesture.
 */
function useCopyKey(keyText: string | null) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = () => {
    if (!keyText) return;
    copyText(formatKey(keyText)).then(
      () => {
        setFailed(false);
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), syncTokens.copiedMs);
      },
      () => {
        setCopied(false);
        setFailed(true);
      },
    );
  };
  return { copied, failed, copy };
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
  const repositories = useRepositories();
  const { copied, failed: copyFailed, copy: onCopy } = useCopyKey(sync.key);
  // The new-key dialog (D-08, D-09): open, running and the failure line.
  const [dialogOpen, setDialogOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const generateRow = useRef<ComponentRef<typeof Pressable>>(null);
  // The QR code (D-02): hidden by default, never stored, and hidden again when Settings loses focus
  // or the app goes to the background, so it is not left on a screen someone else can see.
  const [qrOpen, setQrOpen] = useState(false);
  useFocusEffect(
    useCallback(() => {
      return () => setQrOpen(false);
    }, []),
  );
  useEffect(
    () =>
      subscribeSyncTriggers({
        onHidden: () => setQrOpen(false),
        onVisible: () => undefined,
        onOnline: () => undefined,
      }),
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

  const closeDialog = () => {
    setDialogOpen(false);
    setGenerateError(null);
    // Focus returns to the row that opened the dialog.
    focusNodeWhenReady(() => generateRow.current);
  };

  const onGenerate = () => {
    if (generating) return;
    setGenerating(true);
    setGenerateError(null);
    generateNewKey(repositories).then(
      () => {
        setGenerating(false);
        closeDialog();
        setAnnouncement('New sync key created.');
      },
      (e: unknown) => {
        console.warn('Could not save a new sync key:', e instanceof Error ? e.name : 'error');
        setGenerating(false);
        setGenerateError("Couldn't save the new key. Nothing was changed. Try again.");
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
        {/* Two equal buttons wrap under each other at large text. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 140 }}>
            <PrimaryButton
              label={copied ? 'Copied' : 'Copy key'}
              accessibilityLabel="Copy key"
              disabled={!sync.key}
              onPress={onCopy}
            />
          </View>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 140 }}>
            <PrimaryButton
              label={qrOpen ? 'Hide QR code' : 'Show QR code'}
              variant="secondary"
              disabled={!sync.key}
              expanded={qrOpen}
              onPress={() => setQrOpen((open) => !open)}
            />
          </View>
        </View>
        {qrOpen && sync.key ? <QrCode keyText={sync.key} /> : null}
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
        <KeyRow
          label="Generate a new key"
          tone="danger"
          disabled={!enabled}
          buttonRef={generateRow}
          onPress={() => setDialogOpen(true)}
        />
        {enabled ? null : (
          <AppText variant="meta" color="textMuted">
            Turn sync on to use or change your key.
          </AppText>
        )}
      </View>
      <AppText accessibilityLiveRegion="polite" style={HIDDEN}>
        {announcement}
      </AppText>
      <ConfirmDialog
        visible={dialogOpen}
        title="Generate a new key?"
        body="This device keeps its sets and counts and saves them under a new key. Your other devices will need the new key."
        confirmLabel="Generate new key"
        busyLabel="Generating…"
        busy={generating}
        error={generateError}
        onCancel={closeDialog}
        onConfirm={onGenerate}
      >
        <OldKey keyText={sync.key} />
      </ConfirmDialog>
    </View>
  );
}

/**
 * What the new-key dialog shows between its text and its buttons (D-09): the current key one last
 * time, its own Copy key, and why it matters. The key box is a separate element from the card's, so
 * the dialog is complete on its own.
 */
function OldKey({ keyText }: { keyText: string | null }) {
  const { space } = useTheme();
  const { copied, failed, copy } = useCopyKey(keyText);
  if (!keyText) return null;
  return (
    <>
      <SyncKeyBox keyText={keyText} testID="sync-key-old" />
      <View style={{ alignItems: 'flex-start', gap: space.s }}>
        <PrimaryButton
          label={copied ? 'Copied' : 'Copy key'}
          accessibilityLabel="Copy key"
          variant="secondary"
          onPress={copy}
        />
        <AppText accessibilityLiveRegion="polite" style={HIDDEN}>
          {copied ? 'Key copied' : ''}
        </AppText>
        {failed ? (
          <AppText variant="meta" color="danger" role="alert" accessibilityLiveRegion="assertive">
            {"Couldn't copy the key. Select the text above and copy it by hand."}
          </AppText>
        ) : null}
      </View>
      <AppText variant="meta" color="textMuted">
        {"You'll need this key to get back to the old progress."}
      </AppText>
    </>
  );
}
