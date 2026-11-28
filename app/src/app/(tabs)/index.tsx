import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useRepositories } from '../../data/RepositoriesProvider';
import type { SetRecord } from '../../data/types';
import { formatCount } from '../../format';
import { fontFamily } from '../../theme/fonts';
import { useTheme } from '../../theme/ThemeProvider';

export default function SetsScreen() {
  const { color, space, radius, size } = useTheme();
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
        gap: space.section,
      }}
    >
      <AppText variant="screenTitle">Rummage</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="section">Your sets</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add set"
          onPress={() => router.push('/add')}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.xs,
            minHeight: size.touch,
            paddingHorizontal: space.xl,
            borderRadius: radius.control,
            backgroundColor: color.accent,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Icon name="plus" size={16} strokeWidth={2.5} color="onAccent" />
          <AppText variant="body" color="onAccent" style={{ fontFamily: fontFamily('body', 600) }}>
            Add set
          </AppText>
        </Pressable>
      </View>
      {(stored ?? []).map((set) => (
        <View
          key={set.setNum}
          style={{
            backgroundColor: color.surface,
            borderRadius: radius.card,
            padding: space.xxl,
          }}
        >
          <AppText variant="cardTitle" numberOfLines={2}>
            {set.name}
          </AppText>
          <AppText variant="meta" color="textMuted" style={{ marginTop: space.tight }}>
            {`${set.setNum} · ${formatCount(set.partsRequired)} parts`}
          </AppText>
        </View>
      ))}
    </ScrollView>
  );
}
