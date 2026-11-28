import type { Repositories } from './repositories';

// Native builds come later (PROJECT constraints); the web file is the only implementation today.
export async function createRepositories(): Promise<Repositories> {
  throw new Error('Native storage is not implemented yet');
}
