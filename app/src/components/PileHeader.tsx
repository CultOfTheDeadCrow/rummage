import { useSyncExternalStore, type ReactElement } from 'react';
import { View } from 'react-native';

import { formatCount } from '../format';
import type { SortingStore } from '../sorting/store';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { SwitchRow } from './SwitchRow';

export interface PileHeaderProps {
  store: SortingStore;
  familyId: string;
  /** The family name verbatim, no "pile" suffix (UI-SPEC Deviation 2). */
  name: string;
  hideFound: boolean;
  onToggleHideFound: (value: boolean) => void;
  /** Shown under the row (the pile-done banner of plan 03-04). */
  banner?: ReactElement | null;
}

// The top of the pile list (SORT-04): the pile heading over "<N> to find · <M> found", and the Hide
// found switch. It is the list's header, so it scrolls with the grid. The summary reads the store's
// live pile total, so it moves in the same frame as a tile.
export function PileHeader({
  store,
  familyId,
  name,
  hideFound,
  onToggleHideFound,
  banner,
}: PileHeaderProps) {
  const { space } = useTheme();
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);
  const total = store.pileTotal(familyId);
  const required = total?.required ?? 0;
  const found = total?.found ?? 0;
  const left = Math.max(0, required - found);
  const summary =
    left === 0
      ? `All ${formatCount(required)} parts found`
      : `${formatCount(left)} to find · ${formatCount(found)} found`;

  return (
    <View style={{ paddingTop: space.l }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1, minWidth: 0, paddingRight: space.l }}>
          <AppText variant="section" role="heading" aria-level={2} numberOfLines={2}>
            {name}
          </AppText>
          <AppText variant="meta" color="textMuted">
            {summary}
          </AppText>
        </View>
        <SwitchRow label="Hide found" value={hideFound} onChange={onToggleHideFound} />
      </View>
      {banner ?? null}
    </View>
  );
}
