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

test('long pastes stay intact until corrected in quick entry and the editor', async ({ page }) => {
  const later = page.locator('.column.later');
  await later.locator('.quick-add-trigger').click();
  const quick = later.locator('.quick-add input');
  const longTitle = 'a'.repeat(240) + ' ending';
  await quick.fill(longTitle);
  await quick.press('Enter');
  await expect(quick).toHaveValue(longTitle);
  await expect(quick).toHaveAccessibleDescription(/240 characters/);
  await expect(later.locator('.task-card')).toHaveCount(0);
  await quick.fill('Walk');
  await quick.press('Enter');
  await later.locator('.task-title').click();

  const title = page.locator('#task-title');
  const notes = page.locator('#task-notes');
  const longNotes = 'b'.repeat(10000) + ' ending';
  await title.fill(longTitle);
  await notes.fill(longNotes);
  await notes.press('Control+Enter');
  await expect(title).toBeFocused();
  await expect(title).toHaveValue(longTitle);
  await expect(title).toHaveAccessibleDescription(/240 characters/);
  await title.fill('Walk in the park');
  await page.locator('#save-task').click();
  await expect(notes).toBeFocused();
  await expect(notes).toHaveValue(longNotes);
  await expect(notes).toHaveAccessibleDescription(/10,000 characters/);
  await page.setViewportSize({ width: 320, height: 260 });
  await expect(notes).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#task-notes-error')).toBeInViewport({ ratio: 1 });
  await notes.fill('Bring water');
  await page.setViewportSize({ width: 320, height: 568 });
  await notes.press('Control+Enter');
  await expect(later.locator('.task-title')).toHaveText('Walk in the park');
  await later.locator('.task-title').click();
  await expect(notes).toHaveValue('Bring water');
});

test('phone editor keeps keyboard focus, tag errors and expanded dates in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill('Review notes');
  await page.locator('#save-task').click();
  await page.locator('.task-title').click();
  const tag = page.locator('#task-tag-input');
  for (const name of ['home', 'work']) {
    await tag.fill(name);
    await tag.press('Enter');
  }
  await page.getByRole('button', { name: 'Remove tag work' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Remove tag home' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(tag).toBeFocused();
  await tag.fill('x'.repeat(33));
  await tag.press('Enter');
  const error = page.locator('#task-tag-error');
  await expect(error).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 260 });
  await expect(tag).toBeInViewport({ ratio: 1 });
  await expect(error).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#save-task')).toBeInViewport({ ratio: 1 });
  await tag.fill('');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#task-schedule summary').click();
  await expect(page.getByRole('button', { name: /^Scheduled start:/ })).toBeInViewport({
    ratio: 1,
  });
});

test('clearing a temporary reminder for today restores the chosen draft column', async ({
  page,
}) => {
  await page.locator('#new-task').click();
  const column = page.getByRole('button', { name: /^Column:/ });
  await column.click();
  await page.getByRole('option', { name: 'This Week' }).click();
  await page.locator('#task-schedule summary').click();
  await page.getByRole('button', { name: /^Remind me:/ }).click();
  const picker = page.getByRole('dialog', { name: 'Remind me' });
  await picker.getByRole('button', { name: 'Today' }).click();
  await picker.getByLabel('Time (HH:mm)').fill('12:00');
  await picker.getByRole('button', { name: 'Apply' }).click();
  await expect(column).toHaveText('Today');
  await page.getByRole('button', { name: 'Clear dates' }).click();
  await expect(column).toHaveText('This Week');
});

test('tag search picks the exact name and lets Down reach the first partial match', async ({
  page,
}) => {
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill('Trip prep');
  const tag = page.locator('#task-tag-input');
  for (const name of ['at-home', 'home']) {
    await tag.fill(name);
    await tag.press('Enter');
  }
  await page.locator('#save-task').click();
  await expect(page.locator('#task-dialog')).toHaveCount(0);
  await page.locator('#new-task').click();
  await page.locator('#browse-tags').click();
  const picker = page.getByRole('dialog', { name: 'Tags' });
  const search = picker.getByRole('searchbox');
  await expect(search).toBeFocused();
  await search.fill(' HOME ');
  await search.press('Enter');
  await expect(picker.getByRole('option', { name: 'home', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(picker.getByRole('option', { name: 'at-home' })).toHaveAttribute(
    'aria-selected',
    'false',
  );
  await search.fill('hom');
  await search.press('ArrowDown');
  await expect(picker.getByRole('option', { name: 'at-home' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#browse-tags')).toBeFocused();
  await expect(page.locator('#task-tags button')).toHaveAccessibleName('Remove tag home');
});

test.describe('planning away from the workspace time zone', () => {
  const day = (timeZone?: string) => new Date().toLocaleDateString('en-CA', { timeZone });
  test.use({
    timezoneId: day('Pacific/Pago_Pago') === day() ? 'Pacific/Kiritimati' : 'Pacific/Pago_Pago',
  });
  test('Today in the due date picker agrees with the date assigned by the board', async ({
    page,
  }) => {
    await page.locator('#new-task').click();
    await page.locator('#task-schedule summary').click();
    await page.getByRole('checkbox', { name: 'Due date' }).check();
    const due = page.getByRole('button', { name: /^Due date:/ });
    const today = (await due.innerText()).trim();
    await due.click();
    const picker = page.getByRole('dialog', { name: 'Due date' });
    await expect(picker.locator('[aria-current="date"]')).toHaveAccessibleName(today);
    await picker.getByRole('button', { name: 'Tomorrow' }).click();
    const field = picker.getByLabel('Date (YYYY-MM-DD)');
    const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 86400000)
      .toISOString()
      .slice(0, 10);
    await expect(field).toHaveValue(tomorrow);
    await picker.getByRole('button', { name: 'Today' }).click();
    await field.press('Enter');
    await expect(due).toHaveText(today);
  });
});

test('phone picker keeps errors visible and Enter applies a corrected time only to the draft', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill('Weekly call');
  await page.locator('#task-schedule summary').click();
  const reminder = page.getByRole('button', { name: /^Remind me:/ });
  await reminder.click();
  const picker = page.getByRole('dialog', { name: 'Remind me' });
  const date = picker.getByLabel('Date (YYYY-MM-DD)');
  const time = picker.getByLabel('Time (HH:mm)');
  const apply = picker.getByRole('button', { name: 'Apply' });
  await picker.getByRole('button', { name: 'Tomorrow' }).click();
  await apply.click();
  await expect(time).toBeFocused();
  await expect(time).toHaveAttribute('aria-invalid', 'true');
  await expect(time).toBeInViewport({ ratio: 1 });
  const error = picker.getByRole('alert');
  await expect(error).toBeInViewport({ ratio: 1 });
  const box = (await error.boundingBox())!;
  expect(box.y + box.height).toBeLessThan((await apply.boundingBox())!.y);
  await date.fill('2099-12-29');
  await time.fill('17:42');
  await expect(error).toHaveCount(0);
  for (const name of ['Hour 17', 'Minute 42']) {
    const option = picker.getByRole('option', { name });
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await expect(option).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 320, height: 260 });
  await expect(time).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 568 });
  await time.press('Enter');
  await expect(picker).toHaveCount(0);
  await expect(reminder).toBeFocused();
  await expect(reminder).toHaveText('2099-12-29 · 17:42');
  await expect(page.locator('#task-title')).toHaveValue('Weekly call');
});

test('a collapsed invalid schedule opens on save and keeps the draft for correction', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill('Write up minutes');
  const schedule = page.locator('#task-schedule summary');
  await schedule.click();
  await page.getByRole('button', { name: /^Scheduled start:/ }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  const duration = page.getByRole('spinbutton', { name: 'Duration (minutes)' });
  await duration.fill('0');
  await schedule.click();
  const save = page.locator('#save-task');
  await save.click();
  await expect(duration).toBeFocused();
  await expect(duration).toBeInViewport({ ratio: 1 });
  await expect(duration).toHaveAccessibleDescription(/whole minutes/);
  await expect(page.locator('#duration-error')).toBeInViewport({ ratio: 1 });
  await duration.fill('15');
  await save.click();
  await expect(page.getByRole('button', { name: 'Write up minutes', exact: true })).toBeVisible();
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
