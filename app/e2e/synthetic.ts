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

/**
 * Adds the synthetic set to the served set index, so the Add set search finds it. The real fixture
 * index is fetched and extended; every other entry stays as it is.
 */
export async function routeSyntheticIndex(page: Page, file: SetFile): Promise<void> {
  await page.route('**/data/v1/sets/index.json', async (route) => {
    const response = await route.fetch();
    const index = (await response.json()) as unknown[];
    index.push({
      setNum: file.setNum,
      name: file.name,
      year: file.year,
      numParts: file.parts.reduce((sum, p) => sum + p.quantity, 0),
      imgUrl: null,
    });
    await route.fulfill({ response, json: index });
  });
}
