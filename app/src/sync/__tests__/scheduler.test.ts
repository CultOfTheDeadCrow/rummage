import { createSyncScheduler, SYNC_DEBOUNCE_MS, SYNC_MAX_WAIT_MS } from '../scheduler';
import type { SyncReason } from '../syncEngine';

// The debounce on a fake clock whose timers fire only when the test advances time (SYNC-08, D-21).

function setup() {
  let clock = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const runs: { reason: SyncReason; at: number }[] = [];
  const scheduler = createSyncScheduler({
    run: (reason) => {
      runs.push({ reason, at: clock });
    },
    now: () => clock,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: clock + ms, fn });
      return id;
    },
    clearTimer: (handle) => {
      timers.delete(handle as number);
    },
  });
  function advance(ms: number) {
    const target = clock + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, t]) => t.at <= target)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      clock = due[1].at;
      due[1].fn();
    }
    clock = target;
  }
  return { scheduler, runs, advance, pending: () => timers.size };
}

describe('constants', () => {
  it('debounces 5 s and waits at most 30 s', () => {
    expect(SYNC_DEBOUNCE_MS).toBe(5000);
    expect(SYNC_MAX_WAIT_MS).toBe(30000);
  });
});

describe('createSyncScheduler', () => {
  it('runs once, 5,000 ms after one change, with reason debounce', () => {
    const { scheduler, runs, advance } = setup();
    scheduler.changed();
    advance(4999);
    expect(runs).toEqual([]);
    advance(1);
    expect(runs).toEqual([{ reason: 'debounce', at: 5000 }]);
    advance(60_000);
    expect(runs).toHaveLength(1);
  });

  it('restarts the 5 s wait on every change', () => {
    const { scheduler, runs, advance } = setup();
    scheduler.changed();
    advance(3000);
    scheduler.changed();
    advance(3000);
    expect(runs).toEqual([]);
    advance(2000);
    expect(runs).toEqual([{ reason: 'debounce', at: 8000 }]);
  });

  it('a change every second runs once at 30,000 ms after the first, then starts a new window', () => {
    const { scheduler, runs, advance } = setup();
    for (let i = 0; i < 30; i += 1) {
      scheduler.changed();
      advance(1000);
    }
    expect(runs).toEqual([{ reason: 'debounce', at: 30_000 }]);

    // The next change opens a new window: 5 s later, not 30 s.
    scheduler.changed();
    advance(5000);
    expect(runs).toEqual([
      { reason: 'debounce', at: 30_000 },
      { reason: 'debounce', at: 35_000 },
    ]);
  });

  it('flush runs at once with its reason and the pending debounce does not run afterwards', () => {
    const { scheduler, runs, advance, pending } = setup();
    scheduler.changed();
    advance(1000);
    scheduler.flush('hidden');
    expect(runs).toEqual([{ reason: 'hidden', at: 1000 }]);
    expect(pending()).toBe(0);
    advance(60_000);
    expect(runs).toHaveLength(1);
  });

  it('flush with nothing pending still runs', () => {
    const { scheduler, runs } = setup();
    scheduler.flush('hidden');
    expect(runs).toEqual([{ reason: 'hidden', at: 0 }]);
  });

  it('cancel stops a pending run, and a later change starts a fresh window', () => {
    const { scheduler, runs, advance, pending } = setup();
    scheduler.changed();
    advance(2000);
    scheduler.cancel();
    expect(pending()).toBe(0);
    advance(60_000);
    expect(runs).toEqual([]);

    scheduler.changed();
    advance(5000);
    expect(runs).toEqual([{ reason: 'debounce', at: 67_000 }]);
  });
});
