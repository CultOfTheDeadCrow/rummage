import { expect, test } from '@playwright/test';

import { createFakeSyncServer, installSyncFake } from './syncFake';

// The sync server's invite code and capacity limit as the user meets them: Settings asks for the
// invite code in words, takes it, and syncs; a full server is explained in text.

const KEY_TEXT = /^[0-7][0-9A-HJKMNP-TV-Z]{3}(-[0-9A-HJKMNP-TV-Z]{4}){5}-[0-9A-HJKMNP-TV-Z]{2}$/;
const INVITE = 'family-code-42';
const INVITE_REQUIRED_COPY =
  'This sync server needs an invite code before it saves a new sync key. Enter the code below. Your counts are safe on this device.';
const NOT_ACCEPTED = "The server didn't accept this invite code. Check it and save it again.";
const NOTICE_SENTENCE = 'Sync needs an invite code.';

function progressRequests(server: ReturnType<typeof createFakeSyncServer>, method: string) {
  return server.requests.filter((r) => r.path === '/api/v1/progress' && r.method === method);
}

test('the app asks for the invite code, takes it and syncs', async ({ page, context }) => {
  const server = createFakeSyncServer({ inviteCode: INVITE });
  await installSyncFake(context, server);
  await page.goto('/');

  const notice = page.getByRole('button', { name: `${NOTICE_SENTENCE} Open Settings.` });
  await expect(notice).toBeVisible();
  await notice.click();
  await expect(page).toHaveURL(/\/settings$/);

  const status = page.getByTestId('sync-status');
  const field = page.getByRole('textbox', { name: 'Invite code' });
  await expect(status).toHaveText(INVITE_REQUIRED_COPY);
  await expect(field).toBeVisible();
  const key = ((await page.getByTestId('sync-key').textContent()) ?? '').replaceAll('-', '');
  expect(key).toMatch(/^[0-9A-Z]{26}$/);
  await expect(page.getByTestId('sync-key')).toHaveText(KEY_TEXT);

  // The server waits for a code: a reload starts the app again but makes no further request.
  const putsBefore = progressRequests(server, 'PUT').length;
  await page.reload();
  await expect(page.getByTestId('sync-status')).toHaveText(INVITE_REQUIRED_COPY);
  await page.waitForTimeout(1_500);
  expect(progressRequests(server, 'PUT')).toHaveLength(putsBefore);

  // A wrong code keeps the field and says so in words.
  await page.getByRole('textbox', { name: 'Invite code' }).fill('wrong-code');
  await page.getByRole('button', { name: 'Save invite code' }).click();
  await expect(page.getByText(NOT_ACCEPTED)).toBeVisible();
  await expect(page.getByTestId('sync-status')).toHaveText(INVITE_REQUIRED_COPY);

  // The right code syncs and the field goes away.
  await page.getByRole('textbox', { name: 'Invite code' }).fill(`  ${INVITE} `);
  await page.getByRole('button', { name: 'Save invite code' }).click();
  await expect(page.getByTestId('sync-status')).toHaveText('Synced just now');
  await expect(page.getByRole('textbox', { name: 'Invite code' })).toHaveCount(0);
  expect(server.doc(key)).toBeDefined();

  // The code travels only in a PUT header: never in a URL or a body, never on a GET.
  const puts = progressRequests(server, 'PUT');
  for (const put of puts) {
    expect(put.search).toBe('');
    expect(put.body ?? '').not.toContain(INVITE);
    expect(put.body ?? '').not.toContain('wrong-code');
  }
  expect(puts.filter((p) => p.inviteCode === INVITE).length).toBeGreaterThan(0);
  expect(puts.at(-1)?.inviteCode).toBe(INVITE);
  for (const get of progressRequests(server, 'GET')) {
    expect(get.inviteCode).toBeNull();
  }
});

test('a full server is explained in text and asks for no code', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  server.failNext(507, { error: 'capacity_reached' });
  await page.goto('/settings');

  await expect(page.getByTestId('sync-status')).toHaveText(/^The sync server is full/);
  await expect(page.getByRole('textbox', { name: 'Invite code' })).toHaveCount(0);
});
