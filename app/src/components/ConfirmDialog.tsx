import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { useReducedMotion } from '../sorting/useReducedMotion';
import { offline } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { focusNodeWhenReady } from './focusNode';
import { PrimaryButton } from './PrimaryButton';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  /** Shown on the confirm button while `busy` ("Removing…"). */
  busyLabel: string;
  /** Both buttons are disabled and the scrim does not cancel while the action runs. */
  busy: boolean;
  /** A failure line shown above the buttons; both buttons stay enabled so the user can retry. */
  error: string | null;
  /** Extra content between the body and the failure line (the new-key dialog's key box). It scrolls with the body. */
  children?: ReactNode;
  /** `destructive` (default) for the confirm button; `primary` for a confirmation that removes nothing. */
  confirmVariant?: 'destructive' | 'primary';
  onCancel: () => void;
  onConfirm: () => void;
}

// Below this inner width the two buttons stack, Remove under Cancel (UI-SPEC P4 narrow).
const STACK_BELOW = 280;

const TITLE_ID = 'confirm-dialog-title';
const BODY_ID = 'confirm-dialog-body';

function DialogBody({
  title,
  body,
  confirmLabel,
  busyLabel,
  busy,
  error,
  children,
  confirmVariant = 'destructive',
  onCancel,
  onConfirm,
}: Omit<ConfirmDialogProps, 'visible'>) {
  const { color, radius, space } = useTheme();
  const { width, height } = useWindowDimensions();
  const cancelRef = useRef<ComponentRef<typeof Pressable>>(null);

  // The dialog opens focused on Cancel, never on the destructive button. On the web the Modal's
  // content is hidden for its first commit, so the focus is retried until it holds.
  useEffect(() => focusNodeWhenReady(() => cancelRef.current), []);

  const panelWidth = Math.min(width - 2 * space.screenX, offline.dialogMaxWidth);
  const stacked = panelWidth - 2 * space.xxl < STACK_BELOW;

  const cancel = (
    <PrimaryButton
      variant="secondary"
      label="Cancel"
      disabled={busy}
      onPress={onCancel}
      buttonRef={cancelRef}
    />
  );
  const confirm = (
    <PrimaryButton
      variant={confirmVariant}
      label={busy ? busyLabel : confirmLabel}
      accessibilityLabel={busy ? busyLabel : confirmLabel}
      disabled={busy}
      onPress={onConfirm}
    />
  );

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {/* The scrim is the bg colour at 70%, a momentary overlay; it is not a control, so it stays
            out of the tab order and the accessibility tree (Cancel is the labelled way out). */}
      <Pressable
        testID="confirm-dialog-scrim"
        accessible={false}
        focusable={false}
        importantForAccessibility="no"
        onPress={busy ? undefined : onCancel}
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: color.bg,
          opacity: 0.7,
        }}
      />
      <View
        testID="confirm-dialog"
        role="alertdialog"
        aria-modal
        aria-labelledby={TITLE_ID}
        aria-describedby={BODY_ID}
        style={{
          width: panelWidth,
          maxHeight: height * 0.8,
          backgroundColor: color.surface,
          borderRadius: radius.card,
          padding: space.xxl,
          gap: space.l,
        }}
      >
        <AppText
          nativeID={TITLE_ID}
          variant="section"
          role="heading"
          aria-level={2}
          numberOfLines={3}
        >
          {title}
        </AppText>
        {/* Only the body scrolls inside the 80% height cap; the title and buttons stay in view. */}
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
          <AppText nativeID={BODY_ID} variant="body" color="textSoft">
            {body}
          </AppText>
          {children ? <View style={{ marginTop: space.l, gap: space.l }}>{children}</View> : null}
        </ScrollView>
        {error ? (
          <AppText variant="body" color="danger" aria-live="assertive">
            {error}
          </AppText>
        ) : null}
        <View style={{ flexDirection: stacked ? 'column' : 'row', gap: space.s }}>
          {stacked ? (
            <>
              {cancel}
              {confirm}
            </>
          ) : (
            <>
              <View style={{ flex: 1 }}>{cancel}</View>
              <View style={{ flex: 1 }}>{confirm}</View>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

// A centred confirmation (D-07) with Cancel and one destructive action. It exists only while
// visible, so every opening starts focused on Cancel with no stale error.
export function ConfirmDialog({ visible, onCancel, busy, ...rest }: ConfirmDialogProps) {
  const reducedMotion = useReducedMotion();
  return (
    <Modal
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      visible={visible}
      onRequestClose={busy ? () => undefined : onCancel}
    >
      {visible ? <DialogBody {...rest} busy={busy} onCancel={onCancel} /> : null}
    </Modal>
  );
}
