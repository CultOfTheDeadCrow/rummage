import type { SetFile } from '../data/types';
import { CatalogError, fetchJson } from './fetchJson';
import { isValidSetNum } from './setNum';

// Downloads one set file. The set number is checked before the URL is built (T-02-04), and the
// file must be the one asked for.
export async function fetchSetFile(setNum: string): Promise<SetFile> {
  const url = `/data/v1/sets/${setNum}.json`;
  if (!isValidSetNum(setNum)) {
    throw new CatalogError('bad-data', url, `"${setNum}" is not a valid set number`);
  }
  const json = (await fetchJson(url)) as SetFile | null;
  if (json?.setNum !== setNum) {
    throw new CatalogError('bad-data', url, `${url} holds a different set`);
  }
  return json;
}
