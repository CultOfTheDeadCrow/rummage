import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentRef,
} from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { PileSort, SetRecord } from '../../data/types';
import { isValidSetNum } from '../../catalog/setNum';
import { useRepositories } from '../../data/RepositoriesProvider';
import { AppText } from '../../components/AppText';
import { BackButton } from '../../components/BackButton';
import { Banner } from '../../components/Banner';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FooterBar } from '../../components/FooterBar';
import { focusNode, focusNodeWhenReady } from '../../components/focusNode';
import { PartDetailModal } from '../../components/PartDetailModal';
import { PileDoneBanner, PileHeader } from '../../components/PileHeader';
import { PileRail } from '../../components/PileRail';
import { RecentChangesSheet } from '../../components/RecentChangesSheet';
import { UpdateBanner } from '../../components/UpdateBanner';
import { SortingGrid } from '../../components/SortingGrid';
import { SortingHeader } from '../../components/SortingHeader';
import {
  columnsFor,
  contentWidthFor,
  flatten,
  gridSidePadding,
  type PileItem,
} from '../../sorting/flatten';
import { formatCount } from '../../format';
import { getOfflineDownloads } from '../../offline/offlineDownloads';
import { resetPartDetail } from '../../sorting/partDetail';
import { initialPile, PILE_SORT_LABELS, railOrder } from '../../sorting/piles';
import { trackWrite } from '../../sorting/queueRegistry';
import { partKey } from '../../sorting/store';
import { useReducedMotion } from '../../sorting/useReducedMotion';
import { useSortingSet, type SortingSetState } from '../../sorting/useSortingSet';
import type { WriteQueue } from '../../sorting/writeQueue';
import { useScreenTopPadding } from '../../theme/screenTop';
import { sorting } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

// D-02: while a write has failed the count on screen is the stored one, and this banner says so.
// It sits in the layout flow below the grid, never over a tile; one tap re-applies the failed
// changes once, in order.
function SaveFailureBanner({
  queue,
  padLeft,
  padRight,
}: {
  queue: WriteQueue;
  padLeft: number;
  padRight: number;
}) {
  const { space } = useTheme();
  const failures = useSyncExternalStore(queue.subscribeFailures, queue.failures);
  if (failures.length === 0) return null;
  return (
    <View
      style={{
        marginLeft: padLeft,
        marginRight: padRight,
        marginTop: space.s,
        marginBottom: space.s,
      }}
    >
      <Banner
        tone="danger"
        title="Couldn't save. Tap to retry."
        onPress={() => void queue.retry()}
      />
    </View>
  );
}

const REMOVE_FAILED = "Couldn't remove this set. Nothing was changed. Try again.";

// Remove set (SETS-05, D-06 to D-08): the "More actions" menu opens a confirm dialog that names the
// set and the counts that will be lost; confirming tombstones the set and returns to the Sets tab.
// Used by the ready screen and by the no-parts screen, so a set can always be removed once loaded.
// Order in `confirm`: cancel the set's download, remove the set, then drop the images no other set uses.
function useRemoveSet(setNum: string, name: string) {
  const { sets } = useRepositories();
  const router = useRouter();
  const moreButton = useRef<ComponentRef<typeof Pressable>>(null);
  // The counts at the moment the dialog opened; null while it is closed.
  const [counts, setCounts] = useState<{ found: number; required: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = useCallback((found: number, required: number) => {
    setError(null);
    setCounts({ found, required });
  }, []);

  const cancel = useCallback(() => {
    setCounts(null);
    setError(null);
    // Retried until the dialog's fade-out has ended and its focus trap has let go.
    focusNodeWhenReady(() => moreButton.current, 20);
  }, []);

  const confirm = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      // Never throws; resolves once nothing of this set's download is in flight (UI-SPEC P4).
      await getOfflineDownloads().cancel(setNum);
      let removed;
      try {
        removed = await sets.removeSet(setNum, new Date().toISOString());
      } catch (e) {
        // Nothing was removed: the set stays, so its download (and its Retry) comes back (WR-05).
        getOfflineDownloads().restore(setNum);
        throw e;
      }
      // Not awaited and never throws: a failed delete is retried by the sweep on the next start.
      if (removed) void getOfflineDownloads().dropImages(removed.unusedImageUrls);
      router.replace('/');
    } catch (e) {
      console.warn('Could not remove the set:', e);
      setError(REMOVE_FAILED);
      setBusy(false);
    }
  }, [sets, setNum, router]);

  const body =
    counts !== null && counts.found > 0
      ? `Your found counts (${formatCount(counts.found)} of ${formatCount(counts.required)}) will be deleted from this device. This can't be undone.`
      : "This set will be removed from this device. This can't be undone.";

  const dialog = (
    <ConfirmDialog
      visible={counts !== null}
      title={`Remove ${setNum} ${name}?`}
      body={body}
      confirmLabel="Remove set"
      busyLabel="Removing…"
      busy={busy}
      error={error}
      onCancel={cancel}
      onConfirm={() => void confirm()}
    />
  );
  return { open, moreButton, dialog };
}

type ReadySet = Extract<SortingSetState, { status: 'ready' }>;

// The part of the screen that exists once the set is loaded: the rail, the pile view and the footer.
// The pile on screen and the rail order live here. The order is frozen on entry and on every
// selection, never re-sorted while counting, so a chip never jumps under the finger (UI-SPEC Layout
// shell).
function SortingScreen({ ready }: { ready: ReadySet }) {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { sets } = useRepositories();
  const { set, parts, store, lookup } = ready;
  const setNum = set.setNum;
  const remove = useRemoveSet(setNum, set.name);

  const [nav, setNav] = useState(() => ({
    pile: initialPile(set.piles, set.currentPile, lookup.familyOrder),
    order: railOrder(store.pileTotals(), lookup.familyOrder, ready.pileSort, lookup.familyName),
  }));
  const { pile, order } = nav;

  // The "Recent changes" sheet (D-05). Closing it returns focus to the button that opened it.
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyButton = useRef<ComponentRef<typeof Pressable>>(null);
  const closeHistory = useCallback(() => {
    setHistoryOpen(false);
    // After the sheet has unmounted, so the browser does not hand focus back to the page body.
    setTimeout(() => focusNode(historyButton.current), 0);
  }, []);

  // From 1000 px wide the rail is a column beside the grid (iPad, SORT-08, D-19); below that it is a
  // scroller above it. Both follow the window live, so rotation and split view switch at once, and
  // the column count is recomputed with the side rail's width. The screen uses the full window width
  // (UI-SPEC Deviation 5).
  const railOnSide = width >= sorting.railSideMinWidth;
  const pad = gridSidePadding(insets);
  const contentWidth = contentWidthFor(width, insets, railOnSide);
  const columns = columnsFor(contentWidth);
  const tileWidth = (contentWidth - space.m * (columns - 1)) / columns;

  const hideFound = ready.hideFound;
  const setHideFound = ready.setHideFound;
  const pileSort = ready.pileSort;
  const setPileSort = ready.setPileSort;

  // Under reduced motion a completed part moves without the fade (D-09).
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    store.setReducedMotion(reducedMotion);
  }, [store, reducedMotion]);

  // The pile on screen decides which parts wait for the move timer; leaving it applies them.
  useEffect(() => {
    store.setActivePile(pile);
  }, [store, pile]);
  useEffect(() => () => store.dispose(), [store]);
  // The part detail never outlives the screen or the set it was opened on (D-19).
  useEffect(() => resetPartDetail, [store]);

  // The shown pile is stored whenever it changes, so the set reopens on it (D-14). A failed save keeps
  // the session value and shows nothing (UI-SPEC S6 error); it is only logged.
  useEffect(() => {
    if (pile === null) return;
    // Tracked, so an update's Reload right after a pile change still stores the pile (D-11).
    trackWrite(
      sets.setCurrentPile(setNum, pile).catch((e: unknown) => {
        console.warn('Could not store the current pile:', e);
      }),
    );
  }, [sets, setNum, pile]);

  const selectPile = useCallback(
    (familyId: string) => {
      if (familyId === nav.pile) return;
      // Leaving a pile applies its waiting moves first, then the rail order is frozen anew.
      store.setActivePile(familyId);
      setNav({
        pile: familyId,
        order: railOrder(store.pileTotals(), lookup.familyOrder, pileSort, lookup.familyName),
      });
    },
    [nav.pile, store, lookup, pileSort],
  );

  // What the screen reader hears: the choice of order (UI-SPEC Y10) or, when a sync merge changed
  // counts after that choice, the live update (UI-SPEC Y12). The region below stays mounted so the
  // change of its text is announced. `at` is the merge count when the order was chosen, so a later
  // merge wins without an effect setting state. The tiles, rings and footer follow a merge in place
  // through the store; only screen readers need telling, with no toast and no focus move.
  const [sortNote, setSortNote] = useState<{ text: string; at: number } | null>(null);
  const announcement =
    ready.remoteUpdate > (sortNote?.at ?? 0)
      ? 'Counts updated from another device.'
      : (sortNote?.text ?? '');

  // Choosing an order is an explicit action, so it applies at once: the rail re-sorts and the
  // selected pile stays (D-18, UI-SPEC Y10). The choice is stored by the hook.
  const onPileSort = useCallback(
    (sort: PileSort) => {
      setPileSort(sort);
      setSortNote({ text: `Piles sorted: ${PILE_SORT_LABELS[sort]}`, at: ready.remoteUpdate });
      setNav((prev) => ({
        pile: prev.pile,
        order: railOrder(store.pileTotals(), lookup.familyOrder, sort, lookup.familyName),
      }));
    },
    [setPileSort, store, lookup, ready.remoteUpdate],
  );

  // The rows are recomputed only when something moved (structure version), the column count, the
  // switch or the pile changed, never on a plain tap (D-08).
  const structureVersion = useSyncExternalStore(store.subscribeStructure, store.structureVersion);

  // A change of the column count or of the rail's place applies every waiting move at once (D-09);
  // the flush bumps the structure version, which recomputes the rows.
  useEffect(() => {
    store.flushPending();
  }, [store, columns, railOnSide]);

  const rows = useMemo(() => {
    if (pile === null) return [];
    const items: PileItem[] = parts
      .filter((p) => p.familyId === pile)
      .map((p) => {
        const key = partKey(p.partNum, p.colorId);
        return {
          key,
          categoryId: p.categoryId,
          sizeKey: p.sizeKey,
          name: p.name,
          partNum: p.partNum,
          colorName: p.colorName,
          colorId: p.colorId,
          complete: store.isComplete(key),
        };
      });
    return flatten(items, columns, { lookup, hideFound, pendingIds: store.pendingKeys() });
    // structureVersion is the trigger: the store's pending keys and counts are read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, parts, lookup, pile, columns, hideFound, structureVersion]);

  // A Hide found toggle applies every waiting move first, so the rows do not mix the two.
  const onToggleHideFound = useCallback(
    (value: boolean) => {
      store.flushPending();
      setHideFound(value);
    },
    [store, setHideFound],
  );

  // A family the catalog does not know takes its swatch from its first part's colour.
  const chipProps = useCallback(
    (familyId: string) => ({
      name: lookup.familyName(familyId),
      swatchHex:
        lookup.familySwatchHex(familyId) ??
        parts.find((p) => p.familyId === familyId)?.colorHex ??
        null,
      store,
    }),
    [lookup, parts, store],
  );

  const rail = (
    <PileRail
      order={order}
      selected={pile}
      orientation={railOnSide ? 'vertical' : 'horizontal'}
      chipProps={chipProps}
      onSelect={selectPile}
      animateScroll={!reducedMotion}
    />
  );

  const pileView = (
    <View style={{ flex: 1, marginTop: space.m }}>
      <SortingGrid
        rows={rows}
        columns={columns}
        tileWidth={tileWidth}
        padLeft={pad.left}
        padRight={pad.right}
        store={store}
        actions={ready.actions}
        scrollResetKey={pile}
        header={
          pile === null ? null : (
            <PileHeader
              store={store}
              familyId={pile}
              name={lookup.familyName(pile)}
              hideFound={hideFound}
              onToggleHideFound={onToggleHideFound}
              banner={
                <PileDoneBanner store={store} familyId={pile} name={lookup.familyName(pile)} />
              }
            />
          )
        }
      />
      <UpdateBanner style={{ marginLeft: pad.left, marginRight: pad.right, marginTop: space.s }} />
      <SaveFailureBanner queue={ready.queue} padLeft={pad.left} padRight={pad.right} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <SortingHeader
        name={set.name}
        setNum={setNum}
        store={store}
        onHistory={() => setHistoryOpen(true)}
        historyButtonRef={historyButton}
        onRemove={() => {
          const { found, required } = store.setTotals();
          remove.open(found, required);
        }}
        moreButtonRef={remove.moreButton}
        pileSort={pileSort}
        onPileSort={onPileSort}
      />

      {/* Screen readers only: a 1 px clipped box, so nothing shows and nothing moves. */}
      <View
        aria-live="polite"
        accessibilityLiveRegion="polite"
        pointerEvents="none"
        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}
      >
        {announcement === '' ? null : <AppText variant="meta">{announcement}</AppText>}
      </View>

      {/* One tree for both layouts, so a rotation moves the rail without remounting the grid. */}
      <View style={{ flex: 1, flexDirection: railOnSide ? 'row' : 'column' }}>
        {rail}
        {railOnSide ? null : (
          <View style={{ height: 1, backgroundColor: color.border, marginTop: space.l }} />
        )}
        {pileView}
      </View>

      {pile === null ? null : (
        <FooterBar
          store={store}
          familyId={pile}
          pileName={lookup.familyName(pile)}
          order={order}
          nameOf={lookup.familyName}
          onNext={selectPile}
        />
      )}

      <RecentChangesSheet
        visible={historyOpen}
        setNum={setNum}
        onClose={closeHistory}
        store={store}
        actions={ready.actions}
        queue={ready.queue}
      />
      <PartDetailModal store={store} actions={ready.actions} queue={ready.queue} lookup={lookup} />
      {remove.dialog}
    </View>
  );
}

// The set has no parts to sort: the header without a ring, the message, and the same Remove set flow.
function EmptySet({ set, headerPaddingX }: { set: SetRecord; headerPaddingX: number }) {
  const { color, space } = useTheme();
  const remove = useRemoveSet(set.setNum, set.name);
  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <SortingHeader
        name={set.name}
        setNum={set.setNum}
        onRemove={() => remove.open(set.partsFound, set.partsRequired)}
        moreButtonRef={remove.moreButton}
      />
      <AppText
        variant="body"
        color="textMuted"
        style={{ marginTop: space.xxl, marginHorizontal: headerPaddingX }}
      >
        This set has no parts to sort.
      </AppText>
      {remove.dialog}
    </View>
  );
}

// The sorting screen (D-13). Until the set is loaded only Back and the background show, so the
// not-found message never flashes; once it is, the screen below takes over.
export default function SetScreen() {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
  const topPadding = useScreenTopPadding('header');
  const params = useLocalSearchParams<{ setNum?: string | string[] }>();
  const raw = Array.isArray(params.setNum) ? params.setNum[0] : params.setNum;
  const setNum = isValidSetNum(raw) ? raw : null;
  const state = useSortingSet(setNum);

  // A set removed on another device while it was open (Y12): the message below replaces the screen.
  const removedElsewhere = state.status === 'ready' && state.removedElsewhere;
  if (state.status === 'ready' && !removedElsewhere) {
    return <SortingScreen key={state.set.setNum} ready={state} />;
  }

  const headerPaddingX = Math.max(space.screenX, insets.left, insets.right);

  if (state.status === 'empty') return <EmptySet set={state.set} headerPaddingX={headerPaddingX} />;

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: headerPaddingX,
          paddingTop: topPadding,
        }}
      >
        <BackButton />
      </View>

      {state.status === 'missing' ? (
        <AppText
          variant="body"
          color="textMuted"
          style={{ marginTop: space.xxl, marginHorizontal: headerPaddingX }}
        >
          {"This set isn't on this device."}
        </AppText>
      ) : null}

      {removedElsewhere ? (
        <AppText
          variant="body"
          color="textMuted"
          style={{ marginTop: space.xxl, marginHorizontal: headerPaddingX }}
        >
          This set was removed on another device.
        </AppText>
      ) : null}

      {state.status === 'failed' ? (
        <AppText
          variant="body"
          color="textMuted"
          style={{ marginTop: space.xxl, marginHorizontal: headerPaddingX }}
        >
          {"Couldn't read this set. Your data is not deleted. Go back and open it again."}
        </AppText>
      ) : null}
    </View>
  );
}
