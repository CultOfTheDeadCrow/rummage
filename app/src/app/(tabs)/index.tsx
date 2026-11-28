import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../../components/AppText';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SetsList } from '../../components/SetsList';
import { useRepositories } from '../../data/RepositoriesProvider';
import type { SetRecord } from '../../data/types';
import { useTheme } from '../../theme/ThemeProvider';
import { layout } from '../../theme/tokens';

// Sets screen (DESIGN.md, UI-SPEC "Sets screen"): title, the "Your sets" row with Add set, then
// the cards. The whole column scrolls and the tab bar stays.
export default function SetsScreen() {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { sets } = useRepositories();
  const [stored, setStored] = useState<SetRecord[] | null>(null);

  // Reload on focus so a set added in the modal shows without a manual refresh.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      sets.listSets().then(
        (list) => {
          if (!cancelled) setStored(list);
        },
        (e: unknown) => console.warn('Could not list sets:', e),
      );
      return () => {
        cancelled = true;
      };
    }, [sets]),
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
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <AppText variant="section">Your sets</AppText>
          <PrimaryButton label="Add set" icon="plus" onPress={() => router.push('/add')} />
        </View>
        {/* Until the first load resolves, nothing, so the empty state never flashes. */}
        {stored ? (
          <SetsList sets={stored} onOpen={(setNum) => router.push(`/set/${setNum}`)} />
        ) : null}
      </View>
    </ScrollView>
  );
}
