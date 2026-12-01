import { drainAll } from '../sorting/queueRegistry';
import { activateWaitingWorker } from './serviceWorker';
import { updateState, type UpdateState } from './updateState';

export interface ApplyUpdateDeps {
  drain?: () => Promise<boolean>;
  activate?: () => Promise<boolean>;
  state?: UpdateState;
}

/**
 * The update banner's tap (D-10): store every queued count first, then let the waiting worker take
 * over; the page reloads once when it has. A failed save blocks the update, so a reload can never
 * cost a count. A second tap while one is running does nothing.
 */
export async function applyUpdate(deps: ApplyUpdateDeps = {}): Promise<void> {
  const drain = deps.drain ?? drainAll;
  const activate = deps.activate ?? activateWaitingWorker;
  const state = deps.state ?? updateState;
  if (state.getSnapshot().phase === 'saving') return;
  state.setPhase('saving');
  try {
    if (!(await drain())) {
      state.setPhase('save-failed');
      return;
    }
    if (!(await activate())) state.setWaiting(false);
  } catch (error) {
    console.warn('Could not apply the update:', error);
    state.setPhase('ready');
  }
}
