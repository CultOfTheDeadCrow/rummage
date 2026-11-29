import { Pressable, View } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';

export interface BannerProps {
  tone: 'success' | 'danger';
  title: string;
  body?: string;
  /** Makes the whole banner one button (the save-failure retry). */
  onPress?: () => void;
}

// One banner, two tones (UI-SPEC Banner): danger for a failed save, success for a finished pile
// (plan 03-04). The message is always text; colour only accompanies it.
export function Banner({ tone, title, body, onPress }: BannerProps) {
  const { color, radius, space, size } = useTheme();
  const danger = tone === 'danger';

  const content = danger ? (
    <AppText variant="body" color="danger">
      {title}
    </AppText>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <Icon name="check" size={16} strokeWidth={2.5} color="success" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body" color="success" style={{ fontFamily: fontFamily('body', 600) }}>
          {title}
        </AppText>
        {body ? (
          <AppText variant="meta" color="textSoft">
            {body}
          </AppText>
        ) : null}
      </View>
    </View>
  );

  const style = {
    minHeight: size.touch,
    justifyContent: 'center' as const,
    padding: space.l,
    borderRadius: radius.small,
    backgroundColor: danger ? color.surface : color.successSoftBg,
    ...(danger ? { borderWidth: 1, borderColor: color.danger } : null),
  };
  const live = danger ? 'assertive' : 'polite';

  if (onPress) {
    return (
      <Pressable
        role="button"
        accessibilityRole="button"
        aria-label={title}
        accessibilityLabel={title}
        aria-live={live}
        accessibilityLiveRegion={live}
        onPress={onPress}
        style={style}
      >
        {content}
      </Pressable>
    );
  }
  return (
    <View aria-live={live} accessibilityLiveRegion={live} style={style}>
      {content}
    </View>
  );
}
