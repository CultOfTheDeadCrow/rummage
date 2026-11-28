import type { SetFile } from '../data/types';
import { CatalogError, fetchJson } from './fetchJson';
import { checkSetFile } from './guards';
import { isValidSetNum } from './setNum';

// Downloads one set file. The set number is checked before the URL is built (T-02-04), and the
// file must be the one asked for.
export async function fetchSetFile(setNum: string): Promise<SetFile> {
  const url = `/data/v1/sets/${setNum}.json`;
  if (!isValidSetNum(setNum)) {
    throw new CatalogError('bad-data', url, `"${setNum}" is not a valid set number`);
  }
  const json = await fetchJson(url);
  const problem = checkSetFile(json);
  if (problem) {
    throw new CatalogError('bad-data', url, `${url}: ${problem}`);
  }
  const file = json as SetFile;
  if (file.setNum !== setNum) {
    throw new CatalogError('bad-data', url, `${url} holds a different set`);
  }
  return file;
}
