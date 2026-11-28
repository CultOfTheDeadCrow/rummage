import type { SpikeEngine } from '../data/engines/types';
import type { SetFile, SetPartRecord } from '../data/types';
import { fingerprint, type Fingerprint } from './fingerprint';
import type { LaunchLoad } from './scorecard';

// Survival evidence for D-07: data that must come back after an app close, a reboot, an iOS storage
// wipe or an update. These operate on a survival database (rummage-spike*), never on a benchmark
// one, and each takes an engine the caller has opened.

const TAPS_PER_RECORD = 10;
const OFFLINE_TAPS = 20;

const now = () => new Date().toISOString();

export async function readFingerprint(
  engine: SpikeEngine,
  setNums: string[],
): Promise<Fingerprint> {
  const partsBySet: Record<string, SetPartRecord[]> = {};
  for (const setNum of setNums) {
    if (await engine.sets.getSet(setNum)) partsBySet[setNum] = await engine.sets.loadParts(setNum);
  }
  return fingerprint(partsBySet);
}

/**
 * Adds any missing spike set (the only network use, through getFile), then raises found by 1 on
 * the first TAPS_PER_RECORD parts of each set, in key order, that are not complete.
 */
export async function recordTaps(
  engine: SpikeEngine,
  setNums: string[],
  getFile: (setNum: string) => Promise<SetFile>,
): Promise<void> {
  for (const setNum of setNums) {
    if (!(await engine.sets.getSet(setNum))) {
      await engine.sets.addSet(await getFile(setNum), now());
    }
    const rows = await engine.sets.loadParts(setNum);
    for (const row of rows.filter((r) => r.found < r.required).slice(0, TAPS_PER_RECORD)) {
      await engine.progress.setFound(setNum, row.partNum, row.colorId, row.found + 1, now());
    }
  }
}

export interface OfflineResult {
  ok: boolean;
  detail: string;
}

/**
 * Without any network request: raises up to OFFLINE_TAPS incomplete parts by 1, reads them back,
 * lowers them again and confirms the fingerprint is the one from before.
 */
export async function offlineCheck(engine: SpikeEngine, setNums: string[]): Promise<OfflineResult> {
  try {
    const before = await readFingerprint(engine, setNums);
    if (before.sets === 0)
      return { ok: false, detail: 'no stored spike set, run Record taps first' };

    const targets: SetPartRecord[] = [];
    for (const setNum of setNums) {
      if (targets.length >= OFFLINE_TAPS) break;
      const rows = await engine.sets.loadParts(setNum);
      for (const row of rows) {
        if (targets.length >= OFFLINE_TAPS) break;
        if (row.found < row.required) targets.push(row);
      }
    }
    if (targets.length === 0) return { ok: false, detail: 'every stored part is already complete' };

    for (const t of targets) {
      const stored = await engine.progress.setFound(
        t.setNum,
        t.partNum,
        t.colorId,
        t.found + 1,
        now(),
      );
      if (stored !== t.found + 1) {
        return { ok: false, detail: `${t.setNum} ${t.partNum}: stored ${String(stored)}` };
      }
    }
    for (const setNum of new Set(targets.map((t) => t.setNum))) {
      const rows = await engine.sets.loadParts(setNum);
      for (const t of targets.filter((x) => x.setNum === setNum)) {
        const row = rows.find((r) => r.partNum === t.partNum && r.colorId === t.colorId);
        if (row?.found !== t.found + 1) {
          return { ok: false, detail: `${t.setNum} ${t.partNum}: read back ${String(row?.found)}` };
        }
      }
    }
    for (const t of targets) {
      await engine.progress.setFound(t.setNum, t.partNum, t.colorId, t.found, now());
    }

    const after = await readFingerprint(engine, setNums);
    if (after.checksum !== before.checksum || after.found !== before.found) {
      return {
        ok: false,
        detail: `fingerprint changed from ${before.checksum} to ${after.checksum}`,
      };
    }
    return { ok: true, detail: `${targets.length} taps written and restored` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Open plus the first loadParts of each stored spike set, as the since-launch load of D-07. */
export async function sinceLaunch(
  engine: SpikeEngine,
  setNums: string[],
): Promise<{ openMs: number; loads: LaunchLoad[] }> {
  const t0 = performance.now();
  await engine.open();
  const openMs = performance.now() - t0;
  const loads: LaunchLoad[] = [];
  for (const setNum of setNums) {
    if (!(await engine.sets.getSet(setNum))) continue;
    const t1 = performance.now();
    await engine.sets.loadParts(setNum);
    loads.push({ setNum, ms: openMs + (performance.now() - t1) });
  }
  return { openMs, loads };
}
