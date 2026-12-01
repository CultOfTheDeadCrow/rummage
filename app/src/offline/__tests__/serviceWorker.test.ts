// The web service worker seam's update path (D-10) with a fake ServiceWorkerContainer: no browser,
// no real worker. Each test loads fresh modules, so the file's once-per-page flags start clear.

type Registry = typeof import('../../sorting/queueRegistry');
type Web = typeof import('../serviceWorker.web');
type State = typeof import('../updateState');

interface FakeWorker extends EventTarget {
  state: string;
  postMessage: jest.Mock;
}

function fakeWorker(): FakeWorker {
  return Object.assign(new EventTarget(), { state: 'installed', postMessage: jest.fn() });
}

interface Harness {
  web: Web;
  registry: Registry;
  state: State['updateState'];
  container: EventTarget;
  reg: { waiting: FakeWorker | null };
  reload: jest.Mock;
}

async function harness(): Promise<Harness> {
  const reg: { waiting: FakeWorker | null } = { waiting: fakeWorker() };
  const container = Object.assign(new EventTarget(), {
    controller: {},
    getRegistration: async () => reg,
  });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container });
  const reload = jest.fn();
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { reload } });
  let web!: Web;
  let registry!: Registry;
  let state!: State['updateState'];
  jest.isolateModules(() => {
    web = jest.requireActual<Web>('../serviceWorker.web');
    registry = jest.requireActual<Registry>('../../sorting/queueRegistry');
    state = jest.requireActual<State>('../updateState').updateState;
  });
  return { web, registry, state, container, reg, reload };
}

/** Lets pending promise callbacks run (the timers are fake, so the activation timeout never fires). */
const flush = () => jest.advanceTimersByTimeAsync(0);

beforeEach(() => jest.useFakeTimers());

afterEach(() => {
  jest.useRealTimers();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  Reflect.deleteProperty(globalThis, 'location');
});

describe('activateWaitingWorker', () => {
  it('posts SKIP_WAITING to the waiting worker', async () => {
    const h = await harness();
    await expect(h.web.activateWaitingWorker()).resolves.toBe(true);
    expect(h.reg.waiting?.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  it('resolves false and posts nothing when no worker waits', async () => {
    const h = await harness();
    h.reg.waiting = null;
    await expect(h.web.activateWaitingWorker()).resolves.toBe(false);
  });
});

describe('controllerchange (CR-01)', () => {
  it('never reloads when this tab did not ask for the update (Pitfall 4)', async () => {
    const h = await harness();
    h.container.dispatchEvent(new Event('controllerchange'));
    await flush();
    expect(h.reload).not.toHaveBeenCalled();
  });

  it('drains the writes still in flight before it reloads, and reloads once', async () => {
    const h = await harness();
    await h.web.activateWaitingWorker();
    let finish!: () => void;
    h.registry.trackWrite(new Promise<void>((resolve) => (finish = resolve)));

    h.container.dispatchEvent(new Event('controllerchange'));
    await flush();
    expect(h.reload).not.toHaveBeenCalled();

    finish();
    await flush();
    expect(h.reload).toHaveBeenCalledTimes(1);

    h.container.dispatchEvent(new Event('controllerchange'));
    await flush();
    expect(h.reload).toHaveBeenCalledTimes(1);
  });
});

describe('an activation that never hands over (WR-01)', () => {
  /** The state applyUpdate leaves behind when it calls activate: saving, taps frozen. */
  async function saving() {
    const h = await harness();
    h.state.setWaiting(true);
    h.state.setPhase('saving');
    h.registry.freezeWrites();
    await h.web.activateWaitingWorker();
    return h;
  }

  it('offers Reload again after the timeout, lets taps through and ignores a late handover', async () => {
    const h = await saving();

    await jest.advanceTimersByTimeAsync(h.web.ACTIVATION_TIMEOUT_MS);

    expect(h.state.getSnapshot()).toEqual({ visible: true, phase: 'ready' });
    expect(h.registry.writesFrozen()).toBe(false);
    h.container.dispatchEvent(new Event('controllerchange'));
    await flush();
    expect(h.reload).not.toHaveBeenCalled();
  });

  it('gives up at once when the posted worker turns redundant', async () => {
    const h = await saving();
    const worker = h.reg.waiting!;

    worker.state = 'redundant';
    h.reg.waiting = null;
    worker.dispatchEvent(new Event('statechange'));

    expect(h.state.getSnapshot()).toEqual({ visible: false, phase: 'ready' });
    expect(h.registry.writesFrozen()).toBe(false);
  });

  it('a handover in time reloads and the timer changes nothing afterwards', async () => {
    const h = await saving();

    h.container.dispatchEvent(new Event('controllerchange'));
    await jest.advanceTimersByTimeAsync(h.web.ACTIVATION_TIMEOUT_MS);

    expect(h.reload).toHaveBeenCalledTimes(1);
    expect(h.state.getSnapshot().phase).toBe('saving');
    expect(h.registry.writesFrozen()).toBe(true);
  });

  it('a late event of an abandoned worker does not cancel the next activation', async () => {
    const h = await saving();
    const first = h.reg.waiting!;
    await jest.advanceTimersByTimeAsync(h.web.ACTIVATION_TIMEOUT_MS);

    h.reg.waiting = fakeWorker();
    h.state.setPhase('saving');
    await h.web.activateWaitingWorker();
    first.state = 'redundant';
    first.dispatchEvent(new Event('statechange'));
    expect(h.state.getSnapshot().phase).toBe('saving');

    h.container.dispatchEvent(new Event('controllerchange'));
    await flush();
    expect(h.reload).toHaveBeenCalledTimes(1);
  });
});
