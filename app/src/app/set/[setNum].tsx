import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isValidSetNum } from '../../catalog/setNum';
import { AppText } from '../../components/AppText';
import { BackButton, HEADER_TOP } from '../../components/BackButton';
import { useRepositories } from '../../data/RepositoriesProvider';
import type { SetRecord } from '../../data/types';
import { formatCount } from '../../format';
import { useTheme } from '../../theme/ThemeProvider';
import { layout } from '../../theme/tokens';

// D-13: the screen a set card opens. A placeholder that Phase 3 replaces with pile-by-pile sorting.
export default function SetScreen() {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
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
        <BackButton />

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
