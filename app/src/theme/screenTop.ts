// The one rule for how far below the top a screen's first row starts (gap G-05-3). Every
// full-screen view uses useScreenTopPadding; nothing else adds to the top inset.
//
// In a browser tab and in native builds nothing is drawn below the top inset, so a screen starts
// `belowInset` below it. In an installed iOS Home Screen web app, iOS 27 draws a darkened, blurred
// band that reaches about 35 px below the inset (WebKit bug 301994), so the screen starts
// `belowSystemBand` below it instead. Only the padding moves: backgrounds still reach behind the
// clock.
import { useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { InstallEnvironment } from '../offline/installState';
import { readSystemStatusBarBand, readTopInset } from './statusBarBand';
import { topClearance } from './tokens';

/** 'tab' for the main tabs (floor 60), 'header' for screens with Back or Cancel (floor 54). */
export type ScreenTopKind = 'tab' | 'header';

/** True when iOS draws its status-bar band over the page: an installed iPhone or iPad web app. */
export function systemBandApplies(env: InstallEnvironment): boolean {
  return env.standalone === true && (env.device === 'iphone' || env.device === 'ipad');
}

/**
 * The padding above a screen's first row. An inset that is not a finite number of 0 or more counts
 * as 0, so the result is never NaN (T-05-16).
 */
export function screenTopPadding(
  insetTop: number,
  kind: ScreenTopKind,
  systemBand: boolean,
): number {
  const inset = Number.isFinite(insetTop) && insetTop >= 0 ? insetTop : 0;
  const floor = kind === 'tab' ? topClearance.tabFloor : topClearance.headerFloor;
  const gap = systemBand ? topClearance.belowSystemBand : topClearance.belowInset;
  return Math.max(floor, inset + gap);
}

/**
 * The top padding for a full-screen view. The band flag is read once per mount. In the installed
 * iOS app the top inset is also read from env(safe-area-inset-top) (re-read when the window size
 * changes, so a rotation follows): the router's web SafeAreaProvider reports zero insets without
 * measuring, so the provider alone would leave the title inside the band. A browser tab and a
 * native build use the provider's inset only, exactly as before.
 */
export function useScreenTopPadding(kind: ScreenTopKind): number {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [systemBand] = useState(readSystemStatusBarBand);
  // width and height are the cue to measure again after a rotation.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const envTop = useMemo(() => (systemBand ? readTopInset() : 0), [systemBand, width, height]);
  return screenTopPadding(Math.max(insets.top, envTop), kind, systemBand);
}
