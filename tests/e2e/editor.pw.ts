import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
  await page.goto('/');
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill('browser harness password 2026');
  await page.locator('[name="remember"]').check();
  await page.locator('#unlock-submit').click();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
});

test('a scrolled editor keeps its draft until discard is explicit', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill('Weekly review');
  await page.locator('#save-task').click();
  const task = page.getByRole('button', { name: 'Weekly review', exact: true });
  await task.click();
  const editor = page.locator('#task-dialog');
  const confirmation = page.locator('#task-discard');
  const keep = confirmation.getByRole('button', { name: 'Keep editing' });
  await page.locator('#task-notes').fill('Unfinished notes');
  await page.locator('#task-schedule summary').click();
  const form = page.locator('#task-form');
  await form.evaluate((d) => (d.scrollTop = d.scrollHeight));
  expect(await form.evaluate((d) => d.scrollTop)).toBeGreaterThan(0);
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await expect(keep).toBeFocused();
  await expect(confirmation).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(confirmation).toHaveCount(0);
  await expect(page.locator('#task-notes')).toHaveValue('Unfinished notes');
  await editor.getByRole('button', { name: 'Delete task' }).click();
  await expect(confirmation).toHaveAccessibleName(/delete the task/);
  await keep.click();
  await expect(page.locator('#task-notes')).toHaveValue('Unfinished notes');
  await editor.getByRole('button', { name: 'Archive task' }).click();
  await expect(confirmation).toHaveAccessibleName(/archive the task/);
  await confirmation.getByRole('button', { name: 'Discard and archive' }).click();
  await expect(editor).toHaveCount(0);
  await expect(task).toHaveCount(0);
  await page.locator('#toast-action').click();
  await task.click();
  await expect(page.locator('#task-notes')).toHaveValue('');
});

test('keyboard save validates and keeps the task and pending tag offline', async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await page.locator('#new-task').click();
  const title = page.locator('#task-title');
  const notes = page.locator('#task-notes');
  const tag = page.locator('#task-tag-input');
  await notes.fill('First');
  await notes.press('Enter');
  await notes.pressSequentially('Second');
  await notes.press('Control+Enter');
  await expect(title).toBeFocused();
  await title.fill('Quarterly review');
  await tag.fill('x'.repeat(33));
  await notes.press('Control+Enter');
  await expect(tag).toBeFocused();
  await expect(page.locator('#task-tag-error')).toContainText('32 characters');
  await tag.fill('Review');
  await tag.press('Meta+Enter');
  await expect(page.locator('#task-dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Quarterly review', exact: true }).click();
  await expect(notes).toHaveValue('First\nSecond');
  await expect(page.getByRole('button', { name: 'Remove tag review' })).toBeVisible();
});

test('two tabs preserve independent edits and ask before replacing newer notes', async ({
  page,
  context,
}) => {
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill('Review');
  const save = page.locator('#save-task');
  await save.click();
  const title = page.locator('.task-title');
  await expect(page.locator('#task-dialog')).toHaveCount(0);
  await page.locator('.task-card').press('Shift+F10');
  const menu = page.locator('#task-context-menu');
  await expect(menu).toBeVisible();

  const other = await context.newPage();
  await other.goto('/');
  const otherTitle = other.locator('.task-title');
  await otherTitle.click();
  await other.locator('#task-title').fill('New review');
  await other.locator('#save-task').click();
  await expect(title).toHaveText('New review');
  await expect(menu).toHaveCount(0);

  await title.click();
  const notes = page.locator('#task-notes');
  await notes.fill('My first note');
  await other.locator('.complete-button').click();
  await expect(page.locator('.column.done .task-title')).toHaveText('New review');
  await save.click();
  await expect(page.locator('#task-dialog')).toHaveCount(0);
  await expect(page.locator('.column.done .task-title')).toHaveText('New review');

  await title.click();
  await expect(notes).toHaveValue('My first note');
  await notes.fill('My second note');
  await otherTitle.click();
  await other.locator('#task-notes').fill('Different note');
  await other.locator('#save-task').click();
  await expect(other.locator('#task-dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 600 });
  await save.click();
  const conflict = page.locator('#task-conflict');
  await expect(conflict.locator('dd')).toHaveText('Different note');
  await expect(conflict.getByRole('button', { name: 'Keep editing' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(conflict).toHaveCount(0);
  await expect(notes).toHaveValue('My second note');
  await save.click();
  await conflict.getByRole('button', { name: 'Save my edits' }).click();
  await expect(page.locator('#task-dialog')).toHaveCount(0);
  await title.click();
  await expect(notes).toHaveValue('My second note');
});
