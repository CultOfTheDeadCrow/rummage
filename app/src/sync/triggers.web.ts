import type { SyncTriggerHandlers } from './triggers';

// Page lifecycle on the web: `visibilitychange` (read from document.visibilityState, which is what an
// installed iOS app fires when it is swiped away or resumed) and `online`. Guarded so a missing
// document or window (a non-browser render) is a safe no-op.

export function subscribeSyncTriggers(handlers: SyncTriggerHandlers): () => void {
  const cleanups: (() => void)[] = [];

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') handlers.onHidden();
      else if (document.visibilityState === 'visible') handlers.onVisible();
    };
    document.addEventListener('visibilitychange', onVisibility);
    cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const onOnline = () => handlers.onOnline();
    window.addEventListener('online', onOnline);
    cleanups.push(() => window.removeEventListener('online', onOnline));
  }

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}
