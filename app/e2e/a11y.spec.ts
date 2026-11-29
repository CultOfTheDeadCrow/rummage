import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard } from './helpers';

// Plan 03-06, Task 3 (SORT-10): the accessibility semantics in the real browser DOM, the keyboard
// focus outline and the touch rules on the stepper. Racing Leopard (1403-1) opens on Yellows and
// tans, whose only part is the helmet figure; 4535-1 opens on Blacks with category headings.

const HELMET =
  'Duplo Figure, Early, Helmet Black, Yellow Legs, Green Suspenders and Black Bear Head Print, Yellow';
const PLUS = `Found one more ${HELMET}`;

async function openRacingLeopard(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);
}

test('roles, states, headings and text labels in the DOM', async ({ page }) => {
  await openRacingLeopard(page);

  // The Hide found switch: role switch with a changing aria-checked.
  const hide = page.getByRole('switch', { name: 'Hide found' });
  await expect(hide).toHaveAttribute('aria-checked', 'false');
  await hide.click();
  await expect(hide).toHaveAttribute('aria-checked', 'true');
  await hide.click();
  await expect(hide).toHaveAttribute('aria-checked', 'false');

  // The set's ring is a progressbar with a spoken label and a value.
  const ring = page.getByRole('progressbar', { name: '0 percent found' }).first();
  await expect(ring).toHaveAttribute('aria-valuenow', '0');

  // Chips are toggle buttons; the selected one is pressed.
  await expect(page.getByRole('button', { name: 'Blues, 1 left', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(
    page.getByRole('button', { name: 'Yellows and tans, 1 left', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  // The pile heading is an h2. The tile's meta line names the colour in text.
  await expect(
    page.getByRole('heading', { level: 2, name: 'Yellows and tans', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Yellow · 75729pr0007', { exact: true })).toBeVisible();

  // The + button: no double-tap zoom delay. The class of control is read from the live DOM.
  const plus = page.getByRole('button', { name: PLUS, exact: true });
  await expect(plus).toHaveCSS('touch-action', 'manipulation');

  // Done is written out in text, on the tile and on the chip, not only shown by colour.
  await plus.click();
  await expect(page.getByText('All found', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Yellows and tans, done', exact: true }).getByText('Done', {
      exact: true,
    }),
  ).toBeVisible();
});

test('a pile of 4535-1 groups its parts under level 3 category headings', async ({ page }) => {
  await page.goto('/');
  await addSetFromSearch(page, '4535', /^LEGO Express Deluxe/);
  await openSetCard(page, /^LEGO Express Deluxe, 4535-1/);
  await expect(page.getByRole('heading', { level: 2, name: 'Blacks', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3 }).first()).toBeVisible();
});

test('keyboard focus on a stepper control shows a 2 px accent outline', async ({ page }) => {
  await openRacingLeopard(page);
  await expect(page.getByRole('button', { name: PLUS, exact: true })).toBeVisible();

  // Tab until a stepper control has focus (the Back button, the rail and the header come first).
  let label: string | null = null;
  for (let i = 0; i < 40 && label === null; i++) {
    await page.keyboard.press('Tab');
    label = await page.evaluate(() => {
      const active = document.activeElement?.getAttribute('aria-label') ?? '';
      return /^(Found one more|One fewer|Mark all)/.test(active) ? active : null;
    });
  }
  expect(label, 'a stepper control received keyboard focus').not.toBeNull();

  const outline = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element);
    return {
      width: style.outlineWidth,
      style: style.outlineStyle,
      color: style.outlineColor,
      offset: style.outlineOffset,
    };
  });
  expect(outline).toEqual({
    width: '2px',
    style: 'solid',
    color: 'rgb(245, 177, 61)',
    offset: '2px',
  });
});

test('under reduced motion a completed part still waits, then moves without the fade', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openRacingLeopard(page);

  await page.getByRole('button', { name: PLUS, exact: true }).click();
  await expect(page.getByText('All found', { exact: true })).toBeVisible();

  // It has not moved yet; within two seconds it is under "Found (1)".
  const found = page.getByRole('heading', { name: 'Found (1)', exact: true });
  await expect(found).toHaveCount(0);
  await expect(found).toBeVisible({ timeout: 2000 });
  await expect(page.getByTestId(/^part-tile-/)).toHaveCount(1);
  await expect(page.getByTestId(/^part-tile-/)).toHaveCSS('opacity', '1');
});
