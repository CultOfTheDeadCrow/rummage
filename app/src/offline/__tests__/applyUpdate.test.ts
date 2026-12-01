import { unfreezeWrites, writesFrozen } from '../../sorting/queueRegistry';
import { applyUpdate } from '../applyUpdate';
import { createUpdateState } from '../updateState';

// Plan 05-04 (D-10): the update tap drains first, activates second, and a failed save blocks it.

function waitingState() {
  const state = createUpdateState();
  state.setWaiting(true);
  return state;
}

describe('applyUpdate', () => {
  afterEach(() => unfreezeWrites());

  it('activates once, after the drain has finished', async () => {
    const order: string[] = [];
    const drain = jest.fn(async () => {
      await Promise.resolve();
      order.push(writesFrozen() ? 'drain frozen' : 'drain');
      return true;
    });
    const activate = jest.fn(async () => {
      order.push(writesFrozen() ? 'activate frozen' : 'activate');
      return true;
    });
    const state = waitingState();

    await applyUpdate({ drain, activate, state });

    // CR-01: taps are frozen after the first drain, drained again, and stay frozen for the reload.
    expect(order).toEqual(['drain', 'drain frozen', 'activate frozen']);
    expect(activate).toHaveBeenCalledTimes(1);
    expect(state.getSnapshot().phase).toBe('saving');
    expect(writesFrozen()).toBe(true);
  });

  it('a failed save in the frozen drain unfreezes and shows save-failed (CR-01)', async () => {
    const results = [true, false];
    const activate = jest.fn(async () => true);
    const state = waitingState();

    await applyUpdate({ drain: async () => results.shift() ?? true, activate, state });

    expect(activate).not.toHaveBeenCalled();
    expect(writesFrozen()).toBe(false);
    expect(state.getSnapshot().phase).toBe('save-failed');
  });

  it('unfreezes when no worker is waiting any more or the activation throws (CR-01)', async () => {
    await applyUpdate({
      drain: async () => true,
      activate: async () => false,
      state: waitingState(),
    });
    expect(writesFrozen()).toBe(false);

    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await applyUpdate({
      drain: async () => true,
      activate: async () => {
        throw new Error('boom');
      },
      state: waitingState(),
    });
    expect(writesFrozen()).toBe(false);
    warn.mockRestore();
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
    // The first drain is held; the one after the freeze resolves at once.
    const drain = jest.fn((): Promise<boolean> =>
      drain.mock.calls.length === 1
        ? new Promise<boolean>((resolve) => (release = resolve))
        : Promise.resolve(true),
    );
    const activate = jest.fn(async () => true);
    const state = waitingState();

    const first = applyUpdate({ drain, activate, state });
    await applyUpdate({ drain, activate, state });
    release(true);
    await first;

    // One drain before the freeze and one after it: the second tap started neither.
    expect(drain).toHaveBeenCalledTimes(2);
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

  it('a tap on the save-failed banner replays the failed writes before it drains (WR-02)', async () => {
    const order: string[] = [];
    const retry = jest.fn(async () => {
      order.push('retry');
    });
    const drain = jest.fn(async () => {
      order.push('drain');
      return true;
    });
    const state = waitingState();
    state.setPhase('save-failed');

    await applyUpdate({ drain, retry, activate: async () => true, state });

    expect(order).toEqual(['retry', 'drain', 'drain']);
  });

  it('a tap on the ready banner retries nothing (WR-02)', async () => {
    const retry = jest.fn(async () => undefined);

    await applyUpdate({
      drain: async () => true,
      retry,
      activate: async () => true,
      state: waitingState(),
    });

    expect(retry).not.toHaveBeenCalled();
  });
});
