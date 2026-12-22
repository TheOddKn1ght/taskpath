import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function signIn(page: Page, existingId?: string) {
  const userId: string =
    existingId ?? (await (await page.request.get('/test-account?fresh=1')).json()).userId;
  await page.goto('/');
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill('browser harness password 2026');
  await page.locator('#unlock-submit').click();
  return userId;
}

test('a failed first download settles and can be retried', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/sync*', (route) => {
    attempts++;
    return route.fulfill({ status: 503, json: { error: 'Temporarily unavailable.' } });
  });
  const userId = await signIn(page);
  await expect(page.locator('#error-banner')).toContainText('Temporarily unavailable.');
  await expect(page.locator('#save-status')).toContainText('Sync paused');
  await page.waitForLoadState('networkidle', { timeout: 5000 });
  expect(attempts).toBeLessThanOrEqual(2);
  await page.locator('.app-menu').click();
  await page.getByRole('menuitem', { name: 'User ID and nickname…' }).click();
  const profile = page.locator('#nickname-dialog');
  await expect(profile.getByLabel('User ID', { exact: true })).toHaveValue(userId);
  await expect(profile.getByLabel('Nickname (optional)')).not.toBeEditable();
  await expect(profile.getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.unroute('**/api/sync*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
  await expect(page.locator('#error-banner')).toHaveCount(0);
  await expect(page.locator('.column.today')).toBeVisible();
});

test('retry an interrupted task request without losing Undo or a local change', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.routeWebSocket('**/api/events*', () => {});
  await signIn(page);
  const status = page.locator('#save-status');
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill('Return the book');
  await page.locator('#save-task').click();
  const complete = page.getByRole('button', { name: 'Complete Return the book', exact: true });
  await expect(complete).toBeVisible();
  await expect(status).toHaveText('All changes synced');
  await page.waitForLoadState('networkidle');

  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let hold = false;
  await page.route('**/api/sync*', async (route) => {
    if (hold) await gate;
    await route.abort();
  });
  await complete.click();
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeVisible();
  await expect(status).toHaveText('Sync interrupted · 1 change saved on this device');
  const retry = page.locator('.workspace-sync button');
  await expect(retry).toHaveText('Try again');
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  hold = true;
  try {
    await retry.click();
    await expect(retry).toBeDisabled();
    await expect(retry).toHaveAttribute('aria-busy', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    release();
  }
  await expect(retry).toBeEnabled();
  await undo.click();
  await expect(complete).toBeVisible();
  await expect(status).toContainText('2 changes saved on this device');
  await page.unroute('**/api/sync*');
  await retry.click();
  await expect(status).toHaveText('All changes synced');
  await expect(retry).toHaveCount(0);
});

test('a slow first file check keeps the status pending without blocking task sync', async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/files', async (route) => {
    await gate;
    await route.continue();
  });
  const status = page.locator('#save-status');
  try {
    const checking = page.waitForRequest('**/api/files');
    await signIn(page);
    await checking;
    await expect(status).toContainText('Checking files…');
    await page.locator('#new-task').click();
    await page.locator('#task-title').fill('Save while checking files');
    const sent = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/sync') &&
        response.request().method() === 'POST' &&
        response.ok(),
      { timeout: 5000 },
    );
    await page.locator('#save-task').click();
    await sent;
    await expect(status).toContainText('Checking files…');
  } finally {
    release();
  }
  await expect(status).toContainText('All changes synced');
});

test('a second file added during an upload syncs without waiting for polling', async ({ page }) => {
  // Avoid a server change notice masking a missed local request.
  await page.routeWebSocket('**/api/events*', () => {});
  await signIn(page);
  const status = page.locator('#save-status');
  await expect(status).toContainText('All changes synced');
  await page.waitForLoadState('networkidle');
  await page.locator('[data-view="files"]').click();
  const add = (name: string) =>
    page.locator('#files-view input[type=file]').setInputFiles({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from('file'),
    });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/files', async (route) => {
    if (route.request().method() === 'PUT') await gate;
    await route.continue();
  });
  try {
    const uploading = page.waitForRequest(
      (request) => request.method() === 'PUT' && request.url().endsWith('/api/files'),
    );
    await add('first.txt');
    await uploading;
    await add('second.txt');
    await expect(status).toContainText('2 files pending');
  } finally {
    release();
  }
  await expect(status).toContainText('All changes synced');
  await expect(page.locator('.file-row')).toContainText(['Available offline', 'Available offline']);
});

test('the board status follows a failed upload through reconnect', async ({ page, context }) => {
  await page.route('**/api/files', (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 507 }) : route.continue(),
  );
  await signIn(page);
  const status = page.locator('#save-status');
  await expect(status).toContainText('All changes synced');
  await page.waitForLoadState('networkidle');
  await page.locator('[data-view="files"]').click();
  await page.locator('#files-view input[type=file]').setInputFiles({
    name: 'queued.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('offline file'),
  });
  await expect(status).toContainText('1 file pending · File sync paused');
  await page.locator('[data-view="board"]').click();
  await expect(status).toContainText('1 file pending · File sync paused');
  const viewFiles = page.getByRole('link', { name: 'View files' });
  await viewFiles.click();
  await expect(page.locator('.file-row')).toContainText('Waiting for space');
  await page.locator('[data-view="board"]').click();
  await context.setOffline(true);
  await expect(status).toContainText('Offline');
  await expect(status).toContainText('1 file pending');
  await page.unroute('**/api/files');
  await context.setOffline(false);
  await expect(status).toContainText('All changes synced');
  await expect(viewFiles).toHaveCount(0);
  await page.locator('[data-view="files"]').click();
  await expect(page.locator('.file-row')).toContainText('Available offline');
});

test('a rejected file does not prevent adding or downloading the next file', async ({
  page,
  browser,
  baseURL,
}) => {
  const userId = await signIn(page);
  await expect(page.locator('#save-status')).toContainText('All changes synced');
  await page.locator('[data-view="files"]').click();
  const brokenImage = Buffer.alloc(2500);
  brokenImage.set([137, 80, 78, 71, 13, 10, 26, 10]);
  await page.locator('#files-view input[type=file]').setInputFiles([
    { name: 'bad\\name.txt', mimeType: 'text/plain', buffer: Buffer.from('not saved') },
    { name: 'partial.png', mimeType: 'image/png', buffer: brokenImage },
  ]);
  await expect(page.locator('.files-status')).toContainText('Could not add “bad\\name.txt”');
  await expect(page.locator('.file-row')).toContainText('Available offline');
  await expect(page.locator('.files-usage')).toContainText('2.5 KB on this device');
  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('dialog', { name: 'partial.png' });
  await expect(preview.getByRole('alert')).toContainText('This image cannot be displayed.');
  const download = page.waitForEvent('download');
  await preview.getByRole('link', { name: 'Download original' }).click();
  expect((await download).suggestedFilename()).toBe('partial.png');

  const other = await browser.newPage({ baseURL, serviceWorkers: 'block' });
  try {
    await other.route('**/api/files/*', (route) => route.abort());
    await signIn(other, userId);
    await other.locator('[data-view="files"]').click();
    await expect(other.locator('.file-row')).toContainText('partial.png');
    await expect(other.locator('.files-usage')).toContainText('0 bytes on this device · 2.5 KB');
    await expect(other.locator('#save-status')).toContainText('1 file pending');
  } finally {
    await other.close();
  }
});

test('a stale rename or delete cannot replace a newer file version from another tab', async ({
  page,
  context,
}) => {
  const userId = await signIn(page);
  const files = page.locator('[data-view="files"]');
  await files.click();
  await page.locator('#files-view input[type=file]').setInputFiles({
    name: 'draft.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('keep me'),
  });
  await expect(page.locator('.file-row')).toContainText('Available offline');
  const other = await context.newPage();
  await signIn(other, userId);
  await other.locator('[data-view="files"]').click();
  const open = async (tab: Page, action: 'Rename' | 'Delete') => {
    await tab.locator('.file-menu-trigger').click();
    await tab.getByRole('menuitem', { name: action, exact: true }).click();
  };
  const dialog = page.locator('#file-action');
  for (const action of ['Rename', 'Delete'] as const) {
    await open(page, action);
    if (action === 'Rename') await page.getByLabel('Filename', { exact: true }).fill('stale.txt');
    await open(other, 'Rename');
    const updated = `before-${action}.txt`;
    await other.getByLabel('Filename', { exact: true }).fill(updated);
    await other.locator('#file-action').getByRole('button', { name: 'Save' }).click();
    await expect(other.locator('.file-row')).toContainText(updated);
    await dialog
      .getByRole('button', { name: action === 'Rename' ? 'Save' : 'Delete permanently' })
      .click();
    await expect(dialog.getByRole('alert')).toContainText('This file changed.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.file-row')).toContainText(updated);
    await expect(page.locator('.file-row')).toContainText('Available offline');
  }
});

async function holdSelection(page: Page) {
  await signIn(page);
  const status = page.locator('#save-status');
  await expect(status).toContainText('All changes synced');
  await page.locator('[data-view="files"]').click();
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      if (this.name === 'held.txt') {
        await new Promise((resolve) => {
          window.addEventListener('release-read', resolve, { once: true });
          document.body.dataset.reading = 'yes';
        });
      }
      return read.call(this);
    };
  });
  const choose = page.locator('#files-view input[type=file]');
  const file = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name) });
  await choose.setInputFiles([file('held.txt'), file('bad\\name.txt'), file('last.txt')]);
  await expect(page.locator('body')).toHaveAttribute('data-reading', 'yes');
  await expect(status).toContainText('Adding 3 files…');
  return () => page.evaluate(() => window.dispatchEvent(new Event('release-read')));
}

test('local preparation continues across views, keeping failure names in Files', async ({
  page,
}) => {
  const release = await holdSelection(page);
  const status = page.locator('#save-status');
  await page.locator('[data-view="board"]').click();
  await expect(status).toContainText('Adding 3 files…');
  await release();
  await expect(status).toHaveText('1 file not added');
  await expect(page.locator('body')).not.toContainText('bad\\name');
  await page.getByRole('link', { name: 'View files' }).click();
  await expect(page.locator('.file-row')).toHaveCount(2);
  await expect(page.locator('.files-list')).toContainText('last.txt');
  await expect(page.locator('.files-status')).toContainText('Could not add “bad\\name.txt”');
  await page.getByRole('button', { name: 'Dismiss file errors' }).click();
  await expect(status).toHaveText('All changes synced');
});

test('locking stops local preparation even when another account opens in the same tab', async ({
  page,
}) => {
  const release = await holdSelection(page);
  await page.getByRole('button', { name: 'Lock workspace', exact: true }).click();
  const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill('browser harness password 2026');
  await page.locator('#unlock-submit').click();
  const status = page.locator('#save-status');
  await expect(status).toHaveText('All changes synced');
  await release();
  await page.locator('[data-view="files"]').click();
  const retry = page.getByRole('button', { name: 'Retry sync' });
  await retry.click();
  await expect(retry).toBeEnabled();
  await expect(page.locator('.files-empty')).toBeVisible();
  await expect(page.locator('.files-status')).toBeEmpty();
  await expect(status).toHaveText('All changes synced');
});

test('long file names, storage usage and image actions fit on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  await page.locator('[data-view="files"]').click();
  const name = 'x'.repeat(160) + '.png';
  await page.locator('#files-view input[type=file]').setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: Buffer.alloc(5000),
  });
  await expect(page.getByRole('article', { name })).toContainText('Available offline');
  await expect(page.getByRole('meter', { name: 'Synced storage' })).toHaveAttribute(
    'value',
    '5000',
  );
  for (const button of await page.locator('.file-actions button').all()) {
    const bounds = (await button.boundingBox())!;
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.locator('.file-menu-trigger').click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete file' });
  await expect(dialog).toContainText(name);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
