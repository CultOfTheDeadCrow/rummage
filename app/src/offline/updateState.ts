import { useSyncExternalStore } from 'react';

// The session state of the "A new version is ready" banner (OFFL-02, D-10). `waiting` is set by the
// service worker registration, `dismissed` by the banner's dismiss control; neither is stored, so a
// later page load shows the banner again while a worker still waits.

/** ready: tap to update; saving: draining the write queues; save-failed: a count did not save. */
export type UpdatePhase = 'ready' | 'saving' | 'save-failed';

export interface UpdateSnapshot {
  visible: boolean;
  phase: UpdatePhase;
}

export interface UpdateState {
  setWaiting(waiting: boolean): void;
  dismiss(): void;
  setPhase(phase: UpdatePhase): void;
  subscribe(cb: () => void): () => void;
  /** A stable object: replaced only when a field changes (useSyncExternalStore). */
  getSnapshot(): UpdateSnapshot;
  isWaiting(): boolean;
}

export function createUpdateState(): UpdateState {
  let waiting = false;
  let dismissed = false;
  let phase: UpdatePhase = 'ready';
  let snapshot: UpdateSnapshot = { visible: false, phase: 'ready' };
  const listeners = new Set<() => void>();

  function publish(): void {
    const visible = waiting && !dismissed;
    if (snapshot.visible === visible && snapshot.phase === phase) return;
    snapshot = { visible, phase };
    listeners.forEach((cb) => cb());
  }

  return {
    setWaiting(value) {
      waiting = value;
      if (!value) phase = 'ready';
      publish();
    },
    dismiss() {
      dismissed = true;
      publish();
    },
    setPhase(value) {
      phase = value;
      publish();
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getSnapshot: () => snapshot,
    isWaiting: () => waiting,
  };
}

/** The app's one update state. */
export const updateState: UpdateState = createUpdateState();

export function useAppUpdate(state: UpdateState = updateState): UpdateSnapshot {
  return useSyncExternalStore(state.subscribe, state.getSnapshot, state.getSnapshot);
}
