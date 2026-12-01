import type { SetDownloadStatus } from '../imageDownloader';
import { createOfflineStore } from '../offlineStore';

// A store on a fake clock whose scheduled callbacks run only when the test says so.
function setup() {
  let clock = 0;
  const scheduled: { at: number; fn: () => void; cancelled: boolean }[] = [];
  const store = createOfflineStore({
    now: () => clock,
    schedule: (fn, ms) => {
      const entry = { at: clock + ms, fn, cancelled: false };
      scheduled.push(entry);
      return () => {
        entry.cancelled = true;
      };
    },
  });
  const notified = jest.fn();
  store.subscribe(notified);
  return {
    store,
    notified,
    advance(ms: number) {
      clock += ms;
      for (const entry of scheduled) {
        if (!entry.cancelled && entry.at <= clock) {
          entry.cancelled = true;
          entry.fn();
        }
      }
    },
  };
}

const downloading = (done: number, total = 100): SetDownloadStatus => ({
  kind: 'downloading',
  done,
  total,
});

describe('offline status store', () => {
  it('shows nothing for a set it has not heard of', () => {
    expect(setup().store.get('1-1')).toBeNull();
  });

  it('publishes a change of kind and a null at once', () => {
    const { store, notified } = setup();
    store.publish('1-1', { kind: 'waiting' });
    expect(store.get('1-1')).toEqual({ kind: 'waiting' });
    store.publish('1-1', downloading(0));
    store.publish('1-1', { kind: 'missing', missing: 2, problem: null });
    expect(notified).toHaveBeenCalledTimes(3);
    store.publish('1-1', null);
    expect(store.get('1-1')).toBeNull();
    expect(notified).toHaveBeenCalledTimes(4);
  });

  it('publishes downloading counts at most once per 250 ms and delivers the latest', () => {
    const { store, notified, advance } = setup();
    store.publish('1-1', downloading(0));
    expect(notified).toHaveBeenCalledTimes(1);

    advance(10);
    store.publish('1-1', downloading(1));
    advance(10);
    store.publish('1-1', downloading(2));
    advance(10);
    store.publish('1-1', downloading(3));
    expect(notified).toHaveBeenCalledTimes(1);
    expect(store.get('1-1')).toEqual(downloading(0));

    advance(300);
    expect(notified).toHaveBeenCalledTimes(2);
    expect(store.get('1-1')).toEqual(downloading(3));
  });

  it('publishes a count at once when 250 ms have passed since the last one', () => {
    const { store, notified, advance } = setup();
    store.publish('1-1', downloading(0));
    advance(250);
    store.publish('1-1', downloading(5));
    expect(notified).toHaveBeenCalledTimes(2);
    expect(store.get('1-1')).toEqual(downloading(5));
  });

  it('drops a waiting trailing count when the set finishes', () => {
    const { store, notified, advance } = setup();
    store.publish('1-1', downloading(0));
    advance(10);
    store.publish('1-1', downloading(7));
    store.publish('1-1', null);
    expect(store.get('1-1')).toBeNull();
    const calls = notified.mock.calls.length;
    advance(1000);
    expect(notified).toHaveBeenCalledTimes(calls);
    expect(store.get('1-1')).toBeNull();
  });

  it('keeps sets apart', () => {
    const { store } = setup();
    store.publish('1-1', downloading(1));
    store.publish('2-1', { kind: 'waiting' });
    expect(store.get('1-1')).toEqual(downloading(1));
    expect(store.get('2-1')).toEqual({ kind: 'waiting' });
  });

  it('returns the same object until the status changes', () => {
    const { store } = setup();
    store.publish('1-1', downloading(1));
    expect(store.get('1-1')).toBe(store.get('1-1'));
  });

  it('does not notify for an unchanged count or for null on a set with nothing', () => {
    const { store, notified } = setup();
    store.publish('1-1', null);
    expect(notified).not.toHaveBeenCalled();
    store.publish('1-1', downloading(1));
    store.publish('1-1', downloading(1));
    expect(notified).toHaveBeenCalledTimes(1);
  });

  it('stops notifying a listener that unsubscribed', () => {
    const { store } = setup();
    const cb = jest.fn();
    const unsubscribe = store.subscribe(cb);
    unsubscribe();
    store.publish('1-1', { kind: 'waiting' });
    expect(cb).not.toHaveBeenCalled();
  });
});
