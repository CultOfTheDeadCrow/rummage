import { createDexieRepositories } from './engines/dexie/DexieEngine';
import type { Repositories } from './repositories';

// The storage engine the user picked after the device spike (APP-03, D-05): Dexie on IndexedDB, in
// the `rummage` database. The spike's databases are named rummage-spike* and are never opened here.
export async function createRepositories(): Promise<Repositories> {
  return createDexieRepositories('rummage');
}
