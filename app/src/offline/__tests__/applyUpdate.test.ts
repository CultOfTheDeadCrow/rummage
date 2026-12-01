import { applyUpdate } from '../applyUpdate';
import { createUpdateState } from '../updateState';

// Plan 05-04 (D-10): the update tap drains first, activates second, and a failed save blocks it.

function waitingState() {
  const state = createUpdateState();
  state.setWaiting(true);
  return state;
}

describe('applyUpdate', () => {
  it('activates once, after the drain has finished', async () => {
    const order: string[] = [];
    const drain = jest.fn(async () => {
      await Promise.resolve();
      order.push('drain');
      return true;
    });
    const activate = jest.fn(async () => {
      order.push('activate');
      return true;
    });
    const state = waitingState();

    await applyUpdate({ drain, activate, state });

    expect(order).toEqual(['drain', 'activate']);
    expect(activate).toHaveBeenCalledTimes(1);
    expect(state.getSnapshot().phase).toBe('saving');
  });

  it('shows save-failed and never activates when the drain finds a failed save', async () => {
    const activate = jest.fn(async () => true);
    const state = waitingState();

    await applyUpdate({ drain: async () => false, activate, state });

    expect(activate).not.toHaveBeenCalled();
    expect(state.getSnapshot().phase).toBe('save-failed');
    expect(state.getSnapshot().visible).toBe(true);
  });

  it('a second tap while saving starts neither a drain nor an activation', async () => {
    let release!: (value: boolean) => void;
    const drain = jest.fn(() => new Promise<boolean>((resolve) => (release = resolve)));
    const activate = jest.fn(async () => true);
    const state = waitingState();

    const first = applyUpdate({ drain, activate, state });
    await applyUpdate({ drain, activate, state });
    release(true);
    await first;

    expect(drain).toHaveBeenCalledTimes(1);
    expect(activate).toHaveBeenCalledTimes(1);
  });

  it('hides the banner when no worker is waiting any more', async () => {
    const state = waitingState();

    await applyUpdate({ drain: async () => true, activate: async () => false, state });

    expect(state.isWaiting()).toBe(false);
    expect(state.getSnapshot().visible).toBe(false);
  });

  it('a throw leaves the phase on ready', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const state = waitingState();

    await applyUpdate({
      drain: async () => {
        throw new Error('boom');
      },
      state,
    });

    expect(state.getSnapshot().phase).toBe('ready');
    warn.mockRestore();
  });
});
