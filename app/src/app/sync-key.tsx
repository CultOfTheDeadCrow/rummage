import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, TextInput, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { PrimaryButton } from '../components/PrimaryButton';
import { useRepositories } from '../data/RepositoriesProvider';
import { checkEnteredKey, useExistingKey as adoptExistingKey } from '../sync/keyFlows';
import { cleanKey } from '../sync/key';
import { useSyncState } from '../sync/syncStore';
import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { useScreenTopPadding } from '../theme/screenTop';
import { layout } from '../theme/tokens';

// The wrapper border is the focus indicator (UI-SPEC), so the browser's own outline goes.
const WEB_NO_OUTLINE = { outlineStyle: 'none' } as unknown as TextStyle;

const HELPER_ID = 'sync-key-helper';

const COPY = {
  title: 'Use an existing sync key',
  body: 'Enter the sync key from your other device. The sets on this device are kept and joined with the saved progress.',
  label: 'Sync key',
  placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX',
  hint: "Letters and numbers only. Capitals, spaces and dashes don't matter.",
  character: 'A sync key never contains the letter U or symbols. Check it and try again.',
  same: 'This device already uses that key.',
  unknown: 'No saved progress for this key. Check it and try again.',
  offline: "Can't reach the sync server. Connect to the internet and try again.",
  error: "The sync server didn't answer properly. Try again in a minute.",
} as const;

interface Failure {
  text: string;
  /** `soft` is for the same-key line: nothing is wrong, so it is not shown as an error. */
  tone: 'danger' | 'soft';
}

// D-04 to D-07: the only way to enter a sync key. It is never taken from a link. A full-screen modal
// like Add set; the key is checked with the server before anything is saved.
export default function SyncKeyScreen() {
  const { color, space, radius, size, type } = useTheme();
  const insets = useSafeAreaInsets();
  const topPadding = useScreenTopPadding('header');
  const router = useRouter();
  const repositories = useRepositories();
  const { key: currentKey } = useSyncState();

  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const pending = useRef<AbortController | null>(null);

  // Leaving the screen abandons a check in flight; its late reply is then ignored.
  useEffect(() => () => pending.current?.abort(), []);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const cancel = () => {
    pending.current?.abort();
    close();
  };

  const fail = (next: Failure) => {
    setFailure(next);
    // The field keeps its text and focus so a typo can be fixed.
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const submit = async () => {
    if (checking) return;
    const check = checkEnteredKey(text, currentKey);
    if (check.kind === 'length') {
      fail({
        text: `A sync key has 26 letters and numbers. You entered ${check.count}.`,
        tone: 'danger',
      });
      return;
    }
    if (check.kind === 'character') return fail({ text: COPY.character, tone: 'danger' });
    if (check.kind === 'same') return fail({ text: COPY.same, tone: 'soft' });

    setFailure(null);
    setChecking(true);
    const controller = new AbortController();
    pending.current = controller;
    const result = await adoptExistingKey(repositories, check.key, controller.signal);
    if (controller.signal.aborted) return; // Cancel was pressed: the late reply is ignored.
    pending.current = null;
    setChecking(false);
    if (result === 'saved') {
      close();
      return;
    }
    fail({
      text: result === 'unknown' ? COPY.unknown : result === 'offline' ? COPY.offline : COPY.error,
      tone: 'danger',
    });
  };

  const count = cleanKey(text).length;
  const input = type.syncKeyInput;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: color.bg,
        paddingHorizontal: space.screenX,
        paddingTop: topPadding,
        paddingBottom: insets.bottom,
      }}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={{
            width: '100%',
            maxWidth: layout.contentMax,
            alignSelf: 'center',
            gap: space.l,
            paddingBottom: space.xxl,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={cancel}
            style={{
              alignSelf: 'flex-start',
              minHeight: size.touch,
              minWidth: size.touch,
              justifyContent: 'center',
            }}
          >
            <AppText variant="body" style={{ fontFamily: fontFamily('body', 600) }}>
              Cancel
            </AppText>
          </Pressable>

          <AppText variant="title" accessibilityRole="header">
            {COPY.title}
          </AppText>
          <AppText variant="body" color="textSoft">
            {COPY.body}
          </AppText>

          <View style={{ gap: space.s }}>
            <AppText variant="meta" color="textMuted">
              {COPY.label}
            </AppText>
            <View
              style={{
                minHeight: size.touch,
                justifyContent: 'center',
                padding: space.l,
                backgroundColor: color.bg,
                borderRadius: radius.control,
                borderWidth: focused ? 2 : 1,
                borderColor: focused ? color.accent : color.borderStrong,
              }}
            >
              <TextInput
                ref={inputRef}
                testID="sync-key-input"
                autoFocus
                accessibilityLabel={COPY.label}
                aria-describedby={HELPER_ID}
                placeholder={COPY.placeholder}
                placeholderTextColor={color.textMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                inputMode="text"
                returnKeyType="done"
                editable={!checking}
                value={text}
                onChangeText={(next) => {
                  setText(next);
                  setFailure(null);
                }}
                onSubmitEditing={() => void submit()}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={{
                  color: color.text,
                  fontFamily: fontFamily(input.family, input.weight),
                  fontSize: input.size,
                  letterSpacing: input.letterSpacing,
                  ...WEB_NO_OUTLINE,
                }}
              />
            </View>
            <AppText
              nativeID={HELPER_ID}
              variant="meta"
              color="textMuted"
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {`${count} of 26 characters`}
            </AppText>
            <AppText variant="meta" color="textMuted">
              {COPY.hint}
            </AppText>
          </View>

          {failure ? (
            <AppText
              testID="sync-key-failure"
              variant="body"
              color={failure.tone === 'soft' ? 'textSoft' : 'danger'}
              role="alert"
              aria-live="assertive"
            >
              {failure.text}
            </AppText>
          ) : null}

          <PrimaryButton
            label={checking ? 'Checking…' : 'Use this key'}
            accessibilityLabel={checking ? 'Checking…' : 'Use this key'}
            disabled={checking}
            busy={checking}
            onPress={() => void submit()}
          />
        </View>
      </ScrollView>
    </View>
  );
}
