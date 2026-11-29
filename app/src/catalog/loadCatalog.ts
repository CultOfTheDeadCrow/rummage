import type { CatalogRepository } from '../data/repositories';
import type { Catalog, CatalogCategory, CatalogFamily } from '../data/types';
import { CatalogError, fetchJson } from './fetchJson';
import { checkCategories, checkFamilies } from './guards';

export const FAMILIES_URL = '/data/v1/families.json';
export const CATEGORIES_URL = '/data/v1/categories.json';

/**
 * How long the two catalog downloads may take. families.json and categories.json are a few
 * kilobytes, so a request that has not answered in 10 s is a stalled connection (weak Wi-Fi, a
 * captive portal) and the screen must not wait on it (review WR-01).
 */
export const CATALOG_TIMEOUT_MS = 10_000;

/**
 * Downloads both lists and shape-checks them, each within CATALOG_TIMEOUT_MS. Throws a
 * CatalogError: nothing unchecked returns, and a timed-out download is 'offline'.
 */
export async function fetchCatalog(nowIso: string): Promise<Catalog> {
  const [families, categories] = await Promise.all([
    fetchJson(FAMILIES_URL, { timeoutMs: CATALOG_TIMEOUT_MS }),
    fetchJson(CATEGORIES_URL, { timeoutMs: CATALOG_TIMEOUT_MS }),
  ]);
  const familiesProblem = checkFamilies(families);
  if (familiesProblem) {
    throw new CatalogError('bad-data', FAMILIES_URL, `${FAMILIES_URL}: ${familiesProblem}`);
  }
  const categoriesProblem = checkCategories(categories);
  if (categoriesProblem) {
    throw new CatalogError('bad-data', CATEGORIES_URL, `${CATEGORIES_URL}: ${categoriesProblem}`);
  }
  return {
    families: families as CatalogFamily[],
    categories: categories as CatalogCategory[],
    fetchedAt: nowIso,
  };
}

// The session memo: a cached catalog is refreshed in the background at most once per session. A
// failed first fetch clears it so the next call tries again.
let sessionStarted = false;

/**
 * The catalog, cache first. A cached catalog is returned at once and refreshed in the background
 * (once per session, failures keep the cache). With nothing cached the lists are fetched, stored
 * and returned; when that fails the result is null. Never rejects, and with nothing cached it
 * settles within CATALOG_TIMEOUT_MS even when the network never answers.
 */
export async function loadCatalog(repo: CatalogRepository): Promise<Catalog | null> {
  let cached: Catalog | null = null;
  try {
    cached = await repo.get();
  } catch (e) {
    console.warn('Could not read the cached catalog:', e);
  }

  if (cached) {
    if (!sessionStarted) {
      sessionStarted = true;
      void fetchCatalog(new Date().toISOString())
        .then((fresh) => repo.put(fresh))
        .catch((e: unknown) => console.warn('Could not refresh the catalog:', e));
    }
    return cached;
  }

  try {
    const fresh = await fetchCatalog(new Date().toISOString());
    await repo.put(fresh);
    sessionStarted = true;
    return fresh;
  } catch (e) {
    console.warn('Could not load the catalog:', e);
    sessionStarted = false;
    return null;
  }
}

export function resetCatalogSession(): void {
  sessionStarted = false;
}
