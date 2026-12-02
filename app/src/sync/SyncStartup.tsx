import { useEffect } from 'react';

import { useRepositories } from '../data/RepositoriesProvider';
import { attachSyncRepositories, getSyncEngine } from './syncEngine';

/** The first screen loads before sync starts (Claude's discretion, 06-05). */
export const SYNC_START_DELAY_MS = 1000;

/**
 * App start-up work of sync. It renders nothing: it attaches storage to the sync engine, then
 * creates the sync key when there is none and syncs, after a short delay so the first screen and an
 * opened set load first. StrictMode's double mount clears the first timer, and the engine's start
 * is single-flight, so one key is created either way.
 */
export function SyncStartup(): null {
  const repositories = useRepositories();

  useEffect(() => {
    attachSyncRepositories(repositories);
    const timer = setTimeout(() => {
      void getSyncEngine().start();
    }, SYNC_START_DELAY_MS);
    return () => clearTimeout(timer);
  }, [repositories]);

  return null;
}
