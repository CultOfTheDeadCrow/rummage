import { View, type StyleProp, type ViewStyle } from 'react-native';

import { applyUpdate } from '../offline/applyUpdate';
import { updateState, useAppUpdate, type UpdateState } from '../offline/updateState';
import { Banner } from './Banner';

const SAVING = 'Saving your counts…';
const FAILED = "Couldn't save your counts. Retry saving, then reload.";

export interface UpdateBannerProps {
  /** Places the banner in its slot (a tab bar strip or the pile view). */
  style?: StyleProp<ViewStyle>;
  state?: UpdateState;
  onApply?: () => void;
}

// "A new version is ready · Reload" (OFFL-02, D-10): shown while a new service worker waits and the
// user has not dismissed the notice this session. One tap drains the count writes, activates the
// worker and reloads; the app never does that by itself.
export function UpdateBanner({
  style,
  state = updateState,
  onApply = () => void applyUpdate(),
}: UpdateBannerProps) {
  const dismiss = { onDismiss: state.dismiss, dismissLabel: 'Dismiss update notice' };
  const { visible, phase } = useAppUpdate(state);
  if (!visible) return null;
  // The words, not a colour, say ready, saving or failed (UI-SPEC Copywriting, update banner).
  const banner =
    phase === 'saving' ? (
      // The drain is running: not tappable, and a second tap would do nothing anyway.
      <Banner tone="info" icon="refresh" title={SAVING} disabled onPress={onApply} {...dismiss} />
    ) : phase === 'save-failed' ? (
      // Tappable again: another tap drains again and reloads once the failure list is empty.
      <Banner tone="info" icon="refresh" title={FAILED} onPress={onApply} {...dismiss} />
    ) : (
      <Banner
        tone="info"
        icon="refresh"
        title="A new version is ready ·"
        action="Reload"
        accessibilityLabel="A new version is ready. Reload."
        onPress={onApply}
        {...dismiss}
      />
    );
  return <View style={style}>{banner}</View>;
}
