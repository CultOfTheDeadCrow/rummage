import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { installBannerVariant, type InstallBannerVariant } from '../offline/installBanner';
import {
  readInstallEnvironment,
  readInstallTipDismissedAt,
  writeInstallTipDismissedAt,
} from '../offline/installState';
import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Icon } from './Icon';

export interface InstallBannerProps {
  /** The clock; tests pass a fixed one. */
  now?: () => number;
}

const WHY_LINE = "In a normal Safari tab, iOS deletes this app's data after 7 days without use.";
const DISMISS_LABEL = 'Dismiss install tip';
const GENERIC_LINE =
  "Open your browser's menu and choose “Install app” or “Add to Home Screen”, so your sets and counts are kept.";

// The Sets-tab install tip (OFFL-05, D-12 to D-14, UI-SPEC "Install banner"). iOS has no install
// prompt, so the banner is instructions only: not a button, no Install action, no live region.
// It decides before its first render, so it never flashes in the installed app; it shows nothing on
// desktop, in the installed app or inside the 7 days after a dismissal.
export function InstallBanner({ now = Date.now }: InstallBannerProps) {
  const { color, radius, space, size } = useTheme();
  // Read once at mount. The web export is client-only (output "single"), so the first render
  // already has the browser; the banner never shows before the installed-or-not check has answered.
  const [variant, setVariant] = useState<InstallBannerVariant | null>(() =>
    installBannerVariant({
      ...readInstallEnvironment(),
      dismissedAt: readInstallTipDismissedAt(),
      now: now(),
    }),
  );

  if (!variant) return null;

  const dismiss = () => {
    setVariant(null);
    writeInstallTipDismissedAt(now());
  };
  const generic = variant === 'generic';
  const where = variant === 'ipad' ? 'at the top right' : 'at the bottom';

  return (
    <View
      testID="install-banner"
      style={{
        backgroundColor: color.surfaceRaised,
        borderWidth: 1,
        borderColor: color.borderStrong,
        borderRadius: radius.chip,
        padding: space.xl,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.s }}>
        <Icon name="share" size={22} color="accent" />
        <AppText
          variant="body"
          accessibilityRole="header"
          numberOfLines={2}
          style={{ flex: 1, minWidth: 0, fontFamily: fontFamily('body', 600) }}
        >
          {generic ? 'Install Rummage on this device' : 'Add Rummage to your Home Screen'}
        </AppText>
        <Pressable
          role="button"
          accessibilityRole="button"
          aria-label={DISMISS_LABEL}
          accessibilityLabel={DISMISS_LABEL}
          onPress={dismiss}
          style={{
            width: size.touch,
            height: size.touch,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: -space.m,
            marginRight: -space.m,
          }}
        >
          <Icon name="close" size={16} color="textMuted" />
        </Pressable>
      </View>
      <View style={{ marginTop: space.tight, gap: space.tight }}>
        {generic ? (
          <AppText variant="meta" color="textMuted">
            {GENERIC_LINE}
          </AppText>
        ) : (
          <>
            <AppText variant="meta" color="textMuted">
              {WHY_LINE}
            </AppText>
            <AppText variant="meta" color="textSoft">
              {'1. Tap Share '}
              <Icon name="share" size={16} color="textSoft" />
              {` ${where} of the screen.`}
            </AppText>
            <AppText variant="meta" color="textSoft">
              {'2. Choose “Add to Home Screen”.'}
            </AppText>
          </>
        )}
      </View>
    </View>
  );
}
