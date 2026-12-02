import fs from 'node:fs';
import path from 'node:path';

import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { Catalog, IndexEntry, SetFile } from '../../data/types';
import { INDEX_TIMEOUT_MS, loadIndex, resetIndexCache } from '../fetchIndex';
import { CatalogError, fetchJson } from '../fetchJson';
import { fetchMeta, META_URL } from '../fetchMeta';
import { fetchSetFile } from '../fetchSetFile';
import { checkCategories, checkFamilies, checkIndex, checkMeta, checkSetFile } from '../guards';
import {
  CATALOG_TIMEOUT_MS,
  CATEGORIES_URL,
  FAMILIES_URL,
  fetchCatalog,
  loadCatalog,
  resetCatalogSession,
} from '../loadCatalog';
import { buildSearchIndex, fold, searchSets } from '../searchIndex';
import { isValidSetNum } from '../setNum';

const FIXTURE_DIR = path.join(
  __dirname,
  '../../../../server/pipeline/tests/fixtures/expected/sets',
);

function readFixture<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, name), 'utf8')) as T;
}

const EXPECTED_DIR = path.join(FIXTURE_DIR, '..');

function readExpected<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(EXPECTED_DIR, name), 'utf8')) as T;
}

function entry(setNum: string, name: string, year = 2020): IndexEntry {
  return { setNum, name, year, numParts: 10, imgUrl: null };
}

const fixtureSetFiles = fs
  .readdirSync(FIXTURE_DIR)
  .filter((f) => f.endsWith('.json') && f !== 'index.json');

function search(entries: IndexEntry[], query: string, limit?: number) {
  return searchSets(buildSearchIndex(entries), query, limit);
}

describe('fold and searchSets', () => {
  const sets = [
    entry('31388-1', 'Wild Animals: Family of Koalas'),
    entry('21313-1', 'Sagrada Família'),
    entry('40461-1', 'Olivia Rodrigo’s Flower Bouquet'),
    entry('X-1', 'Wonder'),
  ];

  it('folds case, accents and typographic punctuation', () => {
    expect(fold('KOALA')).toBe('koala');
    expect(fold('Família')).toBe('familia');
    expect(fold('Rodrigo’s')).toBe("rodrigo's");
    expect(fold('“quoted”')).toBe('"quoted"');
    expect(fold('a–b—c')).toBe('a-b-c');
  });

  it("'KOALA' finds the Koalas set", () => {
    expect(search(sets, 'KOALA').results.map((e) => e.setNum)).toEqual(['31388-1']);
  });

  it("'familia' finds Sagrada Família", () => {
    expect(search(sets, 'familia').results.map((e) => e.setNum)).toContain('21313-1');
  });

  it('"rodrigo\'s" finds the set whose name has a typographic apostrophe', () => {
    expect(search(sets, "rodrigo's").results.map((e) => e.setNum)).toEqual(['40461-1']);
  });

  it("'31388' and '3138' find 31388-1 by number", () => {
    expect(search(sets, '31388').results.map((e) => e.setNum)).toEqual(['31388-1']);
    expect(search(sets, '3138').results.map((e) => e.setNum)).toEqual(['31388-1']);
  });

  it("'koalla' finds nothing (no fuzzy matching)", () => {
    expect(search(sets, 'koalla')).toEqual({ results: [], total: 0 });
  });

  it('an empty or whitespace-only query gives no results', () => {
    expect(search(sets, '')).toEqual({ results: [], total: 0 });
    expect(search(sets, '   ')).toEqual({ results: [], total: 0 });
  });

  it("'1w' (end of the number plus start of the name) matches nothing across the boundary", () => {
    expect(search([entry('X-1', 'Wonder')], '1w')).toEqual({ results: [], total: 0 });
  });

  it('caps at 50 results but counts the total, keeping the input order and equal years', () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      entry(`${1000 + i}-1`, `Match ${i}`, i < 30 ? 2024 : 2023),
    );
    const { results, total } = search(many, 'match');
    expect(total).toBe(60);
    expect(results).toHaveLength(50);
    expect(results.map((e) => e.setNum)).toEqual(many.slice(0, 50).map((e) => e.setNum));
  });

  it('finds Racing Leopard in the real fixture index', () => {
    const index = readFixture<IndexEntry[]>('index.json');
    expect(search(index, 'leopard').results.map((e) => e.setNum)).toEqual(['1403-1']);
  });
});

describe('isValidSetNum', () => {
  it.each(['31388-1', 'SYNTH1500-1', 'BIGBOX-1', 'a'.repeat(64), '1', 'a.b-c'])(
    'accepts %s',
    (value) => {
      expect(isValidSetNum(value)).toBe(true);
    },
  );

  it.each(['', '../x', '-1', 'a b', 'x/y', 'a'.repeat(65), '.1'])('rejects %j', (value) => {
    expect(isValidSetNum(value)).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(isValidSetNum(31388)).toBe(false);
    expect(isValidSetNum(null)).toBe(false);
  });
});

describe('guards', () => {
  it('passes the real fixture index', () => {
    expect(checkIndex(readFixture('index.json'))).toBeNull();
  });

  it.each(fixtureSetFiles)('passes the fixture set file %s', (name) => {
    expect(checkSetFile(readFixture(name))).toBeNull();
  });

  function mutate(fn: (file: SetFile) => void): unknown {
    const file = readFixture<SetFile>('1403-1.json');
    fn(file);
    return file;
  }

  it('names the missing name', () => {
    expect(checkSetFile(mutate((f) => delete (f as Partial<SetFile>).name))).toMatch(/name/);
  });

  it("names a colorId that is the string '1'", () => {
    const bad = mutate((f) => {
      (f.parts[0] as unknown as { colorId: string }).colorId = '1';
    });
    expect(checkSetFile(bad)).toMatch(/parts\[0\]\.colorId/);
  });

  it.each(['', '0055BG', '0055B', '0055BFF', 'red; x', 'url(x)'])(
    'names a colorHex of %j that is not 6 hex digits',
    (hex) => {
      const bad = mutate((f) => {
        f.parts[0].colorHex = hex;
      });
      expect(checkSetFile(bad)).toMatch(/parts\[0\]\.colorHex/);
    },
  );

  it('names a repeated (partNum, colorId) key', () => {
    const bad = mutate((f) => {
      f.parts.push({ ...f.parts[0] });
    });
    expect(checkSetFile(bad)).toMatch(/parts\[3\]/);
  });

  it('names a quantity of 0', () => {
    const bad = mutate((f) => {
      f.parts[1].quantity = 0;
    });
    expect(checkSetFile(bad)).toMatch(/parts\[1\]\.quantity/);
  });

  it('names a NaN sizeKey', () => {
    const bad = mutate((f) => {
      f.parts[1].sizeKey = NaN;
    });
    expect(checkSetFile(bad)).toMatch(/parts\[1\]\.sizeKey/);
  });

  it('names parts that is not an array', () => {
    const bad = mutate((f) => {
      (f as unknown as { parts: unknown }).parts = {};
    });
    expect(checkSetFile(bad)).toMatch(/parts/);
  });

  it('rejects something that is not an object at all', () => {
    expect(checkSetFile(null)).not.toBeNull();
    expect(checkSetFile('<html>')).not.toBeNull();
  });

  it('rejects an index entry without an integer year', () => {
    expect(
      checkIndex([{ setNum: '1-1', name: 'x', year: '2001', numParts: 1, imgUrl: null }]),
    ).toMatch(/year/);
  });

  it('rejects an index that is not an array', () => {
    expect(checkIndex({})).not.toBeNull();
  });
});

describe('fetching', () => {
  const realFetch = global.fetch;

  function respond(body: string, init: { ok?: boolean; status?: number } = {}) {
    return jest.fn().mockResolvedValue({
      ok: init.ok ?? true,
      status: init.status ?? 200,
      text: async () => body,
    });
  }

  beforeEach(() => {
    resetIndexCache();
  });

  afterEach(() => {
    global.fetch = realFetch;
  });

  async function kindOf(promise: Promise<unknown>) {
    try {
      await promise;
    } catch (e) {
      expect(e).toBeInstanceOf(CatalogError);
      return e as CatalogError;
    }
    throw new Error('expected a rejection');
  }

  it("a rejected fetch gives kind 'offline'", async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await kindOf(fetchSetFile('1403-1'))).kind).toBe('offline');
  });

  it("a 404 gives kind 'http' with status 404", async () => {
    global.fetch = respond('not found', { ok: false, status: 404 });
    const error = await kindOf(fetchSetFile('1403-1'));
    expect(error.kind).toBe('http');
    expect(error.status).toBe(404);
  });

  it("an '<html>' body gives 'bad-data'", async () => {
    global.fetch = respond('<html>captive portal</html>');
    expect((await kindOf(fetchSetFile('1403-1'))).kind).toBe('bad-data');
  });

  it('a valid fixture body gives the SetFile', async () => {
    const body = fs.readFileSync(path.join(FIXTURE_DIR, '1403-1.json'), 'utf8');
    const mock = respond(body);
    global.fetch = mock;
    const file = await fetchSetFile('1403-1');
    expect(file.name).toBe('Racing Leopard');
    expect(mock).toHaveBeenCalledWith('/data/v1/sets/1403-1.json');
  });

  it('a file that fails the shape check is bad-data and names the problem', async () => {
    const file = readFixture<SetFile>('1403-1.json');
    file.parts[0].quantity = 0;
    global.fetch = respond(JSON.stringify(file));
    const error = await kindOf(fetchSetFile('1403-1'));
    expect(error.kind).toBe('bad-data');
    expect(error.message).toMatch(/quantity/);
  });

  it('a file for a different set is bad-data', async () => {
    global.fetch = respond(fs.readFileSync(path.join(FIXTURE_DIR, '8608-1.json'), 'utf8'));
    expect((await kindOf(fetchSetFile('1403-1'))).kind).toBe('bad-data');
  });

  it('an invalid set number rejects without calling fetch', async () => {
    const mock = jest.fn();
    global.fetch = mock;
    expect((await kindOf(fetchSetFile('../etc/passwd'))).kind).toBe('bad-data');
    expect(mock).not.toHaveBeenCalled();
  });

  it('loadIndex retries the network after a failure and then memoises', async () => {
    const body = fs.readFileSync(path.join(FIXTURE_DIR, 'index.json'), 'utf8');
    const mock = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValue({ ok: true, status: 200, text: async () => body });
    global.fetch = mock;

    expect((await kindOf(loadIndex())).kind).toBe('offline');
    const index = await loadIndex();
    expect(index).toHaveLength(11);
    await loadIndex();
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('loadIndex rejects an index that fails the shape check', async () => {
    global.fetch = respond('[{"setNum":"1-1"}]');
    expect((await kindOf(loadIndex())).kind).toBe('bad-data');
  });
});

describe('catalog guards', () => {
  type Family = { id: string; name: string; swatchHex: string; sortOrder: number };

  it('passes the real fixture families and categories', () => {
    expect(checkFamilies(readExpected('families.json'))).toBeNull();
    expect(checkCategories(readExpected('categories.json'))).toBeNull();
  });

  function badFamily(fn: (families: Family[]) => void): unknown {
    const families = readExpected<Family[]>('families.json');
    fn(families);
    return families;
  }

  it('names a family without a name', () => {
    const bad = badFamily((f) => delete (f[2] as Partial<Family>).name);
    expect(checkFamilies(bad)).toMatch(/families\[2\]\.name/);
  });

  it.each(['C91A0', '#'.concat('C91A09'), 'C91A0G', ''])('names a swatchHex of %j', (hex) => {
    const bad = badFamily((f) => {
      f[0].swatchHex = hex;
    });
    expect(checkFamilies(bad)).toMatch(/families\[0\]\.swatchHex/);
  });

  it('names a repeated family id and a non-integer sortOrder', () => {
    expect(
      checkFamilies(
        badFamily((f) => {
          f[1].id = f[0].id;
        }),
      ),
    ).toMatch(/families\[1\]\.id/);
    expect(
      checkFamilies(
        badFamily((f) => {
          f[3].sortOrder = 1.5;
        }),
      ),
    ).toMatch(/families\[3\]\.sortOrder/);
  });

  it('rejects an empty or non-array families file', () => {
    expect(checkFamilies([])).not.toBeNull();
    expect(checkFamilies({})).not.toBeNull();
  });

  it('names a bad category id, name, sortOrder and a repeated id', () => {
    const base = { id: 11, name: 'Bricks', sortOrder: 1 };
    expect(checkCategories([{ ...base, id: '11' }])).toMatch(/categories\[0\]\.id/);
    expect(checkCategories([{ ...base, name: 5 }])).toMatch(/categories\[0\]\.name/);
    expect(checkCategories([{ ...base, sortOrder: null }])).toMatch(/categories\[0\]\.sortOrder/);
    expect(checkCategories([base, base])).toMatch(/categories\[1\]\.id/);
  });
});

describe('loadCatalog', () => {
  const realFetch = global.fetch;
  const familiesBody = fs.readFileSync(path.join(EXPECTED_DIR, 'families.json'), 'utf8');
  const categoriesBody = fs.readFileSync(path.join(EXPECTED_DIR, 'categories.json'), 'utf8');
  let warn: jest.SpyInstance;

  // Answers the two catalog URLs with the given bodies; any other URL is offline.
  function serve(bodies: Record<string, string>) {
    return jest.fn(async (input: unknown) => {
      const url = String(input);
      if (!(url in bodies)) throw new TypeError('offline');
      return { ok: true, status: 200, text: async () => bodies[url] };
    }) as unknown as jest.MockedFunction<typeof fetch>;
  }

  const cachedCatalog: Catalog = {
    families: [{ id: 'reds', name: 'Reds', swatchHex: 'C91A09', sortOrder: 1 }],
    categories: [],
    fetchedAt: '2026-11-01T00:00:00.000Z',
  };

  beforeEach(() => {
    resetCatalogSession();
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    global.fetch = realFetch;
    warn.mockRestore();
  });

  it('fetchCatalog returns both lists with the time it was fetched', async () => {
    global.fetch = serve({ [FAMILIES_URL]: familiesBody, [CATEGORIES_URL]: categoriesBody });
    const catalog = await fetchCatalog('2026-11-28T10:00:00.000Z');
    expect(catalog.families).toHaveLength(14);
    expect(catalog.categories).toHaveLength(76);
    expect(catalog.fetchedAt).toBe('2026-11-28T10:00:00.000Z');
  });

  it('a cached catalog is returned without waiting on the network', async () => {
    const { catalog: repo } = createMemoryRepositories();
    await repo.put(cachedCatalog);
    jest.useFakeTimers(); // the refresh holds a deadline timer; run it out so none outlives the test
    try {
      global.fetch = jest.fn(() => new Promise<Response>(() => undefined)); // never answers
      expect(await loadCatalog(repo)).toEqual(cachedCatalog);
      await jest.advanceTimersByTimeAsync(CATALOG_TIMEOUT_MS);
    } finally {
      jest.useRealTimers();
    }
  });

  it('refreshes a cached catalog in the background, once per session', async () => {
    const { catalog: repo } = createMemoryRepositories();
    await repo.put(cachedCatalog);
    const mock = serve({ [FAMILIES_URL]: familiesBody, [CATEGORIES_URL]: categoriesBody });
    global.fetch = mock;

    await loadCatalog(repo);
    await loadCatalog(repo);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mock).toHaveBeenCalledTimes(2); // families + categories, once
    expect((await repo.get())?.families).toHaveLength(14);
  });

  it('a failed background refresh keeps the cache', async () => {
    const { catalog: repo } = createMemoryRepositories();
    await repo.put(cachedCatalog);
    global.fetch = jest.fn().mockRejectedValue(new TypeError('offline'));
    expect(await loadCatalog(repo)).toEqual(cachedCatalog);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await repo.get()).toEqual(cachedCatalog);
  });

  it('with nothing cached it fetches, stores and returns the catalog', async () => {
    const { catalog: repo } = createMemoryRepositories();
    global.fetch = serve({ [FAMILIES_URL]: familiesBody, [CATEGORIES_URL]: categoriesBody });
    const loaded = await loadCatalog(repo);
    expect(loaded?.families).toHaveLength(14);
    expect(await repo.get()).toEqual(loaded);
  });

  it('offline with nothing cached resolves null, and the next call fetches again', async () => {
    const { catalog: repo } = createMemoryRepositories();
    global.fetch = jest.fn().mockRejectedValue(new TypeError('offline'));
    expect(await loadCatalog(repo)).toBeNull();
    expect(await repo.get()).toBeNull();

    const online = serve({ [FAMILIES_URL]: familiesBody, [CATEGORIES_URL]: categoriesBody });
    global.fetch = online;
    expect((await loadCatalog(repo))?.families).toHaveLength(14);
    expect(online).toHaveBeenCalledTimes(2);
  });

  it('bad data is never stored', async () => {
    const { catalog: repo } = createMemoryRepositories();
    global.fetch = serve({
      [FAMILIES_URL]: familiesBody.replace('C91A09', '#'.concat('C91A09')),
      [CATEGORIES_URL]: categoriesBody,
    });
    expect(await loadCatalog(repo)).toBeNull();
    expect(await repo.get()).toBeNull();
  });

  it('a read failure of the cache does not reject', async () => {
    const repo = {
      get: jest.fn().mockRejectedValue(new Error('storage broke')),
      put: jest.fn().mockResolvedValue(undefined),
    };
    global.fetch = serve({ [FAMILIES_URL]: familiesBody, [CATEGORIES_URL]: categoriesBody });
    expect((await loadCatalog(repo))?.families).toHaveLength(14);
  });
});

// Review WR-01: the two small catalog downloads give up at a deadline, so the screens that wait on
// them (the sorting screen, Add set) are never held by a request that never answers.
describe('the catalog download deadline', () => {
  const realFetch = global.fetch;
  const familiesBody = fs.readFileSync(path.join(EXPECTED_DIR, 'families.json'), 'utf8');
  const categoriesBody = fs.readFileSync(path.join(EXPECTED_DIR, 'categories.json'), 'utf8');
  const URL = '/data/v1/x.json';
  let warn: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    resetCatalogSession();
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = realFetch;
    warn.mockRestore();
  });

  // Runs a promise to its end without rejecting, so a test can look at it while time moves.
  function track<T>(promise: Promise<T>) {
    const state: { done: boolean; value?: T; error?: unknown } = { done: false };
    void promise.then(
      (value) => {
        state.done = true;
        state.value = value;
      },
      (error: unknown) => {
        state.done = true;
        state.error = error;
      },
    );
    return state;
  }

  function answering(input: unknown): Response {
    return {
      ok: true,
      status: 200,
      text: async () => (String(input) === FAMILIES_URL ? familiesBody : categoriesBody),
    } as Response;
  }

  it('fetchJson waits at 49 ms and rejects as offline at 50 ms, aborting the request', async () => {
    let signal: AbortSignal | undefined;
    global.fetch = jest.fn((_url: unknown, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => undefined);
    }) as unknown as typeof fetch;

    const outcome = track(fetchJson(URL, { timeoutMs: 50 }));
    await jest.advanceTimersByTimeAsync(49);
    expect(outcome.done).toBe(false);
    expect(signal?.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    expect(outcome.done).toBe(true);
    expect(outcome.error).toBeInstanceOf(CatalogError);
    expect((outcome.error as CatalogError).kind).toBe('offline');
    expect(signal?.aborted).toBe(true);
  });

  it('a body that never finishes is offline at the deadline too', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: () => new Promise<string>(() => undefined),
    });
    const outcome = track(fetchJson(URL, { timeoutMs: 50 }));
    await jest.advanceTimersByTimeAsync(49);
    expect(outcome.done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect((outcome.error as CatalogError).kind).toBe('offline');
  });

  it('an answer inside the deadline is parsed and leaves no timer behind', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '{"a":1}',
    });
    expect(await fetchJson(URL, { timeoutMs: 50 })).toEqual({ a: 1 });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('an error answer inside the deadline keeps its own kind and leaves no timer behind', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503, text: async () => '' });
    await expect(fetchJson(URL, { timeoutMs: 50 })).rejects.toMatchObject({ kind: 'http' });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('loadIndex on a stalled connection is offline at its deadline, and Retry fetches again (WR-06)', async () => {
    resetIndexCache();
    global.fetch = jest.fn(() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;

    const outcome = track(loadIndex());
    await jest.advanceTimersByTimeAsync(INDEX_TIMEOUT_MS - 1);
    expect(outcome.done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect((outcome.error as CatalogError).kind).toBe('offline');

    const online = jest.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '[]' });
    global.fetch = online;
    await expect(loadIndex()).resolves.toEqual([]);
    expect(online).toHaveBeenCalledTimes(1);
    resetIndexCache();
  });

  it('without options fetch is called with the URL only', async () => {
    const mock = jest.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '[]' });
    global.fetch = mock;
    await fetchJson(URL);
    expect(mock).toHaveBeenCalledWith(URL);
    expect(mock.mock.calls[0]).toHaveLength(1);
  });

  it('loadCatalog with nothing cached resolves null at the deadline, stores nothing, and fetches next time', async () => {
    const { catalog: repo } = createMemoryRepositories();
    global.fetch = jest.fn(() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;

    const outcome = track(loadCatalog(repo));
    await jest.advanceTimersByTimeAsync(CATALOG_TIMEOUT_MS - 1);
    expect(outcome.done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(outcome).toMatchObject({ done: true, value: null });
    expect(await repo.get()).toBeNull();

    const online = jest.fn(async (input: unknown) =>
      answering(input),
    ) as unknown as jest.MockedFunction<typeof fetch>;
    global.fetch = online;
    expect((await loadCatalog(repo))?.families).toHaveLength(14);
    expect(online).toHaveBeenCalledTimes(2);
    expect((await repo.get())?.families).toHaveLength(14);
  });

  it('a catalog answered at the deadline minus 1 ms is used and stored', async () => {
    const { catalog: repo } = createMemoryRepositories();
    global.fetch = jest.fn(
      (input: unknown) =>
        new Promise<Response>((resolve) =>
          setTimeout(() => resolve(answering(input)), CATALOG_TIMEOUT_MS - 1),
        ),
    ) as unknown as typeof fetch;

    const outcome = track(loadCatalog(repo));
    await jest.advanceTimersByTimeAsync(CATALOG_TIMEOUT_MS - 1);
    expect(outcome.done).toBe(true);
    expect(outcome.value?.families).toHaveLength(14);
    expect((await repo.get())?.families).toHaveLength(14);
  });

  it('the background refresh of a cached catalog gives up at the same deadline', async () => {
    const { catalog: repo } = createMemoryRepositories();
    const cached: Catalog = {
      families: [{ id: 'reds', name: 'Reds', swatchHex: 'C91A09', sortOrder: 1 }],
      categories: [],
      fetchedAt: '2026-11-01T00:00:00.000Z',
    };
    await repo.put(cached);
    const signals: AbortSignal[] = [];
    global.fetch = jest.fn((_url: unknown, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return new Promise<Response>(() => undefined);
    }) as unknown as typeof fetch;

    expect(await loadCatalog(repo)).toEqual(cached);
    expect(signals).toHaveLength(2);
    await jest.advanceTimersByTimeAsync(CATALOG_TIMEOUT_MS - 1);
    expect(signals.every((s) => !s.aborted)).toBe(true);
    await jest.advanceTimersByTimeAsync(1);
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(await repo.get()).toEqual(cached);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('meta.json', () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
  });

  function respond(body: string, init: { ok?: boolean; status?: number } = {}) {
    return jest.fn().mockResolvedValue({
      ok: init.ok ?? true,
      status: init.status ?? 200,
      text: async () => body,
    });
  }

  it('checkMeta accepts the fixture meta.json', () => {
    expect(checkMeta(readExpected('meta.json'))).toBeNull();
  });

  it('checkMeta rejects a missing or malformed dataVersion', () => {
    expect(checkMeta({})).not.toBeNull();
    expect(checkMeta(null)).not.toBeNull();
    expect(checkMeta([])).not.toBeNull();
    expect(checkMeta({ dataVersion: 20261128 })).not.toBeNull();
    expect(checkMeta({ dataVersion: '' })).not.toBeNull();
    expect(checkMeta({ dataVersion: '2026-11-28 ' })).not.toBeNull();
    expect(checkMeta({ dataVersion: '2026-1-28' })).not.toBeNull();
    expect(checkMeta({ dataVersion: '<b>2026-11-28</b>' })).not.toBeNull();
  });

  it('fetchMeta returns only the dataVersion of the fixture', async () => {
    const body = fs.readFileSync(path.join(EXPECTED_DIR, 'meta.json'), 'utf8');
    const mock = respond(body);
    global.fetch = mock;
    expect(await fetchMeta()).toEqual({ dataVersion: '2026-11-28' });
    expect(mock.mock.calls[0][0]).toBe(META_URL);
  });

  it('fetchMeta resolves null for a 404', async () => {
    global.fetch = respond('not found', { ok: false, status: 404 });
    expect(await fetchMeta()).toBeNull();
  });

  it('fetchMeta resolves null for a non-JSON body', async () => {
    global.fetch = respond('<html>captive portal</html>');
    expect(await fetchMeta()).toBeNull();
  });

  it('fetchMeta resolves null for a body that fails the guard', async () => {
    global.fetch = respond('{"dataVersion":"<script>"}');
    expect(await fetchMeta()).toBeNull();
  });

  it('fetchMeta resolves null for a rejected fetch', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await fetchMeta()).toBeNull();
  });
});
