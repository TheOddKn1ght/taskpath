import { expect, test } from '@playwright/test';

test('sign-in help and password visibility are keyboard accessible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const help = page.getByRole('button', { name: 'Sign-in help' });
  await help.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('no password reset');
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await expect(page.getByRole('checkbox', { name: 'Remember this device' })).not.toBeChecked();
  const password = page.getByLabel('Password', { exact: true });
  await page.getByLabel('User ID').fill('nickname');
  await password.fill('mistyped password');
  const show = page.getByRole('button', { name: 'Show password', exact: true });
  await show.press('Space');
  await expect(password).toHaveAttribute('type', 'text');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue('mistyped password');
  await show.click();
  await password.press('Enter');
  await expect(page.getByRole('alert')).toContainText('user ID');
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue('');
});

test('a narrow invitation shows the full ID and allows manual copying', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/test-invitation');
  await page.getByRole('link').click();
  const field = page.getByLabel('User ID', { exact: true });
  const id = await field.inputValue();
  expect(id).toMatch(/^u_[a-f0-9]{32}$/);
  expect(await field.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error('Permission denied');
        },
      },
    }),
  );
  const copy = page.getByRole('button', { name: 'Copy user ID' });
  await copy.click();
  await expect(page.getByText('Copy the selected ID manually.')).toBeVisible();
  expect(
    await field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual([0, id.length]);
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value;
        },
      },
    }),
  );
  await copy.click();
  await expect(copy).toHaveText('Copied');
  await expect(page.locator('body')).toHaveAttribute('data-copied', id);
  await page.getByLabel('Password', { exact: true }).fill('first password to test');
  await page.getByLabel('Confirm password', { exact: true }).fill('different test password');
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByRole('alert')).toContainText('do not match');
  for (const label of ['Password', 'Confirm password']) {
    const input = page.getByLabel(label, { exact: true });
    await expect(input).toHaveAttribute('type', 'password');
    await expect(input).toHaveValue('');
  }
});

test('incomplete setup links offer sign-in without collecting credentials', async ({ page }) => {
  await page.goto('/#setup=incomplete');
  await expect(page.getByRole('alert')).toContainText('full invitation link');
  await expect(page.locator('#unlock-form')).toHaveCount(0);
  await page.getByRole('link', { name: 'Sign in instead' }).click();
  await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible();
});

test('changing a password resumes sync under the replacement session', async ({ page }) => {
  const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
  const password = 'browser harness password 2026';
  await page.goto('/');
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill(password);
  await page.locator('#unlock-submit').click();
  const status = page.locator('#save-status');
  await expect(status).toContainText('All changes synced');
  await page.locator('.app-menu').click();
  await page.getByRole('menuitem', { name: 'Change password…', exact: true }).click();
  await page.getByLabel('Current password', { exact: true }).fill(password);
  await page.getByLabel('New password', { exact: true }).fill('new password for the browser test');
  await page
    .getByLabel('Confirm new password', { exact: true })
    .fill('new password for the browser test');
  await page.getByRole('button', { name: 'Show new password' }).click();
  let reauthenticated = false;
  const resumed = page.waitForResponse(
    (response) => {
      const path = new URL(response.url()).pathname;
      if (path === '/api/auth/login' && response.ok()) reauthenticated = true;
      return reauthenticated && path === '/api/sync' && response.ok();
    },
    { timeout: 10_000 },
  );
  await page.getByRole('button', { name: 'Change password', exact: true }).click();
  await resumed;
  await expect(page.locator('#password-dialog')).toHaveCount(0);
  await expect(status).toContainText('All changes synced');
});
