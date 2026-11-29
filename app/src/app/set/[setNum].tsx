import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isValidSetNum } from '../../catalog/setNum';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useRepositories } from '../../data/RepositoriesProvider';
import type { SetRecord } from '../../data/types';
import { formatCount } from '../../format';
import { fontFamily } from '../../theme/fonts';
import { useTheme } from '../../theme/ThemeProvider';
import { layout } from '../../theme/tokens';

// Screens with a Back or Cancel control sit 54 px from the top (DESIGN.md "Layout rules").
const HEADER_TOP = 54;

// D-13: the screen a set card opens. A placeholder that Phase 3 replaces with pile-by-pile sorting.
export default function SetScreen() {
  const { color, space, size } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { sets } = useRepositories();
  const params = useLocalSearchParams<{ setNum?: string | string[] }>();
  const raw = Array.isArray(params.setNum) ? params.setNum[0] : params.setNum;
  const setNum = isValidSetNum(raw) ? raw : null;

  // The result of the last lookup, tagged with the set number it answers; a result for another
  // number counts as still loading.
  const [result, setResult] = useState<{
    setNum: string;
    set: SetRecord | null;
    error?: boolean;
  } | null>(null);

  useEffect(() => {
    if (setNum === null) return;
    let cancelled = false;
    sets.getSet(setNum).then(
      (set) => {
        if (!cancelled) setResult({ setNum, set });
      },
      (e: unknown) => {
        console.warn('Could not load the set:', e);
        // A failed read is not "not on this device": the set is probably still stored.
        if (!cancelled) setResult({ setNum, set: null, error: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sets, setNum]);

  const answered = setNum !== null && result?.setNum === setNum;
  const failed = answered && result.error === true;
  const missing = setNum === null || (answered && result.set === null && !failed);
  const found = answered ? result.set : null;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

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
      <View style={{ width: '100%', maxWidth: layout.contentMax, alignSelf: 'center' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={back}
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.tight,
            minHeight: size.touch,
            minWidth: size.touch,
          }}
        >
          <Icon name="back" size={20} />
          <AppText variant="body" style={{ fontFamily: fontFamily('body', 600) }}>
            Back
          </AppText>
        </Pressable>

        {/* While the lookup is pending only Back and the background show, so the not-found
            message never flashes. */}
        {missing ? (
          <AppText variant="body" color="textMuted" style={{ marginTop: space.xxl }}>
            {"This set isn't on this device."}
          </AppText>
        ) : null}

        {failed ? (
          <AppText variant="body" color="textMuted" style={{ marginTop: space.xxl }}>
            {"Couldn't read this set. Your data is not deleted. Go back and open it again."}
          </AppText>
        ) : null}

        {found ? (
          <View style={{ marginTop: space.xxl, gap: space.xxl }}>
            <View style={{ gap: space.tight }}>
              <AppText variant="title">{found.name}</AppText>
              <AppText variant="meta" color="textMuted">
                {`${found.setNum} · ${formatCount(found.partsRequired)} parts`}
              </AppText>
            </View>
            <AppText variant="body" color="textMuted">
              Pile-by-pile sorting comes in the next update.
            </AppText>
          </View>
        ) : null}
      </View>
    </View>
  );
}
