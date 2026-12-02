import { fetchJson } from './fetchJson';
import { checkMeta } from './guards';

export const META_URL = '/data/v1/meta.json';

const META_TIMEOUT_MS = 10_000;

// Reads the data version the device was served (the service worker answers it from its cache when
// offline). Never throws: any failure or malformed file is null and the caller falls back.
export async function fetchMeta(): Promise<{ dataVersion: string } | null> {
  try {
    const json = await fetchJson(META_URL, { timeoutMs: META_TIMEOUT_MS });
    if (checkMeta(json) !== null) return null;
    return { dataVersion: (json as { dataVersion: string }).dataVersion };
  } catch {
    return null;
  }
}
