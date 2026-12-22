import { expect, test, type Page } from '@playwright/test';

const password = 'browser harness password 2026';
const replacement = 'new password for the browser test';

async function signIn(page: Page, remember = false) {
  const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
  await page.goto('/');
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill(password);
  if (remember) await page.getByRole('checkbox', { name: 'Remember this device' }).check();
  await page.locator('#unlock-submit').click();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
}

async function fillPasswordChange(page: Page) {
  await page.getByLabel('Current password', { exact: true }).fill(password);
  await page.getByLabel('New password', { exact: true }).fill(replacement);
  await page.getByLabel('Confirm new password', { exact: true }).fill(replacement);
}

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
  await expect(page.getByLabel('Confirm password', { exact: true })).toHaveAccessibleDescription(
    'No match',
  );
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByRole('alert')).toContainText('do not match');
  for (const label of ['Password', 'Confirm password']) {
    const input = page.getByLabel(label, { exact: true });
    await expect(input).toHaveAttribute('type', 'password');
    await expect(input).toHaveValue('');
    await expect(input).not.toHaveAttribute('aria-invalid', 'true');
  }
});

test('setup checks local fields before interrupting an existing workspace', async ({
  page,
  context,
}) => {
  await signIn(page, true);
  const invite = await context.newPage();
  await invite.goto('/test-invitation');
  await invite.getByRole('link').click();
  const first = invite.getByLabel('Password', { exact: true });
  const confirm = invite.getByLabel('Confirm password', { exact: true });
  const phrase = '🌱'.repeat(14);
  await first.fill(phrase);
  await first.blur();
  await expect(first).toHaveAttribute('aria-invalid', 'true');
  await first.fill(phrase + 'a');
  await expect(first).toHaveAccessibleDescription('Valid length');
  await confirm.fill(phrase + 'a');
  await expect(confirm).toHaveAccessibleDescription('Matches');
  await first.fill(phrase + 'b');
  await expect(confirm).toHaveAccessibleDescription('No match');
  await confirm.fill(phrase + 'b');
  await invite.getByLabel('Nickname (optional)').fill('x'.repeat(41));
  await invite.getByRole('button', { name: 'Create vault' }).click();
  await expect(invite.getByRole('alert')).toContainText('40 characters');
  await expect(first).toHaveValue('');
  await expect(confirm).toHaveValue('');
  await expect(page.locator('#main')).toBeVisible();
  await page.reload();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
});

test('incomplete setup links offer sign-in without collecting credentials', async ({ page }) => {
  await page.goto('/#setup=incomplete');
  await expect(page.getByRole('alert')).toContainText('full invitation link');
  await expect(page.locator('#unlock-form')).toHaveCount(0);
  await page.getByRole('link', { name: 'Sign in instead' }).click();
  await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible();
});

test.describe('cached workspace unlock', () => {
  test.use({ serviceWorkers: 'block' });

  test('password manager sign-in survives a temporary first download failure', async ({ page }) => {
    const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
    await page.goto('/');
    await page.route(
      '**/api/auth/config*',
      (route) =>
        route.fulfill({ status: 503, contentType: 'text/html', body: 'Down for maintenance' }),
      { times: 1 },
    );
    await page.locator('#unlock-password').fill(password);
    await page.locator('#unlock-user').evaluate((input: HTMLInputElement, id) => {
      input.value = id;
    }, userId);
    await page.locator('#unlock-submit').click();
    await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
    await expect(page.locator('#unlock-user')).toHaveValue(userId);
    await page.locator('#unlock-password').fill(password);
    await page.locator('#unlock-submit').click();
    await expect(page.locator('#save-status')).toContainText('All changes synced');
  });

  test('a gateway outage allows local work without bypassing password or server rejections', async ({
    page,
  }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Lock workspace', exact: true }).click();
    const unlock = async (value: string) => {
      await page.locator('#unlock-password').fill(value);
      await page.locator('#unlock-submit').click();
    };
    const config = '**/api/auth/config*';
    const error = page.getByRole('alert');
    await page.route(
      config,
      (route) => route.fulfill({ status: 403, json: { error: 'Access denied.' } }),
      { times: 1 },
    );
    await unlock(password);
    await expect(error).toHaveText('Access denied.');
    await page.route(config, (route) => route.fulfill({ json: null }), { times: 1 });
    await unlock(password);
    await expect(error).toContainText('Could not read the vault configuration');
    await page.route(
      '**/api/auth/login',
      (route) => route.fulfill({ status: 503, json: { error: 'Authentication is busy.' } }),
      { times: 1 },
    );
    await unlock(password);
    await expect(error).toHaveText('Authentication is busy.');
    await page.route(config, (route) => route.fulfill({ status: 503 }));
    await page.route('**/api/sync*', (route) => route.fulfill({ status: 502 }));
    await unlock('incorrect password');
    await expect(error).toHaveText('User ID or password is incorrect.');
    await unlock(password);
    const status = page.locator('#save-status');
    await expect(status).toContainText('Sync paused');
    await page.locator('#new-task').click();
    await page.locator('#task-title').fill('During maintenance');
    await page.locator('#save-task').click();
    await expect(status).toContainText('1 change saved on this device');
    await page.unroute(config);
    await page.unroute('**/api/sync*');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(status).toContainText('All changes synced');
    await expect(
      page.getByRole('button', { name: 'During maintenance', exact: true }),
    ).toBeVisible();
  });
});

test('changing a password resumes sync under the replacement session', async ({ page }) => {
  await signIn(page);
  const status = page.locator('#save-status');
  await page.locator('.app-menu').click();
  await page.getByRole('menuitem', { name: 'Change password…', exact: true }).click();
  await fillPasswordChange(page);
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
  await expect(page.locator('#toast-message')).toHaveText('Password changed.');
  await expect(status).toContainText('All changes synced');
});

test.describe('password change recovery', () => {
  test.use({ serviceWorkers: 'block' });

  test('distinguishes an unconfirmed change from a failed replacement sign-in', async ({
    page,
  }) => {
    await signIn(page);
    await page.locator('.app-menu').click();
    await page.getByRole('menuitem', { name: 'Change password…', exact: true }).click();
    await fillPasswordChange(page);
    const save = page.getByRole('button', { name: 'Change password', exact: true });
    const dialog = page.locator('#password-dialog');
    await page.route('**/api/auth/config*', (route) => route.abort(), { times: 1 });
    await save.click();
    await expect(dialog.getByRole('alert')).toContainText('Connect to Taskpath');
    await fillPasswordChange(page);
    await page.route('**/api/auth/password', (route) => route.abort(), { times: 1 });
    await save.click();
    await expect(dialog.getByRole('alert')).toContainText('Keep both passwords');
    for (const input of await dialog.locator('[data-password]').all()) {
      await expect(input).toHaveValue('');
    }
    await fillPasswordChange(page);
    await page.route('**/api/auth/login', (route) => route.abort(), { times: 1 });
    await save.click();
    await expect(dialog.getByRole('alert')).toContainText('sign in with your new password');
    await expect(dialog.locator('form')).toHaveCount(0);
    const back = dialog.getByRole('button', { name: 'Back to workspace' });
    await expect(back).toBeFocused();
    await back.click();
    await page.getByRole('link', { name: 'Sign in to sync' }).click();
    await page.locator('#unlock-password').fill(replacement);
    await page.locator('#unlock-submit').click();
    await expect(page.locator('#save-status')).toContainText('All changes synced');
  });
});
