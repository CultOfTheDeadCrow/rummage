import { useRouter } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, TextInput, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { Icon } from '../components/Icon';
import { fetchSetFile } from '../catalog/fetchSetFile';
import { loadIndex } from '../catalog/fetchIndex';
import { buildSearchIndex, searchSets } from '../catalog/searchIndex';
import { useRepositories } from '../data/RepositoriesProvider';
import type { IndexEntry } from '../data/types';
import { formatCount } from '../format';
import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { layout } from '../theme/tokens';

// The wrapper's accent border is the focus indicator (UI-SPEC), so the browser's own outline goes.
// react-native-web passes outline-style through; the React Native types only list the native values.
const WEB_NO_OUTLINE = { outlineStyle: 'none' } as unknown as TextStyle;

// Screens with a Back or Cancel control sit 54 px from the top (DESIGN.md "Layout rules").
const HEADER_TOP = 54;

// D-11, D-12: a full-screen modal with an autofocused search field. Tapping a result downloads
// its set file, stores it through SetsRepository and closes the modal.
export default function AddSetScreen() {
  const theme = useTheme();
  const { color, space, radius, size, type } = theme;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { sets } = useRepositories();

  const [entries, setEntries] = useState<IndexEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    let cancelled = false;
    loadIndex().then(
      (loaded) => {
        if (!cancelled) setEntries(loaded);
      },
      (e: unknown) => console.warn('Could not load the set index:', e),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const searchIndex = useMemo(() => (entries ? buildSearchIndex(entries) : null), [entries]);
  const { results } = useMemo(
    () => (searchIndex ? searchSets(searchIndex, deferredQuery) : { results: [], total: 0 }),
    [searchIndex, deferredQuery],
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const add = async (entry: IndexEntry) => {
    if (adding) return;
    setAdding(entry.setNum);
    try {
      const file = await fetchSetFile(entry.setNum);
      await sets.addSet(file, new Date().toISOString());
      close();
    } catch (e) {
      console.warn(`Could not add ${entry.setNum}:`, e);
    } finally {
      setAdding(null);
    }
  };

  const inputType = type.input;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: color.bg,
        paddingHorizontal: space.screenX,
        paddingTop: Math.max(HEADER_TOP, insets.top + space.l),
        paddingBottom: insets.bottom,
      }}
    >
      <View style={{ width: '100%', maxWidth: layout.contentMax, alignSelf: 'center', flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              height: size.buttonMedium,
              paddingHorizontal: space.l,
              gap: space.s,
              backgroundColor: color.surface,
              borderRadius: radius.control,
              borderWidth: 1.5,
              borderColor: focused ? color.accent : color.borderStrong,
            }}
          >
            <Icon name="search" size={16} color="textMuted" />
            <TextInput
              autoFocus
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              placeholder="Set number or name"
              placeholderTextColor={color.textMuted}
              accessibilityLabel="Search sets"
              value={query}
              onChangeText={setQuery}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              style={{
                flex: 1,
                color: color.text,
                fontFamily: fontFamily(inputType.family, inputType.weight),
                fontSize: inputType.size,
                ...WEB_NO_OUTLINE,
              }}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={close}
            style={{
              minHeight: size.touch,
              minWidth: size.touch,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <AppText variant="body" style={{ fontFamily: fontFamily('body', 600) }}>
              Cancel
            </AppText>
          </Pressable>
        </View>

        <View style={{ flex: 1, marginTop: space.l }}>
          {entries === null ? (
            <AppText variant="meta" color="textMuted">
              Loading sets…
            </AppText>
          ) : (
            <FlatList
              data={results}
              keyExtractor={(entry) => entry.setNum}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              renderItem={({ item, index }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}, ${item.setNum}, ${item.year}, ${formatCount(item.numParts)} parts`}
                  accessibilityState={{ disabled: adding !== null }}
                  disabled={adding !== null}
                  onPress={() => add(item)}
                  style={({ pressed }) => ({
                    minHeight: 56,
                    paddingVertical: space.l,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.xl,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: color.border,
                    backgroundColor: pressed ? color.surface : 'transparent',
                  })}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="cardTitle" numberOfLines={2}>
                      {item.name}
                    </AppText>
                    <AppText variant="meta" color="textMuted" style={{ marginTop: space.tight }}>
                      {`${item.setNum} · ${item.year} · ${formatCount(item.numParts)} parts`}
                    </AppText>
                  </View>
                  {adding === item.setNum ? (
                    <AppText variant="meta" color="textMuted">
                      Adding…
                    </AppText>
                  ) : null}
                </Pressable>
              )}
            />
          )}
        </View>
      </View>
    </View>
  );
}
