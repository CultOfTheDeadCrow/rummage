import { createMemoryRepositories } from './memory/MemoryRepositories';
import type { Repositories } from './repositories';

// Plan 02-08 replaces this with the engine the user picks after the device spike. No engine is
// adopted before that pick (ROADMAP open decision, D-05), so the web build keeps data in memory.
export async function createRepositories(): Promise<Repositories> {
  return createMemoryRepositories();
}
