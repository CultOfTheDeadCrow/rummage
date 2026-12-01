import { drainAll, freezeWrites, unfreezeWrites } from '../sorting/queueRegistry';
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
 *
 * Taps stay live during the first drain; then count writes are frozen and drained again, so no tap
 * lands between the last drain and the reload (CR-01). The controllerchange handler drains a final
 * time before it reloads. Every way out that does not reload lets taps through again.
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
    freezeWrites();
    if (!(await drain())) {
      unfreezeWrites();
      state.setPhase('save-failed');
      return;
    }
    if (!(await activate())) {
      unfreezeWrites();
      state.setWaiting(false);
    }
  } catch (error) {
    unfreezeWrites();
    console.warn('Could not apply the update:', error);
    state.setPhase('ready');
  }
}
