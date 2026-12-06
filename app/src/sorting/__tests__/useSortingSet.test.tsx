import { act, render, waitFor } from '@testing-library/react-native';
import { StrictMode, useEffect } from 'react';

import { RepositoriesProvider } from '../../data/RepositoriesProvider';
import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { Repositories } from '../../data/repositories';
import type { SetFile } from '../../data/types';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { createSorting } from '../createSorting';
import { deliverResults } from '../../sync/syncBridge';
import { partKey } from '../store';
import { useSortingSet, type SortingSetState } from '../useSortingSet';

// Plan 03-07 (WR-04): the store, the write queue and the tap actions are built once per loaded set,
// in the load effect, never in a memo or during render, and disposed when the visit ends.

jest.mock('../createSorting', () => {
  const actual = jest.requireActual<typeof import('../createSorting')>('../createSorting');
  return { ...actual, createSorting: jest.fn(actual.createSorting) };
});

const createSortingSpy = createSorting as jest.MockedFunction<typeof createSorting>;

const SET = 'H-1';

function setFile(withParts = true): SetFile {
  return {
    setNum: SET,
    name: 'Hook Set',
    year: 2026,
    imgUrl: null,
    dataVersion: 'test',
    parts: withParts
      ? [
          {
            partNum: 'A',
            name: 'Part A',
            colorId: 4,
            colorName: 'Red',
            colorHex: 'C91A09',
            isTrans: false,
            familyId: 'reds',
            categoryId: 1,
            elementId: null,
            sizeKey: null,
            quantity: 3,
            imgUrl: null,
          },
        ]
      : [],
    spares: [],
  };
}

// A set with its catalog already cached, so loading never needs the network.
async function seededRepos(withParts = true): Promise<Repositories> {
  const repos = createMemoryRepositories();
  await repos.sets.addSet(setFile(withParts), '2026-11-29T10:00:00.000Z');
  await repos.catalog.put({ families: [], categories: [], fetchedAt: '2026-11-29T10:00:00.000Z' });
  return repos;
}

let latest: SortingSetState | null = null;

function Probe({ setNum }: { setNum: string }) {
  const state = useSortingSet(setNum);
  useEffect(() => {
    latest = state;
  });
  return null;
}

function tree(repos: Repositories, strict: boolean) {
  const body = (
    <ThemeProvider>
      <RepositoriesProvider repositories={repos}>
        <Probe setNum={SET} />
      </RepositoriesProvider>
    </ThemeProvider>
  );
  return strict ? <StrictMode>{body}</StrictMode> : body;
}

type Ready = Extract<SortingSetState, { status: 'ready' }>;

async function ready(): Promise<Ready> {
  await waitFor(() => expect(latest?.status).toBe('ready'));
  return latest as Ready;
}

describe('useSortingSet', () => {
  beforeEach(() => {
    latest = null;
    createSortingSpy.mockClear();
    // The cached catalog is refreshed in the background once per session; keep that off the network.
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('builds one sorting per loaded set under StrictMode', async () => {
    const repos = await seededRepos();
    await render(tree(repos, true));

    await ready();

    expect(createSortingSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps the same store, queue and actions across a re-render', async () => {
    const repos = await seededRepos();
    await render(tree(repos, true));
    const first = await ready();
    expect(first.hideFound).toBe(false);

    await act(async () => first.setHideFound(true));
    await waitFor(() => expect((latest as Ready).hideFound).toBe(true));

    const second = latest as Ready;
    expect(second.store).toBe(first.store);
    expect(second.queue).toBe(first.queue);
    expect(second.actions).toBe(first.actions);
    expect(createSortingSpy).toHaveBeenCalledTimes(1);
  });

  it('disposes the store when the screen goes away', async () => {
    const repos = await seededRepos();
    const view = await render(tree(repos, false));
    const { store } = await ready();
    const dispose = jest.spyOn(store, 'dispose');

    await view.unmount();

    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('a set with no parts is empty and never builds a sorting', async () => {
    const repos = await seededRepos(false);
    await render(tree(repos, true));

    await waitFor(() => expect(latest?.status).toBe('empty'));

    expect(createSortingSpy).not.toHaveBeenCalled();
  });

  it('a throw while building the sorting shows failed, not loading forever (WR-02)', async () => {
    const repos = await seededRepos();
    const boom = new Error('bad stored row');
    createSortingSpy.mockImplementationOnce(() => {
      throw boom;
    });
    await render(tree(repos, false));

    await waitFor(() => expect(latest?.status).toBe('failed'));

    expect(console.warn).toHaveBeenCalledWith('Could not load the set:', boom);
  });

  describe('a sync merge while the set is open (D-14, Y12)', () => {
    const batch = (result: Parameters<typeof deliverResults>[0]['results'][string]) => ({
      remote: { schemaVersion: 1 as const, sets: {} },
      results: { [SET]: result },
    });

    it('puts the merged counts into the store and counts the update', async () => {
      const repos = await seededRepos();
      await render(tree(repos, true));
      const first = await ready();
      expect(first.remoteUpdate).toBe(0);

      await act(async () => {
        deliverResults(
          batch({
            kind: 'applied',
            changed: [{ partNum: 'A', colorId: 4, found: 2 }],
            partsFoundBefore: 0,
            partsFoundAfter: 2,
          }),
        );
      });

      await waitFor(() => expect((latest as Ready).remoteUpdate).toBe(1));
      const now = latest as Ready;
      expect(now.store).toBe(first.store); // the same store: no remount
      expect(now.store.getFound(partKey('A', 4))).toBe(2);
      expect(now.removedElsewhere).toBe(false);
    });

    it('ignores results that changed no count and results of another set', async () => {
      const repos = await seededRepos();
      await render(tree(repos, true));
      const first = await ready();

      await act(async () => {
        deliverResults(batch({ kind: 'kept-local' }));
        deliverResults(batch({ kind: 'unchanged' }));
        deliverResults({
          remote: { schemaVersion: 1, sets: {} },
          results: {
            'OTHER-1': {
              kind: 'applied',
              changed: [{ partNum: 'A', colorId: 4, found: 3 }],
              partsFoundBefore: 0,
              partsFoundAfter: 3,
            },
          },
        });
      });

      expect((latest as Ready).remoteUpdate).toBe(0);
      expect(first.store.getFound(partKey('A', 4))).toBe(0);
    });

    it('marks the set removed elsewhere and turns its actions into no-ops', async () => {
      const repos = await seededRepos();
      await render(tree(repos, true));
      const first = await ready();

      await act(async () => {
        deliverResults(batch({ kind: 'removed', unusedImageUrls: [] }));
      });

      await waitFor(() => expect((latest as Ready).removedElsewhere).toBe(true));
      const now = latest as Ready;
      now.actions.step(partKey('A', 4), 1);
      now.actions.fill(partKey('A', 4));
      expect(now.actions.undo(partKey('A', 4), -1, 1)).toBe(false);
      expect(first.store.getFound(partKey('A', 4))).toBe(0);
    });

    it('stops listening when the screen goes away', async () => {
      const repos = await seededRepos();
      const view = await render(tree(repos, false));
      const { store } = await ready();
      await view.unmount();

      deliverResults(
        batch({
          kind: 'applied',
          changed: [{ partNum: 'A', colorId: 4, found: 3 }],
          partsFoundBefore: 0,
          partsFoundAfter: 3,
        }),
      );

      expect(store.getFound(partKey('A', 4))).toBe(0);
    });
  });
});
