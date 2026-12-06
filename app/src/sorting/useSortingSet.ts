import { useCallback, useEffect, useMemo, useState } from 'react';

import { loadCatalog } from '../catalog/loadCatalog';
import { useRepositories } from '../data/RepositoriesProvider';
import type { Catalog, PileSort, SetPartRecord, SetRecord } from '../data/types';
import { registerOpenSet } from '../sync/syncBridge';
import { catalogLookup, type CatalogLookup } from './catalogLookup';
import { createSorting, type Sorting, type SortingActions } from './createSorting';
import { registerQueue } from './queueRegistry';
import { partKey, type SortingStore } from './store';
import type { WriteQueue } from './writeQueue';

export type SortingSetState =
  | { status: 'loading' | 'missing' | 'failed' }
  | { status: 'empty'; set: SetRecord; lookup: CatalogLookup }
  | {
      status: 'ready';
      set: SetRecord;
      parts: SetPartRecord[];
      store: SortingStore;
      queue: WriteQueue;
      actions: SortingActions;
      lookup: CatalogLookup;
      /** The stored "Hide found" flag of this set, read with the set (D-13). */
      hideFound: boolean;
      /** Shows the new value at once and stores it in the background. */
      setHideFound(value: boolean): void;
      /** The stored pile order of this set, read with the set; 'catalog' when none is stored (D-18). */
      pileSort: PileSort;
      /** Shows the new order at once and stores it in the background. */
      setPileSort(sort: PileSort): void;
      /**
       * Counts how many times a sync merge changed counts of this set while it was open. The screen
       * announces the change to screen readers; the tiles already follow through the store (D-14).
       */
      remoteUpdate: number;
      /**
       * True once a sync removed this set on another device while it was open (Y12). The screen then
       * shows the removed message with the Back control, and `actions` change nothing.
       */
      removedElsewhere: boolean;
    };

interface Loaded {
  setNum: string;
  set: SetRecord | null;
  parts: SetPartRecord[];
  catalog: Catalog | null;
  hideFound: boolean;
  pileSort: PileSort;
  /** Built once, here in the load effect: present when the set exists and has parts. */
  sorting: Sorting | null;
  error?: boolean;
}

const LOADING: SortingSetState = { status: 'loading' };

// The actions of a set that was removed on another device: every call does nothing (Y12).
const NO_ACTIONS: SortingActions = {
  step: () => undefined,
  fill: () => undefined,
  undo: () => false,
};

/**
 * Loads a set, its parts and the catalog, and builds the store, the write queue and the tap actions
 * for it once per load (and disposes them when the load is replaced or the screen goes away). `setNum` null (an invalid route parameter) is 'missing'. A result for another set number
 * counts as still loading, so the previous set never shows under a new route.
 */
export function useSortingSet(setNum: string | null): SortingSetState {
  const { sets, progress, catalog, ui } = useRepositories();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // The value the user last chose on this screen; it wins over the stored one for the session, also
  // when storing it fails (UI-SPEC S5).
  const [chosen, setChosen] = useState<{ setNum: string; value: boolean } | null>(null);
  const [chosenSort, setChosenSort] = useState<{ setNum: string; value: PileSort } | null>(null);

  useEffect(() => {
    if (setNum === null) return;
    let cancelled = false;
    // The switch is read with the set so it never shows an unknown state. A failed read of it must
    // not keep the set closed: the switch then starts off.
    const readHideFound = ui.getHideFound(setNum).catch((e: unknown) => {
      console.warn('Could not read Hide found:', e);
      return false;
    });
    // The same for the pile order: a failed read starts at the catalog order.
    const readPileSort = ui.getPileSort(setNum).catch((e: unknown): PileSort => {
      console.warn('Could not read the pile order:', e);
      return 'catalog';
    });
    // The failure handler comes last, so that a rejected read and a throw while building the
    // sorting both end in the failed state instead of a permanent 'loading' (WR-02).
    Promise.all([
      sets.getSet(setNum),
      sets.loadParts(setNum),
      loadCatalog(catalog),
      readHideFound,
      readPileSort,
    ])
      .then(([set, parts, cached, hideFound, pileSort]) => {
        if (cancelled) return;
        // Built here and only here (WR-04): an effect runs once per load, a render or a memo may run
        // twice (StrictMode), and every extra build would own a second store and write queue.
        const built =
          set && parts.length > 0
            ? createSorting(parts, (part, change) =>
                progress.applyChange(
                  part.setNum,
                  part.partNum,
                  part.colorId,
                  change,
                  new Date().toISOString(),
                ),
              )
            : null;
        setLoaded({ setNum, set, parts, catalog: cached, hideFound, pileSort, sorting: built });
      })
      .catch((e: unknown) => {
        console.warn('Could not load the set:', e);
        // A failed read is not "not on this device": the set is probably still stored.
        if (!cancelled) {
          setLoaded({
            setNum,
            set: null,
            parts: [],
            catalog: null,
            hideFound: false,
            pileSort: 'catalog',
            sorting: null,
            error: true,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sets, progress, catalog, ui, setNum]);

  // The sorting object lives as long as the load that built it: when another set loads or the screen
  // goes away its timers are cancelled.
  const loadedSorting = loaded?.sorting ?? null;
  // Its write queue is registered for the update banner's drain (D-10) and stays registered after the
  // screen is left until its writes are stored, so a Reload from another screen cannot drop a count.
  useEffect(() => {
    if (!loadedSorting) return;
    const unregister = registerQueue(loadedSorting.queue);
    return () => {
      loadedSorting.store.dispose();
      void loadedSorting.queue.idle().then(unregister);
    };
  }, [loadedSorting]);

  // A sync merge that changed counts of this open set (D-14): the new counts go into the store, which
  // updates the tiles, rings and footer in place, and the counter below tells the screen to announce it.
  // Registered only for a built sorting, and unregistered when it is replaced or the screen goes away.
  const loadedSetNum = loaded?.setNum ?? null;
  // A removal elsewhere ends the visit: nothing may be written for a set that is gone.
  const [remote, setRemote] = useState<{
    sorting: Sorting;
    updates: number;
    removed: boolean;
  } | null>(null);
  useEffect(() => {
    if (!loadedSorting || loadedSetNum === null) return;
    const { store } = loadedSorting;
    return registerOpenSet(loadedSetNum, (event) => {
      if (event.kind === 'removed') {
        setRemote((prev) => ({
          sorting: loadedSorting,
          updates: prev?.sorting === loadedSorting ? prev.updates : 0,
          removed: true,
        }));
        return;
      }
      for (const p of event.changed) store.applyRemote(partKey(p.partNum, p.colorId), p.found);
      setRemote((prev) => ({
        sorting: loadedSorting,
        updates: (prev?.sorting === loadedSorting ? prev.updates : 0) + 1,
        removed: prev?.sorting === loadedSorting && prev.removed,
      }));
    });
  }, [loadedSorting, loadedSetNum]);
  const remoteNow = remote !== null && remote.sorting === loadedSorting ? remote : null;
  const remoteUpdate = remoteNow?.updates ?? 0;
  const removedElsewhere = remoteNow?.removed ?? false;

  const answered = setNum !== null && loaded?.setNum === setNum ? loaded : null;

  const hideFound =
    chosen !== null && chosen.setNum === setNum ? chosen.value : (answered?.hideFound ?? false);

  const setHideFound = useCallback(
    (value: boolean) => {
      if (setNum === null) return;
      setChosen({ setNum, value });
      ui.setHideFound(setNum, value).catch((e: unknown) => {
        console.warn('Could not store Hide found:', e);
      });
    },
    [ui, setNum],
  );

  const pileSort =
    chosenSort !== null && chosenSort.setNum === setNum
      ? chosenSort.value
      : (answered?.pileSort ?? 'catalog');

  const setPileSort = useCallback(
    (value: PileSort) => {
      if (setNum === null) return;
      setChosenSort({ setNum, value });
      ui.setPileSort(setNum, value).catch((e: unknown) => {
        console.warn('Could not store the pile order:', e);
      });
    },
    [ui, setNum],
  );

  // A pure mapping of the loaded record; the switch below is layered on top so toggling it never
  // rebuilds anything.
  const base = useMemo<SortingSetState>(() => {
    if (setNum === null) return { status: 'missing' };
    if (!answered) return LOADING;
    if (answered.error) return { status: 'failed' };
    const { set, parts } = answered;
    if (!set) return { status: 'missing' };
    const lookup = catalogLookup(answered.catalog);
    if (parts.length === 0) return { status: 'empty', set, lookup };
    if (!answered.sorting) return { status: 'failed' };

    const { store, queue, actions } = answered.sorting;
    return {
      status: 'ready',
      set,
      parts,
      store,
      queue,
      actions,
      lookup,
      hideFound: false,
      setHideFound: () => undefined,
      pileSort: 'catalog',
      setPileSort: () => undefined,
      remoteUpdate: 0,
      removedElsewhere: false,
    };
  }, [answered, setNum]);

  return useMemo<SortingSetState>(
    () =>
      base.status === 'ready'
        ? {
            ...base,
            actions: removedElsewhere ? NO_ACTIONS : base.actions,
            hideFound,
            setHideFound,
            pileSort,
            setPileSort,
            remoteUpdate,
            removedElsewhere,
          }
        : base,
    [base, hideFound, setHideFound, pileSort, setPileSort, remoteUpdate, removedElsewhere],
  );
}
