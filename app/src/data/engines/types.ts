import type { Repositories } from '../repositories';

// What the spike page needs from an engine on top of the repositories: lifecycle, so the harness
// can create a fresh database for every run and delete it afterwards. destroy() closes and deletes
// the database.
export type SpikeEngine = Repositories & {
  readonly label: string;
  open(): Promise<void>;
  close(): Promise<void>;
  destroy(): Promise<void>;
};
