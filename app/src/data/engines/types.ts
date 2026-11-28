import type { SubsetTarget } from '../contract/cases';

// What a spike engine adds to the repository subset (D-05): lifecycle, so the harness can create a
// fresh database for every run and delete it afterwards. destroy() closes and deletes the database.
export type SpikeEngine = SubsetTarget & {
  readonly label: string;
  open(): Promise<void>;
  close(): Promise<void>;
  destroy(): Promise<void>;
};
