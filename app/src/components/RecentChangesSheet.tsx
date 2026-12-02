import { useEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRepositories } from '../data/RepositoriesProvider';
import type { ChangeEntry } from '../data/types';
import { useReducedMotion } from '../sorting/useReducedMotion';
import { entryText, relativeTime, undoChange } from '../sorting/history';
import type { SortingActions } from '../sorting/createSorting';
import { partKey, type SortingStore } from '../sorting/store';
import type { WriteQueue } from '../sorting/writeQueue';
import { layout } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Banner } from './Banner';
import { focusNode } from './focusNode';
import { Icon } from './Icon';
import { PrimaryButton } from './PrimaryButton';

export interface RecentChangesSheetProps {
  visible: boolean;
  setNum: string;
  onClose: () => void;
  store: SortingStore;
  actions: SortingActions;
  queue: WriteQueue;
}

// What the sheet needs to know about the part of one entry: its key and how many it needs. A part
// the store does not know cannot be undone, so its row is disabled rather than throwing.
function requiredOf(store: SortingStore, entry: ChangeEntry): { key: string; required: number } {
  const key = partKey(entry.partNum, entry.colorId);
  try {
    return { key, required: store.part(key).required };
  } catch {
    return { key, required: 0 };
  }
}

// The same banner as the grid's, above the list, while a write has failed (D-02). The sheet stays
// open; one tap re-applies the failed changes once.
function FailureBanner({ queue }: { queue: WriteQueue }) {
  const { space } = useTheme();
  const failures = useSyncExternalStore(queue.subscribeFailures, queue.failures);
  if (failures.length === 0) return null;
  return (
    <View style={{ marginBottom: space.s }}>
      <Banner
        tone="danger"
        title="Couldn't save. Tap to retry."
        onPress={() => void queue.retry()}
      />
    </View>
  );
}

function ChangeRow({
  entry,
  first,
  store,
  actions,
  onUndone,
}: {
  entry: ChangeEntry;
  first: boolean;
  store: SortingStore;
  actions: SortingActions;
  onUndone: (entryId: number) => void;
}) {
  const { color, space } = useTheme();
  const { key, required } = requiredOf(store, entry);
  const { delta, disabled } = undoChange(entry, store.getFound(key), required);
  const text = entryText(entry);
  return (
    <View
      testID={`change-row-${entry.id}`}
      style={{
        minHeight: 56,
        paddingVertical: space.l,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.l,
        ...(first ? null : { borderTopWidth: 1, borderTopColor: color.border }),
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body" numberOfLines={2}>
          {text}
        </AppText>
        <AppText variant="meta" color="textMuted">
          {relativeTime(entry.at, new Date())}
        </AppText>
      </View>
      <View style={{ flexShrink: 0 }}>
        <PrimaryButton
          variant="secondary"
          label="Undo"
          accessibilityLabel={`Undo: ${text}`}
          disabled={disabled}
          onPress={() => {
            actions.undo(key, delta, entry.id);
            onUndone(entry.id);
          }}
        />
      </View>
    </View>
  );
}

// The open sheet. It exists only while the sheet is open, so every opening starts from the header
// alone and reads the list from storage again.
function SheetBody({
  setNum,
  onClose,
  store,
  actions,
  queue,
}: Omit<RecentChangesSheetProps, 'visible'>) {
  const { color, radius, space, size } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { progress } = useRepositories();
  // null until the first read of the storage answers: the sheet then shows its header only.
  const [entries, setEntries] = useState<ChangeEntry[] | null>(null);

  // The sheet slides up over 200 ms; under reduced motion it is simply there (UI-SPEC).
  const reducedMotion = useReducedMotion();
  const [slide] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reducedMotion) {
      slide.setValue(0);
      return;
    }
    const animation = Animated.timing(slide, {
      toValue: 0,
      duration: 200,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [slide, reducedMotion]);

  // Focus moves to the title on open (web: after the Modal's own focus trap has placed focus).
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    const timer = setTimeout(() => focusNode(titleRef.current), 0);
    return () => clearTimeout(timer);
  }, []);

  // Counts shown change with every tap and undo, so the Undo buttons re-evaluate against them.
  useSyncExternalStore(store.subscribeTotals, store.totalsVersion);

  // Opening reads the list from storage; every stored write reads it again. An answer that is not
  // the latest, or that arrives after closing, is ignored.
  useEffect(() => {
    let open = true;
    let reads = 0;
    const load = () => {
      const mine = ++reads;
      progress.listChanges(setNum).then(
        (list) => {
          if (open && mine === reads) setEntries(list);
        },
        (e: unknown) => {
          console.warn('Could not read the change history:', e);
        },
      );
    };
    load();
    const stop = queue.subscribeStored(load);
    return () => {
      open = false;
      stop();
    };
  }, [progress, setNum, queue]);

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      {/* The scrim is the bg colour at 70%, a momentary overlay; it is not a control, so it stays
            out of the tab order and the accessibility tree (Close is the labelled way out). */}
      <Pressable
        testID="recent-changes-scrim"
        accessible={false}
        focusable={false}
        importantForAccessibility="no"
        onPress={onClose}
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: color.bg,
          opacity: 0.7,
        }}
      />
      <Animated.View
        style={{
          transform: [
            { translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) },
          ],
          alignSelf: 'center',
          width: '100%',
          maxWidth: layout.contentMax,
          maxHeight: height * 0.7,
          backgroundColor: color.surface,
          borderTopLeftRadius: radius.card,
          borderTopRightRadius: radius.card,
          padding: space.xxl,
          paddingBottom: space.xxl + insets.bottom,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: space.s,
          }}
        >
          <AppText
            ref={titleRef}
            tabIndex={-1}
            variant="section"
            role="heading"
            aria-level={2}
            style={{ flex: 1 }}
          >
            Recent changes
          </AppText>
          <Pressable
            role="button"
            accessibilityRole="button"
            aria-label="Close recent changes"
            accessibilityLabel="Close recent changes"
            onPress={onClose}
            style={{
              width: size.touch,
              height: size.touch,
              marginRight: -space.m,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="close" size={20} />
          </Pressable>
        </View>

        {entries === null ? null : (
          <>
            <FailureBanner queue={queue} />
            {entries.length === 0 ? (
              <AppText variant="body" color="textMuted" style={{ paddingVertical: space.l }}>
                No changes yet.
              </AppText>
            ) : (
              <>
                <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
                  {entries.map((entry, index) => (
                    <ChangeRow
                      key={entry.id}
                      entry={entry}
                      first={index === 0}
                      store={store}
                      actions={actions}
                      onUndone={(id) =>
                        setEntries((list) => list && list.filter((e) => e.id !== id))
                      }
                    />
                  ))}
                </ScrollView>
                <AppText variant="caption" color="textMuted" style={{ marginTop: space.s }}>
                  Showing the last 10 changes for this set.
                </AppText>
              </>
            )}
          </>
        )}
      </Animated.View>
    </View>
  );
}

// The last changes of the set, newest first, each with Undo (D-05 to D-07). Local only: the entries
// are read from this device's storage and nothing here sends them anywhere.
export function RecentChangesSheet({ visible, onClose, ...rest }: RecentChangesSheetProps) {
  return (
    <Modal transparent animationType="none" visible={visible} onRequestClose={onClose}>
      {visible ? <SheetBody onClose={onClose} {...rest} /> : null}
    </Modal>
  );
}
