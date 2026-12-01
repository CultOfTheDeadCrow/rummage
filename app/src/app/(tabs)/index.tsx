import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { loadCatalog } from '../../catalog/loadCatalog';
import { AppText } from '../../components/AppText';
import { InstallBanner } from '../../components/InstallBanner';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SetsList } from '../../components/SetsList';
import { useRepositories } from '../../data/RepositoriesProvider';
import type { Catalog, SetRecord } from '../../data/types';
import { catalogLookup } from '../../sorting/catalogLookup';
import { useTheme } from '../../theme/ThemeProvider';
import { layout } from '../../theme/tokens';

// Sets screen (DESIGN.md, UI-SPEC "Sets screen"): title, the "Your sets" row with Add set, then
// the cards. The whole column scrolls and the tab bar stays.
export default function SetsScreen() {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { sets, catalog } = useRepositories();
  const [stored, setStored] = useState<SetRecord[] | null>(null);
  // A failed read is not an empty list: it gets its own message and a way to try again.
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Null until the first catalog result arrives, so a card never shows a guessed state line.
  const [catalogData, setCatalogData] = useState<Catalog | null>(null);
  const lookup = useMemo(() => (catalogData ? catalogLookup(catalogData) : null), [catalogData]);

  // Reload on focus so a set added in the modal shows without a manual refresh.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      // A retry clears the message first, so the screen shows it is trying again.
      if (attempt > 0) setLoadFailed(false);
      sets.listSets().then(
        (list) => {
          if (cancelled) return;
          setLoadFailed(false);
          setStored(list);
        },
        (e: unknown) => {
          console.warn('Could not list sets:', e);
          if (!cancelled) setLoadFailed(true);
        },
      );
      // Cache first, refreshed in the background when online; never rejects.
      loadCatalog(catalog).then((loaded) => {
        if (!cancelled && loaded) setCatalogData(loaded);
      });
      return () => {
        cancelled = true;
      };
    }, [sets, catalog, attempt]),
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.bg }}
      contentContainerStyle={{
        paddingHorizontal: space.screenX,
        paddingTop: Math.max(space.screenTop, insets.top + space.l),
        paddingBottom: 24,
      }}
    >
      {/* On an iPad the content is a centred column; the background still spans the screen. */}
      <View
        style={{
          width: '100%',
          maxWidth: layout.contentMax,
          alignSelf: 'center',
          gap: space.section,
        }}
      >
        <AppText variant="screenTitle">Rummage</AppText>
        {/* The install tip: Safari tabs on touch devices only, and only on this tab (OFFL-05). */}
        <InstallBanner />
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <AppText variant="section">Your sets</AppText>
          <PrimaryButton label="Add set" icon="plus" onPress={() => router.push('/add')} />
        </View>
        {/* Until the first load resolves, nothing, so the empty state never flashes. */}
        {loadFailed ? (
          <View style={{ gap: space.l, alignItems: 'flex-start' }}>
            <AppText variant="body" color="textMuted">
              {"Couldn't read your sets. Your data is not deleted. Try again."}
            </AppText>
            <PrimaryButton label="Try again" onPress={() => setAttempt((n) => n + 1)} />
          </View>
        ) : stored ? (
          <SetsList
            sets={stored}
            lookup={lookup}
            onOpen={(setNum) => router.push(`/set/${setNum}`)}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}
