import type { SetPartRecord } from '../data/types';

// A short summary of what a survival database holds, shown before and after an app close, a
// reboot or an update (D-07): how many sets, the total found count, and a checksum over every
// part's found value. Same data gives the same checksum in any row order.
export interface Fingerprint {
  sets: number;
  found: number;
  checksum: string;
}

// 32-bit FNV-1a over UTF-16 code units, as 8 hex digits.
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function fingerprint(partsBySet: Record<string, SetPartRecord[]>): Fingerprint {
  const lines: string[] = [];
  let found = 0;
  for (const rows of Object.values(partsBySet)) {
    for (const p of rows) {
      lines.push(`${p.setNum}:${p.partNum}:${p.colorId}:${p.found}`);
      found += p.found;
    }
  }
  // Plain code-unit order, so the checksum does not depend on how the engine ordered its rows.
  lines.sort();
  return { sets: Object.keys(partsBySet).length, found, checksum: fnv1a(lines.join('\n')) };
}
