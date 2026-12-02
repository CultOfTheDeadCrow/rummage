import { View } from 'react-native';

import { formatKey } from '../sync/key';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

/** `Sync key: 7 K 3 M, Q X 9 P, ...`: each character on its own, groups separated by commas (D-03). */
export function spokenKey(key: string): string {
  const groups = formatKey(key)
    .split('-')
    .map((group) => group.split('').join(' '));
  return `Sync key: ${groups.join(', ')}`;
}

export interface SyncKeyBoxProps {
  keyText: string;
  testID?: string;
}

/**
 * The sync key, always visible and never masked (D-03), in the platform monospace face. Groups of 4
 * (the last has 2) are one text node each, with the hyphen attached, in a wrapping row, so a line
 * breaks only between groups. Screen readers get one label that reads every character.
 */
export function SyncKeyBox({ keyText, testID = 'sync-key' }: SyncKeyBoxProps) {
  const { color, space, radius } = useTheme();
  const groups = formatKey(keyText).split('-');
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={spokenKey(keyText)}
      style={{
        backgroundColor: color.bg,
        borderRadius: radius.control,
        padding: space.l,
        flexDirection: 'row',
        flexWrap: 'wrap',
        columnGap: space.s,
      }}
    >
      {groups.map((group, index) => (
        <AppText
          key={index}
          variant="syncKey"
          selectable
          testID="sync-key-group"
          // The hyphen belongs to the end of its group so a copy of the selection keeps it.
          accessible={false}
        >
          {index < groups.length - 1 ? `${group}-` : group}
        </AppText>
      ))}
    </View>
  );
}
