import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { Repositories } from '../../data/repositories';
import type { SetFile, SyncSetEntry } from '../../data/types';
import { subscribeLocalChanges, withChangeNotifier } from '../changeNotifier';

// Only local progress writes notify; sync's own writes and display preferences never do, so a pull
// cannot schedule a push (T-06-21).

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-01T10:00:01.000Z';

const SET: SetFile = {
  setNum: 'N-1',
  name: 'Notifier Set',
  year: 2020,
  imgUrl: null,
  dataVersion: '2026-11-28',
  parts: [
    {
      partNum: '3001',
      name: 'Brick',
      colorId: 1,
      colorName: 'White',
      colorHex: 'FFFFFF',
      isTrans: false,
      familyId: 'whites',
      categoryId: 1,
      elementId: null,
      sizeKey: null,
      quantity: 5,
      imgUrl: null,
    },
  ],
  spares: [],
};

function setup(): { repos: Repositories; plain: Repositories; notified: jest.Mock } {
  const plain = createMemoryRepositories();
  const repos = withChangeNotifier(plain);
  const notified = jest.fn();
  subscribeLocalChanges(notified);
  return { repos, plain, notified };
}

describe('withChangeNotifier', () => {
  it('notifies once after addSet resolves', async () => {
    const { repos, notified } = setup();
    const pending = repos.sets.addSet(SET, T1);
    expect(notified).not.toHaveBeenCalled();
    await expect(pending).resolves.toBe('added');
    expect(notified).toHaveBeenCalledTimes(1);
  });

  it('notifies once each for setFound, applyChange and removeSet', async () => {
    const { repos, notified } = setup();
    await repos.sets.addSet(SET, T1);
    notified.mockClear();

    await repos.progress.setFound('N-1', '3001', 1, 2, T2);
    expect(notified).toHaveBeenCalledTimes(1);

    await repos.progress.applyChange('N-1', '3001', 1, { kind: 'step', delta: 1 }, T2);
    expect(notified).toHaveBeenCalledTimes(2);

    await repos.sets.removeSet('N-1', T2);
    expect(notified).toHaveBeenCalledTimes(3);
  });

  it('does not notify when the write rejects', async () => {
    const { repos, notified } = setup();
    await repos.sets.addSet(SET, T1);
    notified.mockClear();
    await expect(repos.progress.setFound('N-1', '3001', 1, Number.NaN, T2)).rejects.toThrow(
      RangeError,
    );
    expect(notified).not.toHaveBeenCalled();
  });

  it('does not notify for sync writes, sync state, reads or display preferences', async () => {
    const { repos, notified } = setup();
    await repos.sets.addSet(SET, T1);
    notified.mockClear();

    const remote: SyncSetEntry = {
      updatedAt: '2026-12-01T10:05:00.000Z',
      deletedAt: null,
      dataVersion: '2026-11-28',
      onShoppingList: false,
      currentPile: null,
      found: [['3001', 1, 3]],
    };
    await repos.sync.applyRemoteSet('N-1', remote, T2);
    await repos.sync.readForSync(T2);
    await repos.syncState.update({ lastSyncedAt: T2 });
    await repos.ui.setHideFound('N-1', true);
    await repos.sets.setCurrentPile('N-1', 'whites');
    await repos.sets.listSets();
    await repos.progress.listChanges('N-1');
    expect(notified).not.toHaveBeenCalled();
  });

  it('passes results through and reads the same storage', async () => {
    const { repos, plain } = setup();
    await repos.sets.addSet(SET, T1);
    expect(await plain.sets.getSet('N-1')).not.toBeNull();
    expect(await repos.progress.setFound('N-1', '3001', 1, 99, T2)).toBe(5);
  });

  it('stops notifying a subscriber after it unsubscribes', async () => {
    const plain = createMemoryRepositories();
    const repos = withChangeNotifier(plain);
    const cb = jest.fn();
    const unsubscribe = subscribeLocalChanges(cb);
    await repos.sets.addSet(SET, T1);
    expect(cb).toHaveBeenCalledTimes(1);
    unsubscribe();
    await repos.sets.removeSet('N-1', T2);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
