// The web service worker seam's update path (D-10) with a fake ServiceWorkerContainer: no browser,
// no real worker. Each test loads fresh modules, so the file's once-per-page flags start clear.

type Registry = typeof import('../../sorting/queueRegistry');
type Web = typeof import('../serviceWorker.web');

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
  jest.isolateModules(() => {
    web = jest.requireActual<Web>('../serviceWorker.web');
    registry = jest.requireActual<Registry>('../../sorting/queueRegistry');
  });
  return { web, registry, container, reg, reload };
}

/** Lets pending promise callbacks run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => {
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
