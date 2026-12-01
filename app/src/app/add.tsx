import { useRouter } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, TextInput, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { Icon } from '../components/Icon';
import { loadIndex, resetIndexCache } from '../catalog/fetchIndex';
import { CatalogError } from '../catalog/fetchJson';
import { fetchSetFile } from '../catalog/fetchSetFile';
import { loadCatalog } from '../catalog/loadCatalog';
import { buildSearchIndex, searchSets } from '../catalog/searchIndex';
import { getOfflineDownloads } from '../offline/offlineDownloads';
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
const RESULT_LIMIT = 50; // the cap line below says 50 in words; keep them equal

function indexErrorMessage(error: Error): string {
  return error instanceof CatalogError && error.kind === 'bad-data'
    ? 'The set list looks damaged. Try again later.'
    : "Couldn't load the set list. Check your connection and try again.";
}

// D-11, D-12: a full-screen modal with an autofocused search field. Tapping a result downloads
// its set file, stores it through SetsRepository and closes the modal.
export default function AddSetScreen() {
  const theme = useTheme();
  const { color, space, radius, size, type } = theme;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { sets, catalog } = useRepositories();

  const [entries, setEntries] = useState<IndexEntry[] | null>(null);
  const [indexError, setIndexError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [stored, setStored] = useState<ReadonlySet<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    let cancelled = false;
    loadIndex().then(
      (loaded) => {
        if (!cancelled) setEntries(loaded);
      },
      (e: unknown) => {
        if (!cancelled) setIndexError(e instanceof Error ? e : new Error(String(e)));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Sets already on this device show "Added" and cannot be added again.
  useEffect(() => {
    let cancelled = false;
    sets.listSets().then(
      (list) => {
        if (!cancelled) setStored(new Set(list.map((s) => s.setNum)));
      },
      (e: unknown) => console.warn('Could not list stored sets:', e),
    );
    return () => {
      cancelled = true;
    };
  }, [sets]);

  const searchIndex = useMemo(() => (entries ? buildSearchIndex(entries) : null), [entries]);
  const { results, total } = useMemo(
    () =>
      searchIndex
        ? searchSets(searchIndex, deferredQuery, RESULT_LIMIT)
        : { results: [], total: 0 },
    [searchIndex, deferredQuery],
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const retry = () => {
    resetIndexCache();
    setIndexError(null);
    setEntries(null);
    setAttempt((n) => n + 1);
  };

  const add = async (entry: IndexEntry) => {
    if (adding) return;
    setFailure(null);
    setAdding(entry.setNum);
    try {
      const file = await fetchSetFile(entry.setNum);
      // 'already-present' closes like a success: the set is on this device either way.
      await sets.addSet(file, new Date().toISOString());
      // Cache the families and categories now, so sorting works offline from the first visit. It
      // never rejects, so a failed catalog fetch never blocks adding a set.
      await loadCatalog(catalog);
      // D-01: the images save in the background; the modal closes now and the card shows progress.
      // Not awaited, and it never throws.
      getOfflineDownloads().enqueueSet(file, file.parts);
      close();
    } catch (e) {
      console.warn(`Could not add ${entry.setNum}:`, e);
      setFailure(
        e instanceof CatalogError
          ? `Couldn't download ${entry.name}. Check your connection and try again.`
          : `Couldn't save ${entry.name} on this device.`,
      );
    } finally {
      setAdding(null);
    }
  };

  const inputType = type.input;
  const trimmedQuery = deferredQuery.trim();
  const message = (text: string) => (
    <AppText variant="meta" color="textMuted" aria-live="polite" style={{ lineHeight: 18 }}>
      {text}
    </AppText>
  );

  let body;
  if (indexError) {
    body = (
      <View style={{ gap: space.l, alignItems: 'flex-start' }}>
        <AppText variant="body" color="danger" aria-live="polite" style={{ lineHeight: 21 }}>
          {indexErrorMessage(indexError)}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry"
          onPress={retry}
          style={({ pressed }) => ({
            minHeight: size.touch,
            justifyContent: 'center',
            paddingHorizontal: space.xl,
            borderRadius: radius.control,
            borderWidth: 1,
            borderColor: color.borderStrong,
            backgroundColor: pressed ? color.surfaceRaised : 'transparent',
          })}
        >
          <AppText variant="body" style={{ fontFamily: fontFamily('body', 600) }}>
            Retry
          </AppText>
        </Pressable>
      </View>
    );
  } else if (entries === null) {
    body = message('Loading sets…');
  } else if (trimmedQuery === '') {
    body = message('Search by set number or name');
  } else if (total === 0) {
    body = message(`No sets match “${trimmedQuery}”`);
  } else {
    body = (
      <FlatList
        data={results}
        keyExtractor={(entry) => entry.setNum}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        extraData={`${adding}|${stored.size}`}
        ListFooterComponent={
          total > results.length ? (
            <View style={{ marginTop: space.xxl }}>
              <AppText variant="meta" color="textMuted" style={{ lineHeight: 18 }}>
                {`Showing the first 50 of ${formatCount(total)} matches. Keep typing to narrow it down.`}
              </AppText>
            </View>
          ) : undefined
        }
        renderItem={({ item, index }) => {
          const isStored = stored.has(item.setNum);
          const disabled = isStored || adding !== null;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.setNum}, ${item.year}, ${formatCount(item.numParts)} parts${isStored ? ', already added' : ''}`}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => add(item)}
              style={({ pressed }) => ({
                minHeight: 56,
                paddingVertical: space.l,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.xl,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: color.border,
                backgroundColor: pressed && !disabled ? color.surface : 'transparent',
              })}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="cardTitle" numberOfLines={2} style={{ lineHeight: 20 }}>
                  {item.name}
                </AppText>
                <AppText variant="meta" color="textMuted" style={{ marginTop: space.tight }}>
                  {`${item.setNum} · ${item.year} · ${formatCount(item.numParts)} parts`}
                </AppText>
              </View>
              {isStored ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.xs,
                    flexShrink: 0,
                  }}
                >
                  <Icon name="check" size={16} color="textMuted" />
                  <AppText variant="meta" color="textMuted">
                    Added
                  </AppText>
                </View>
              ) : adding === item.setNum ? (
                <AppText variant="meta" color="textMuted" style={{ flexShrink: 0 }}>
                  Adding…
                </AppText>
              ) : null}
            </Pressable>
          );
        }}
      />
    );
  }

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
              onChangeText={(text) => {
                setQuery(text);
                setFailure(null);
              }}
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

        {failure ? (
          <View
            style={{
              marginTop: space.l,
              padding: space.l,
              backgroundColor: color.surface,
              borderRadius: radius.small,
            }}
          >
            <AppText variant="body" color="danger" aria-live="polite" style={{ lineHeight: 21 }}>
              {failure}
            </AppText>
          </View>
        ) : null}

        <View style={{ flex: 1, marginTop: space.l }}>{body}</View>
      </View>
    </View>
  );
}
