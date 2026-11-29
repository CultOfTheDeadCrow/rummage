import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page, type TestInfo } from '@playwright/test';

import type { SetFile, SetFilePart } from '../src/data/types';
import { addSetFromSearch, openSetCard } from './helpers';
import { routeSyntheticIndex } from './synthetic';

// Plan 03-10 (SORT-05, verification gap 2): the stepper's "found / required" count and its status
// line must be fully readable on a phone. A one-row stepper left about 51 px for the count at 390 px
// and about 16 px at 320 px, so a 3-digit total was ellipsised. The set below has 3- and 4-digit
// quantities (no fixture set has one: the largest is 36); the checks run at 320 and 390 px.

const FIXTURE_SET = path.resolve(
  __dirname,
  '../../server/pipeline/tests/fixtures/expected/sets/4535-1.json',
);

const TOUCH = 44;

interface FitPart {
  partNum: string;
  quantity: number;
  /** Counts up to 3 digits per side stay on one line from 320 px, 4 digits from 390 px. */
  oneLineAt: number;
}

const PARTS: FitPart[] = [
  { partNum: '3004', quantity: 350, oneLineAt: 320 },
  { partNum: '3062b', quantity: 1500, oneLineAt: 390 },
  { partNum: '2921', quantity: 12, oneLineAt: 320 },
];

/** FIT-1: three real Black parts of 4535-1 with the quantities above, so it passes the file shape. */
function buildFitSet(): SetFile {
  const source = JSON.parse(fs.readFileSync(FIXTURE_SET, 'utf8')) as SetFile;
  const parts = PARTS.map(({ partNum, quantity }) => {
    const row = source.parts.find((p) => p.partNum === partNum && p.colorId === 0);
    if (!row) throw new Error(`4535-1 has no black ${partNum}`);
    return { ...row, quantity } satisfies SetFilePart;
  });
  return {
    setNum: 'FIT-1',
    name: 'Stepper fit check',
    year: 2026,
    imgUrl: null,
    dataVersion: source.dataVersion,
    parts,
    spares: [],
  };
}

interface Measure {
  /** Problems found in the page for one tile; an empty list means the stepper fits. */
  problems: string[];
}

/**
 * Measures the count and status text of one tile, and its three controls, in the page.
 * - overflow: scrollWidth <= clientWidth, and the text's own box (a DOM Range) no wider than the node
 * - inside: the node's rectangle lies inside the tile's rectangle
 * - one line: the Range has one distinct line top, when `oneLine` is set for the count
 * - controls: each at least 44 x 44, and the count button overlaps neither - nor +
 */
async function measure(page: Page, key: string, oneLine: boolean): Promise<Measure> {
  return page.evaluate(
    ([tileKey, wantOneLine, touch]) => {
      const problems: string[] = [];
      const tile = document.querySelector(`[data-testid="part-tile-${tileKey}"]`);
      if (!tile) return { problems: [`tile ${tileKey} is not in the page`] };
      const tileRect = tile.getBoundingClientRect();

      for (const id of ['stepper-count', 'stepper-status']) {
        const node = tile.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
        if (!node) {
          problems.push(`${id} is missing`);
          continue;
        }
        const text = node.textContent ?? '';
        if (node.scrollWidth > node.clientWidth) {
          problems.push(
            `${id} "${text}": scrollWidth ${node.scrollWidth} > clientWidth ${node.clientWidth}`,
          );
        }
        const range = document.createRange();
        range.selectNodeContents(node);
        const textWidth = range.getBoundingClientRect().width;
        if (textWidth > node.clientWidth + 0.5) {
          problems.push(
            `${id} "${text}": text is ${textWidth} px wide in a ${node.clientWidth} px node`,
          );
        }
        const r = node.getBoundingClientRect();
        if (
          r.left < tileRect.left - 0.5 ||
          r.right > tileRect.right + 0.5 ||
          r.top < tileRect.top - 0.5 ||
          r.bottom > tileRect.bottom + 0.5
        ) {
          problems.push(`${id} "${text}" leaves its tile`);
        }
        if (id === 'stepper-count' && wantOneLine) {
          const tops = new Set([...range.getClientRects()].map((q) => Math.round(q.top)));
          if (tops.size !== 1) problems.push(`${id} "${text}" takes ${tops.size} lines`);
        }
      }

      const count = (
        tile.querySelector('[data-testid="stepper-count"]') as HTMLElement | null
      )?.closest('[role="button"]');
      const minus = tile.querySelector('[aria-label^="One fewer"]');
      const plus = tile.querySelector('[aria-label^="Found one more"]');
      const buttons = { count, minus, plus };
      const rects: Record<string, DOMRect> = {};
      for (const [name, el] of Object.entries(buttons)) {
        if (!el) {
          problems.push(`the ${name} button is missing`);
          continue;
        }
        const r = el.getBoundingClientRect();
        rects[name] = r;
        if (r.width < touch - 0.5 || r.height < touch - 0.5) {
          problems.push(
            `the ${name} button is ${r.width} x ${r.height}, under ${touch} x ${touch}`,
          );
        }
        if (
          r.left < tileRect.left - 0.5 ||
          r.right > tileRect.right + 0.5 ||
          r.bottom > tileRect.bottom + 0.5
        ) {
          problems.push(`the ${name} button leaves its tile`);
        }
      }
      const overlap = (a?: DOMRect, b?: DOMRect): boolean =>
        !!a &&
        !!b &&
        a.left < b.right - 0.5 &&
        b.left < a.right - 0.5 &&
        a.top < b.bottom - 0.5 &&
        b.top < a.bottom - 0.5;
      if (overlap(rects.count, rects.minus)) problems.push('the count button overlaps -');
      if (overlap(rects.count, rects.plus)) problems.push('the count button overlaps +');
      if (overlap(rects.minus, rects.plus)) problems.push('- overlaps +');
      return { problems };
    },
    [key, oneLine, TOUCH] as const,
  );
}

async function expectFits(page: Page, key: string, oneLine: boolean): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(async () => (await measure(page, key, oneLine)).problems).toEqual([]);
}

async function attachShot(page: Page, testInfo: TestInfo, width: number): Promise<void> {
  await testInfo.attach(`stepper-fit-${width}.png`, {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
}

for (const [width, height] of [
  [320, 640],
  [390, 844],
] as const) {
  test(`every count and status reads in full at ${width} px, with 3- and 4-digit quantities`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    const file = buildFitSet();
    await page.route('**/data/v1/sets/FIT-1.json', (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(file) }),
    );
    await routeSyntheticIndex(page, file);

    await page.goto('/');
    await addSetFromSearch(page, 'Stepper fit', /^Stepper fit check/);
    await openSetCard(page, /^Stepper fit check, FIT-1/);

    // Initial state: nothing found. The 4-digit count only has to stay in one line from 390 px.
    const expected: Record<string, [string, string]> = {
      '3004|0': ['0 / 350', '350 to find'],
      '3062b|0': ['0 / 1,500', '1,500 to find'],
      '2921|0': ['0 / 12', '12 to find'],
    };
    for (const part of PARTS) {
      const key = `${part.partNum}|0`;
      const tile = page.getByTestId(`part-tile-${key}`);
      await tile.scrollIntoViewIfNeeded();
      await expect(tile.getByTestId('stepper-count')).toHaveText(expected[key][0]);
      await expect(tile.getByTestId('stepper-status')).toHaveText(expected[key][1]);
      await expectFits(page, key, width >= part.oneLineAt);
    }
    await attachShot(page, testInfo, width);

    // Complete the two big parts with one tap on the count (fill), then measure "N / N" and
    // "All found".
    for (const part of PARTS.filter((p) => p.quantity > 100)) {
      const key = `${part.partNum}|0`;
      const tile = page.getByTestId(`part-tile-${key}`);
      await tile.scrollIntoViewIfNeeded();
      const total = part.quantity.toLocaleString('en-US');
      await tile.getByRole('button', { name: new RegExp(`^Mark all ${total} `) }).click();
      await expect(tile.getByTestId('stepper-count')).toHaveText(`${total} / ${total}`);
      await expect(tile.getByTestId('stepper-status')).toHaveText('All found');
      await tile.scrollIntoViewIfNeeded();
      await expectFits(page, key, width >= part.oneLineAt);
    }
  });
}
