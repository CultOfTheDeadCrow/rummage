import fs from 'node:fs';
import path from 'node:path';

import type { Page } from '@playwright/test';

import type { SetFile } from '../src/data/types';
import { buildSyntheticSet } from '../src/spike/syntheticSet';

/**
 * Answers /data/v1/sets/SYNTH1500-1.json with a 1,500-row set built from the fixture pool, the same
 * generator the spike data uses, so a test needs no pipeline run.
 */
export async function routeSynthetic1500(page: Page): Promise<SetFile> {
  const dir = path.resolve(__dirname, '../../server/pipeline/tests/fixtures/expected/sets');
  const pool = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'index.json')
    .flatMap((f) => (JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as SetFile).parts);
  const synthetic = buildSyntheticSet(pool, {
    count: 1500,
    seed: 20261128,
    setNum: 'SYNTH1500-1',
    name: 'Synthetic worst case, 1,500 rows',
    year: 2026,
    dataVersion: '2026-11-28',
  });
  await page.route('**/data/v1/sets/SYNTH1500-1.json', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(synthetic) }),
  );
  return synthetic;
}
