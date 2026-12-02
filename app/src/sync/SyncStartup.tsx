import { useEffect } from 'react';

import { useRepositories } from '../data/RepositoriesProvider';
import { subscribeLocalChanges } from './changeNotifier';
import { createSyncScheduler } from './scheduler';
import { attachSyncRepositories, getSyncEngine } from './syncEngine';
import { subscribeSyncTriggers } from './triggers';

/** The first screen loads before sync starts (Claude's discretion, 06-05). */
export const SYNC_START_DELAY_MS = 1000;

/**
 * App start-up work of sync. It renders nothing: it attaches storage to the sync engine, then
 * creates the sync key when there is none and syncs, after a short delay so the first screen and an
 * opened set load first. StrictMode's double mount clears the first timer, and the engine's start
 * is single-flight, so one key is created either way.
 *
 * It also owns the debounce (SYNC-08): a local progress write only re-arms a timer here, so no tap
 * ever waits on a sync. Going to the background cancels the debounce and pushes at once, coming back
 * pulls, and coming online syncs (D-21). Every trigger goes through the engine, which makes no
 * request while Sync is off or no key exists (D-11).
 */
export function SyncStartup(): null {
  const repositories = useRepositories();

  useEffect(() => {
    attachSyncRepositories(repositories);
    const timer = setTimeout(() => {
      void getSyncEngine().start();
    }, SYNC_START_DELAY_MS);

    const scheduler = createSyncScheduler({
      run: (reason) => {
        void getSyncEngine().sync(reason);
      },
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    });
    const unsubscribeChanges = subscribeLocalChanges(() => scheduler.changed());
    const unsubscribeTriggers = subscribeSyncTriggers({
      onHidden: () => scheduler.flush('hidden'),
      onVisible: () => void getSyncEngine().sync('resume'),
      onOnline: () => void getSyncEngine().sync('online'),
    });

    return () => {
      clearTimeout(timer);
      unsubscribeChanges();
      unsubscribeTriggers();
      scheduler.cancel();
    };
  }, [repositories]);

  return null;
}
