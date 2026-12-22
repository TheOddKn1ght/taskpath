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
  await signIn(page);
  await expect(page.locator('#error-banner')).toContainText('Temporarily unavailable.');
  await expect(page.locator('#save-status')).toContainText('Sync paused');
  await page.waitForLoadState('networkidle', { timeout: 5000 });
  expect(attempts).toBeLessThanOrEqual(2);
  await page.unroute('**/api/sync*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
  await expect(page.locator('#error-banner')).toHaveCount(0);
  await expect(page.locator('.column.today')).toBeVisible();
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
