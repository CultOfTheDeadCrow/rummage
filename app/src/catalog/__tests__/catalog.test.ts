import fs from 'node:fs';
import path from 'node:path';

import { createMemoryRepositories } from '../../data/memory/MemoryRepositories';
import type { Catalog, IndexEntry, SetFile } from '../../data/types';
import { loadIndex, resetIndexCache } from '../fetchIndex';
import { CatalogError } from '../fetchJson';
import { fetchSetFile } from '../fetchSetFile';
import { checkCategories, checkFamilies, checkIndex, checkSetFile } from '../guards';
import {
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
    global.fetch = jest.fn(() => new Promise<Response>(() => undefined)); // never answers
    expect(await loadCatalog(repo)).toEqual(cachedCatalog);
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
