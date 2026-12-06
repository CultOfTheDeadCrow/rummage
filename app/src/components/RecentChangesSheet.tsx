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
import { HISTORY_PAGE } from '../data/repositories';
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

// What a row needs to know about the part of its entry: its key, and whether and by how much Undo
// would change it. A sync entry names no part and has no Undo (D-15), and a part the store does not
// know cannot be undone: both rows are disabled rather than throwing.
function undoState(
  store: SortingStore,
  entry: ChangeEntry,
): { key: string; delta: number; disabled: boolean } {
  const key = partKey(entry.partNum, entry.colorId);
  if (entry.kind === 'sync') return { key, delta: 0, disabled: true };
  let required = 0;
  let found = 0;
  try {
    required = store.part(key).required;
    found = store.getFound(key);
  } catch {
    // An unknown part: required 0 makes the clamped result equal the count, so Undo is disabled.
  }
  return { key, ...undoChange(entry, found, required) };
}

// True when Undo on this row would change nothing (the same rule the row's button follows).
function undoIsDisabled(store: SortingStore, entry: ChangeEntry): boolean {
  return undoState(store, entry).disabled;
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
  onUndo,
  buttonRef,
}: {
  entry: ChangeEntry;
  first: boolean;
  store: SortingStore;
  onUndo: (entry: ChangeEntry, key: string, delta: number) => void;
  buttonRef: (node: ComponentRef<typeof Pressable> | null) => void;
}) {
  const { color, space } = useTheme();
  const { key, delta, disabled } = undoState(store, entry);
  const text = entryText(entry);
  const isSync = entry.kind === 'sync';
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
      {/* A sync row marks itself with an icon; the words carry the meaning (UI-SPEC Y9). */}
      {isSync ? <Icon name="refresh" size={16} color="textMuted" /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body" numberOfLines={2}>
          {text}
        </AppText>
        <AppText variant="meta" color="textMuted">
          {relativeTime(entry.at, new Date())}
        </AppText>
      </View>
      {isSync ? null : (
        <View style={{ flexShrink: 0 }}>
          <PrimaryButton
            variant="secondary"
            label="Undo"
            accessibilityLabel={`Undo: ${text}`}
            disabled={disabled}
            buttonRef={buttonRef}
            onPress={() => onUndo(entry, key, delta)}
          />
        </View>
      )}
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
  // The next page, read ahead from local storage so Show older appends it with no wait (D-17).
  const [older, setOlder] = useState<ChangeEntry[]>([]);
  // True from a press on Show older until the read of the page after it answers, so the button
  // keeps its place (and its focus) instead of unmounting for that moment.
  const [checking, setChecking] = useState(false);
  // How many rows the list holds: one page at first, a page more per Show older. A reload after a
  // stored write reads that many, so a write elsewhere never shrinks the list.
  const windowRef = useRef(HISTORY_PAGE);
  // Entries undone in this sheet: hidden from every read until their write failed (D-16).
  const removedRef = useRef(new Set<number>());
  const reloadRef = useRef<() => void>(() => undefined);
  const undoButtons = useRef(new Map<number, ComponentRef<typeof Pressable>>());
  const focusAfterUndo = useRef<number | null>(null);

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
      void (async () => {
        try {
          const gone = removedRef.current;
          const want = windowRef.current;
          const read = async (limit: number, beforeId?: number) =>
            (await progress.listChanges(setNum, { limit: limit + gone.size, beforeId }))
              .filter((e) => !gone.has(e.id))
              .slice(0, limit);
          const rows = await read(want);
          const last = rows[rows.length - 1];
          const next = last && rows.length >= want ? await read(HISTORY_PAGE, last.id) : [];
          if (!open || mine !== reads) return;
          setEntries(rows);
          setOlder(next);
          setChecking(false);
        } catch (e: unknown) {
          console.warn('Could not read the change history:', e);
        }
      })();
    };
    reloadRef.current = load;
    load();
    const stop = queue.subscribeStored(load);
    return () => {
      open = false;
      stop();
    };
  }, [progress, setNum, queue]);

  // A failed undo write puts the row back in its place: the store has already reverted the count,
  // and the banner above the list offers the retry (D-16).
  const failures = useSyncExternalStore(queue.subscribeFailures, queue.failures);
  useEffect(() => {
    let restored = false;
    for (const failure of failures) {
      if (failure.change.kind === 'undo' && removedRef.current.delete(failure.change.entryId)) {
        restored = true;
      }
    }
    if (restored) reloadRef.current();
  }, [failures]);

  // Focus after an undo: the Undo of the row that took the removed row's place, or the title when
  // none is left or that row has nothing to undo (a disabled button cannot take focus).
  useEffect(() => {
    const index = focusAfterUndo.current;
    if (index === null || entries === null) return;
    focusAfterUndo.current = null;
    const next = index >= 0 ? entries[index] : undefined;
    const target = next && !undoIsDisabled(store, next) ? undoButtons.current.get(next.id) : null;
    focusNode(target ?? titleRef.current);
  }, [entries, store]);

  const onUndo = (entry: ChangeEntry, key: string, delta: number) => {
    if (!actions.undo(key, delta, entry.id)) return;
    removedRef.current.add(entry.id);
    // The row leaves in the same update as the count (no animation, nothing added at the top).
    focusAfterUndo.current = entries ? entries.findIndex((e) => e.id === entry.id) : null;
    setEntries((list) => list && list.filter((e) => e.id !== entry.id));
  };

  const showOlder = () => {
    if (older.length === 0 || entries === null) return;
    windowRef.current = entries.length + older.length;
    setEntries([...entries, ...older]);
    setOlder([]);
    setChecking(true);
    reloadRef.current();
  };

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
                      onUndo={onUndo}
                      buttonRef={(node) => {
                        if (node) undoButtons.current.set(entry.id, node);
                        else undoButtons.current.delete(entry.id);
                      }}
                    />
                  ))}
                  {older.length > 0 || checking ? (
                    <View style={{ marginTop: space.l, alignItems: 'center' }}>
                      <PrimaryButton
                        variant="secondary"
                        label="Show older"
                        accessibilityLabel={
                          older.length >= HISTORY_PAGE
                            ? 'Show 10 older changes'
                            : 'Show older changes'
                        }
                        onPress={showOlder}
                      />
                    </View>
                  ) : null}
                </ScrollView>
                <AppText variant="meta" color="textMuted" style={{ marginTop: space.s }}>
                  History stays on this device.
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
