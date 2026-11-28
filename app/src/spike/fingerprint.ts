import type { SetPartRecord } from '../data/types';

// RED stub: reports an empty store. Replaced in the GREEN commit.
export interface Fingerprint {
  sets: number;
  found: number;
  checksum: string;
}

export function fingerprint(partsBySet: Record<string, SetPartRecord[]>): Fingerprint {
  void partsBySet;
  return { sets: 0, found: 0, checksum: '00000000' };
}
