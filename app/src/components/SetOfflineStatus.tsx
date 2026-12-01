import { View } from 'react-native';

import { formatCount } from '../format';
import { useOfflineStatus } from '../offline/offlineStore';
import { offline } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

// The offline lines of a set card (D-01, UI-SPEC "Set card offline status"): nothing when every
// image is saved, a count with a bar while saving, a plain "Waiting" line for a set that is queued
// behind another. The words carry the state, never the colour: the text stays textSoft.
export function SetOfflineStatus({ setNum }: { setNum: string }) {
  const { color, radius, space } = useTheme();
  const status = useOfflineStatus(setNum);
  if (!status) return null;

  if (status.kind === 'waiting') {
    return (
      <AppText variant="meta" color="textSoft" style={{ marginTop: space.s }}>
        Waiting to save for offline
      </AppText>
    );
  }

  if (status.kind === 'downloading') {
    const { done, total } = status;
    const label = `Saving images for offline, ${done} of ${total}`;
    const fraction = total > 0 ? Math.min(1, done / total) : 0;
    return (
      <View style={{ marginTop: space.s }}>
        <AppText
          variant="meta"
          color="textSoft"
          numberOfLines={2}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {`Saving for offline · ${formatCount(done)} / ${formatCount(total)}`}
        </AppText>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: total, now: done }}
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          style={{
            marginTop: space.xs,
            height: offline.barHeight,
            borderRadius: radius.pill,
            backgroundColor: color.border,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: `${fraction * 100}%`,
              height: '100%',
              borderRadius: radius.pill,
              backgroundColor: color.accent,
            }}
          />
        </View>
      </View>
    );
  }

  return null;
}
