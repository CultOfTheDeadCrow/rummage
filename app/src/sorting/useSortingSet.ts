import { useEffect, useMemo, useState } from 'react';

import { loadCatalog } from '../catalog/loadCatalog';
import { useRepositories } from '../data/RepositoriesProvider';
import type { Catalog, SetPartRecord, SetRecord } from '../data/types';
import { catalogLookup, type CatalogLookup } from './catalogLookup';
import { createSorting, type SortingActions } from './createSorting';
import type { SortingStore } from './store';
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
    };

interface Loaded {
  setNum: string;
  set: SetRecord | null;
  parts: SetPartRecord[];
  catalog: Catalog | null;
  error?: boolean;
}

const LOADING: SortingSetState = { status: 'loading' };

/**
 * Loads a set, its parts and the catalog, and builds the store, the write queue and the tap actions
 * for it. `setNum` null (an invalid route parameter) is 'missing'. A result for another set number
 * counts as still loading, so the previous set never shows under a new route.
 */
export function useSortingSet(setNum: string | null): SortingSetState {
  const { sets, progress, catalog } = useRepositories();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (setNum === null) return;
    let cancelled = false;
    Promise.all([sets.getSet(setNum), sets.loadParts(setNum), loadCatalog(catalog)]).then(
      ([set, parts, cached]) => {
        if (!cancelled) setLoaded({ setNum, set, parts, catalog: cached });
      },
      (e: unknown) => {
        console.warn('Could not load the set:', e);
        // A failed read is not "not on this device": the set is probably still stored.
        if (!cancelled) setLoaded({ setNum, set: null, parts: [], catalog: null, error: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sets, catalog, setNum]);

  const answered = setNum !== null && loaded?.setNum === setNum ? loaded : null;

  return useMemo<SortingSetState>(() => {
    if (setNum === null) return { status: 'missing' };
    if (!answered) return LOADING;
    if (answered.error) return { status: 'failed' };
    const { set, parts } = answered;
    if (!set) return { status: 'missing' };
    const lookup = catalogLookup(answered.catalog);
    if (parts.length === 0) return { status: 'empty', set, lookup };

    const { store, queue, actions } = createSorting(parts, (part, change) =>
      progress.applyChange(
        part.setNum,
        part.partNum,
        part.colorId,
        change,
        new Date().toISOString(),
      ),
    );
    return { status: 'ready', set, parts, store, queue, actions, lookup };
  }, [answered, progress, setNum]);
}
