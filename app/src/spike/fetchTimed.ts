import { CatalogError } from '../catalog/fetchJson';
import { checkSetFile } from '../catalog/guards';
import { isValidSetNum } from '../catalog/setNum';
import type { SetFile } from '../data/types';

// fetchSetFile with the two phases of an Add set timed apart (RESEARCH Pattern 5): fetch is the
// request plus reading the body, parse is JSON.parse plus the shape check. The same checks as
// fetchSetFile run, so nothing unchecked reaches addSet.
export async function fetchSetFileTimed(
  setNum: string,
): Promise<{ file: SetFile; fetchMs: number; parseMs: number }> {
  const url = `/data/v1/sets/${setNum}.json`;
  if (!isValidSetNum(setNum)) {
    throw new CatalogError('bad-data', url, `"${setNum}" is not a valid set number`);
  }

  const t0 = performance.now();
  let text: string;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new CatalogError('http', url, `${url} answered ${response.status}`, response.status);
    }
    text = await response.text();
  } catch (e) {
    if (e instanceof CatalogError) throw e;
    throw new CatalogError('offline', url, `Could not reach ${url}: ${String(e)}`);
  }
  const t1 = performance.now();

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new CatalogError('bad-data', url, `${url} is not valid JSON`);
  }
  const problem = checkSetFile(json);
  if (problem) throw new CatalogError('bad-data', url, `${url}: ${problem}`);
  const file = json as SetFile;
  if (file.setNum !== setNum)
    throw new CatalogError('bad-data', url, `${url} holds a different set`);
  return { file, fetchMs: t1 - t0, parseMs: performance.now() - t1 };
}
