import type { CatalogRepository } from '../data/repositories';
import type { Catalog, CatalogCategory, CatalogFamily } from '../data/types';
import { CatalogError, fetchJson } from './fetchJson';
import { checkCategories, checkFamilies } from './guards';

export const FAMILIES_URL = '/data/v1/families.json';
export const CATEGORIES_URL = '/data/v1/categories.json';

/** Downloads both lists and shape-checks them. Throws a CatalogError: nothing unchecked returns. */
export async function fetchCatalog(nowIso: string): Promise<Catalog> {
  const [families, categories] = await Promise.all([
    fetchJson(FAMILIES_URL),
    fetchJson(CATEGORIES_URL),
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
 * and returned; when that fails the result is null. Never rejects.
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
