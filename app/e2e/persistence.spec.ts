import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { chromium, expect, test } from '@playwright/test';

// ROADMAP criterion 2 and SETS-01: a set added through Add set is still on the Sets tab after the
// browser is closed and opened again on the same profile.
test('an added set is still on the Sets tab after closing and reopening the browser', async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rummage-profile-'));
  const options = { baseURL: 'http://localhost:8100' };
  try {
    const first = await chromium.launchPersistentContext(profile, options);
    const page = await first.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Add set' }).click();
    await page.getByLabel('Search sets').fill('leopard');
    await page.getByRole('button', { name: /^Racing Leopard/ }).click();
    await expect(page.getByText('1403-1 · 3 parts', { exact: true })).toBeVisible();
    await first.close();

    const second = await chromium.launchPersistentContext(profile, options);
    const reopened = await second.newPage();
    await reopened.goto('/');
    await expect(reopened.getByText('Racing Leopard', { exact: true })).toBeVisible();
    await expect(reopened.getByText('1403-1 · 3 parts', { exact: true })).toBeVisible();
    await second.close();
  } finally {
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
