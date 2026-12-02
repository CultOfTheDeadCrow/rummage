import { View } from 'react-native';

import type { SetRecord } from '../data/types';
import type { CatalogLookup } from '../sorting/catalogLookup';
import { retryRestore } from '../sync/restore';
import { useRestoreEntries } from '../sync/restoreStore';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { RestoringSetCard, SetCard } from './SetCard';

export interface SetsListProps {
  /** In display order: SetsRepository.listSets() returns newest added first. */
  sets: SetRecord[];
  onOpen: (setNum: string) => void;
  /** Passed to every card; null until the catalog is known, so no card shows a guessed state. */
  lookup?: CatalogLookup | null;
}

export function SetsList({ sets, onOpen, lookup = null }: SetsListProps) {
  const { space } = useTheme();
  // Sets coming from sync that are not stored yet, above the stored cards (D-12). A set that is
  // stored is never listed twice, so the card turns normal the moment its data lands.
  const stored = new Set(sets.map((s) => s.setNum));
  const restoring = useRestoreEntries().filter((e) => !stored.has(e.setNum));

  if (sets.length === 0 && restoring.length === 0) {
    return (
      <AppText variant="body" color="textMuted">
        No sets yet. Add one to start sorting.
      </AppText>
    );
  }

  return (
    <View style={{ gap: space.section }}>
      {restoring.map((entry) => (
        <RestoringSetCard
          key={entry.setNum}
          setNum={entry.setNum}
          name={entry.name}
          state={entry.state}
          onRetry={() => retryRestore(entry.setNum)}
        />
      ))}
      {sets.map((set) => (
        <SetCard key={set.setNum} set={set} lookup={lookup} onPress={() => onOpen(set.setNum)} />
      ))}
    </View>
  );
}
