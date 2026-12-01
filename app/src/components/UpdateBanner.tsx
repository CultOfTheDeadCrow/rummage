import { View, type StyleProp, type ViewStyle } from 'react-native';

import { applyUpdate } from '../offline/applyUpdate';
import { updateState, useAppUpdate, type UpdateState } from '../offline/updateState';
import { Banner } from './Banner';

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
  const { visible } = useAppUpdate(state);
  if (!visible) return null;
  return (
    <View style={style}>
      <Banner
        tone="info"
        icon="refresh"
        title="A new version is ready ·"
        action="Reload"
        accessibilityLabel="A new version is ready. Reload."
        onPress={onApply}
        onDismiss={state.dismiss}
        dismissLabel="Dismiss update notice"
      />
    </View>
  );
}
