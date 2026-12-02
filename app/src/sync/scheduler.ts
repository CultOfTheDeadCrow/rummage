import type { SyncReason } from './syncEngine';

// The sync debounce (SYNC-08, D-21): about 5 s after the last local change, but never later than
// 30 s after the first change nobody has synced yet. Only a timer is ever (re)armed here, so a tap
// never waits on a sync. Timers are injected so the rules run on a fake clock in tests.

/** The trailing debounce after the last local change. */
export const SYNC_DEBOUNCE_MS = 5000;

/** The ceiling: continuous changes still sync this long after the first unsynced one. */
export const SYNC_MAX_WAIT_MS = 30000;

export interface SyncSchedulerDeps {
  /** Runs one sync for the reason. */
  run(reason: SyncReason): void;
  /** The current time in milliseconds. */
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

export interface SyncScheduler {
  /** A local change happened: arms the trailing timer, or re-arms it, never past the ceiling. */
  changed(): void;
  /** Cancels a pending run and runs now with this reason. */
  flush(reason: SyncReason): void;
  /** Cancels a pending run. */
  cancel(): void;
}

export function createSyncScheduler(deps: SyncSchedulerDeps): SyncScheduler {
  const { run, now, setTimer, clearTimer } = deps;
  let timer: unknown = null;
  let hasTimer = false;
  let firstChangeAt = 0;

  function clear(): void {
    if (hasTimer) clearTimer(timer);
    timer = null;
    hasTimer = false;
  }

  return {
    changed() {
      const at = now();
      if (!hasTimer) firstChangeAt = at;
      else clearTimer(timer);
      const delay = Math.max(0, Math.min(SYNC_DEBOUNCE_MS, firstChangeAt + SYNC_MAX_WAIT_MS - at));
      timer = setTimer(() => {
        timer = null;
        hasTimer = false;
        run('debounce');
      }, delay);
      hasTimer = true;
    },
    flush(reason) {
      clear();
      run(reason);
    },
    cancel: clear,
  };
}
