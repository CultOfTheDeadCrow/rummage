import { Pressable, View } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export interface BannerProps {
  tone: 'success' | 'danger' | 'info';
  title: string;
  body?: string;
  /** Makes the whole banner one button (the save-failure retry). */
  onPress?: () => void;
  /** Info tone: a word after the title that names the action (weight 600, underlined). */
  action?: string;
  /** Info tone: a 16 px icon before the title. */
  icon?: IconName;
  /** Info tone: shows a 44x44 dismiss control beside the pressable part. */
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Info tone: the pressable part ignores taps (and shows no pressed state). */
  disabled?: boolean;
  /** Info tone: the accessible name of the pressable part; defaults to the title. */
  accessibilityLabel?: string;
}

// One banner, three tones (UI-SPEC Banner): danger for a failed save, success for a finished pile
// (plan 03-04), info for a quiet notice such as the update banner (plan 05-04). The message is
// always text; colour only accompanies it, and the info tone has no accent.
export function Banner(props: BannerProps) {
  if (props.tone === 'info') return <InfoBanner {...props} />;
  return <StatusBanner {...props} />;
}

function InfoBanner({
  title,
  action,
  icon,
  onPress,
  onDismiss,
  dismissLabel,
  disabled,
  accessibilityLabel,
}: BannerProps) {
  const { color, radius, space, size } = useTheme();
  const label = accessibilityLabel ?? title;

  const content = (
    <>
      {icon ? <Icon name={icon} size={16} color="textSoft" /> : null}
      <AppText variant="body" color="textSoft" numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>
        {title}
        {action ? (
          <>
            {' '}
            <AppText
              variant="body"
              color="text"
              style={{ fontFamily: fontFamily('body', 600), textDecorationLine: 'underline' }}
            >
              {action}
            </AppText>
          </>
        ) : null}
      </AppText>
    </>
  );
  const rowStyle = {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: space.xs,
    padding: space.l,
  };

  return (
    <View
      aria-live="polite"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: size.touch,
        borderRadius: radius.small,
        borderWidth: 1,
        borderColor: color.borderStrong,
        backgroundColor: color.surfaceRaised,
      }}
    >
      {onPress ? (
        <Pressable
          role="button"
          accessibilityRole="button"
          aria-label={label}
          accessibilityLabel={label}
          aria-disabled={disabled ? true : undefined}
          accessibilityState={{ disabled: Boolean(disabled) }}
          disabled={disabled}
          onPress={onPress}
          style={rowStyle}
        >
          {content}
        </Pressable>
      ) : (
        <View style={rowStyle}>{content}</View>
      )}
      {onDismiss ? (
        <Pressable
          role="button"
          accessibilityRole="button"
          aria-label={dismissLabel}
          accessibilityLabel={dismissLabel}
          onPress={onDismiss}
          style={{
            width: size.touch,
            height: size.touch,
            flexShrink: 0,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="close" size={16} color="textMuted" />
        </Pressable>
      ) : null}
    </View>
  );
}

function StatusBanner({ tone, title, body, onPress }: BannerProps) {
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
