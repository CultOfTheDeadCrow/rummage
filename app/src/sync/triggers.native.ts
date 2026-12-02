import type { SyncTriggerHandlers } from './triggers';

// Native lifecycle triggers (AppState, NetInfo) come with the native builds; until then sync on a
// device runs from the start trigger and the debounce only.
export function subscribeSyncTriggers(handlers: SyncTriggerHandlers): () => void {
  void handlers;
  return () => {};
}
