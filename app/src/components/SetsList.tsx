import { View } from 'react-native';

import type { SetRecord } from '../data/types';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { SetCard } from './SetCard';

export interface SetsListProps {
  /** In display order: SetsRepository.listSets() returns newest added first. */
  sets: SetRecord[];
  onOpen: (setNum: string) => void;
}

export function SetsList({ sets, onOpen }: SetsListProps) {
  const { space } = useTheme();

  if (sets.length === 0) {
    return (
      <AppText variant="body" color="textMuted">
        No sets yet. Add one to start sorting.
      </AppText>
    );
  }

  return (
    <View style={{ gap: space.section }}>
      {sets.map((set) => (
        <SetCard key={set.setNum} set={set} onPress={() => onOpen(set.setNum)} />
      ))}
    </View>
  );
}
