import { useState } from 'react';
import { TextInput, View, type TextStyle } from 'react-native';

import { INVITE_MAX_LENGTH, cleanInviteCode } from '../sync/api';
import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { PrimaryButton } from './PrimaryButton';

// The wrapper border is the focus indicator, so the browser's own outline goes (same as the add
// screen's search field). The React Native types only list the native outline values.
const WEB_NO_OUTLINE = { outlineStyle: 'none' } as unknown as TextStyle;

export interface InviteCodeFieldProps {
  /** The code saved earlier, or null. */
  initial: string | null;
  /** The server was given a code and still asked for one: it was not the right code. */
  rejected: boolean;
  onSave(code: string): Promise<void>;
}

/**
 * The "Invite code" field of the Sync & backup card: shown when the sync server asks for an invite
 * code before it saves a new sync key. Everything it says is in words, never in colour alone.
 */
export function InviteCodeField({ initial, rejected, onSave }: InviteCodeFieldProps) {
  const { color, space, radius, size, type } = useTheme();
  const [text, setText] = useState(initial ?? '');
  const [focused, setFocused] = useState(false);
  const [saving, setSaving] = useState(false);

  const cleaned = cleanInviteCode(text);
  const malformed = text.trim().length > 0 && cleaned === null;

  const save = () => {
    if (cleaned === null || saving) return;
    setSaving(true);
    onSave(cleaned)
      .catch((e: unknown) => {
        // Never log the code itself.
        console.warn('Could not save the invite code:', e instanceof Error ? e.name : 'error');
      })
      .finally(() => setSaving(false));
  };

  return (
    <View style={{ gap: space.s }}>
      <AppText variant="meta" color="textMuted">
        Invite code
      </AppText>
      <AppText variant="body">
        This sync server only saves new sync keys for people who have its invite code. Ask whoever
        runs it, then enter the code here.
      </AppText>
      {rejected ? (
        <AppText variant="meta" color="danger" role="alert">
          {"The server didn't accept this invite code. Check it and save it again."}
        </AppText>
      ) : null}
      <View
        style={{
          justifyContent: 'center',
          minHeight: size.buttonMedium,
          paddingHorizontal: space.l,
          backgroundColor: color.surface,
          borderRadius: radius.control,
          borderWidth: 1.5,
          borderColor: focused ? color.accent : color.borderStrong,
        }}
      >
        <TextInput
          testID="invite-code-input"
          accessibilityLabel="Invite code"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          maxLength={INVITE_MAX_LENGTH}
          returnKeyType="done"
          value={text}
          onChangeText={setText}
          onSubmitEditing={save}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            color: color.text,
            fontFamily: fontFamily(type.input.family, type.input.weight),
            fontSize: type.input.size,
            ...WEB_NO_OUTLINE,
          }}
        />
      </View>
      {malformed ? (
        <AppText variant="meta" color="textMuted">
          Invite codes use letters, numbers and symbols, with no spaces.
        </AppText>
      ) : null}
      <PrimaryButton
        label="Save invite code"
        disabled={cleaned === null || saving}
        busy={saving}
        onPress={save}
      />
    </View>
  );
}
