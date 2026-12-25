import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
  await page.goto('/');
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill('browser harness password 2026');
  await page.locator('[name="remember"]').check();
  await page.locator('#unlock-submit').click();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
});

async function addTask(page: Page, title: string, due = false) {
  await page.locator('#new-task').click();
  await page.locator('#task-title').fill(title);
  if (due) {
    await page.locator('#task-schedule summary').click();
    await page.getByRole('checkbox', { name: 'Due date' }).check();
  }
  await page.locator('#save-task').click();
  await expect(page.locator('#task-dialog')).toHaveCount(0);
}

test('quick entry survives navigation without stealing focus and clears on lock', async ({
  page,
}) => {
  const later = page.locator('.column.later');
  const input = later.locator('.quick-add input');
  await later.locator('.quick-add-trigger').click();
  await input.fill('Proposal outline');
  await page.locator('#focus-today').click();
  await page.locator('#focus-today').click();
  await expect(input).toHaveValue('Proposal outline');
  await page.locator('[data-view="calendar"]').click();
  await page.locator('[data-view="board"]').click();
  await expect(input).toHaveValue('Proposal outline');
  await expect(input).not.toBeFocused();
  await expect(page.locator('.task-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lock workspace' }).click();
  await page.locator('#unlock-password').fill('browser harness password 2026');
  await page.locator('#unlock-submit').click();
  await expect(later.locator('.quick-add-trigger')).toBeVisible();
  await later.locator('.quick-add-trigger').click();
  await expect(input).toHaveValue('');
  await input.fill('Write the brief');
  await input.evaluate((field: HTMLInputElement) => {
    field.form!.requestSubmit();
    document.getElementById('focus-today')!.focus();
  });
  await expect(later.locator('.task-title')).toHaveText('Write the brief');
  await expect(input).toHaveValue('');
  await expect(page.locator('#focus-today')).toBeFocused();
});

test('private filters survive Back inside the workspace but stay out of history and clear on reload', async ({
  page,
}) => {
  await page.evaluate(() => {
    location.hash = '#board?category=personal&tag=client-retainer';
  });
  const tag = page.locator('#tag-filter');
  await expect(tag).toHaveText('client-retainer');
  const historyData = () => page.evaluate(() => location.href + JSON.stringify(history.state));
  expect(await historyData()).not.toContain('client-retainer');
  await page.locator('[data-view="stats"]').click();
  await expect(page.locator('#stats-view')).toContainText('#client-retainer');
  expect(await historyData()).not.toContain('client-retainer');
  await page.goBack();
  await expect(page.locator('.column.today')).toBeVisible();
  await expect(tag).toHaveText('client-retainer');
  await page.reload();
  await expect(tag).toHaveText('All tags');
  await expect(page.locator('#category-filter')).toHaveText('Personal');
});

test('Back and Forward distinguish sanitized links and preserve filters through Files', async ({
  page,
}) => {
  const tag = page.locator('#tag-filter');
  for (const value of ['outline', 'finance']) {
    await page.evaluate((name) => {
      location.hash = '#board?category=work&tag=' + name;
    }, value);
    await expect(tag).toHaveText(value);
    await expect(page).toHaveURL(/#board\?category=work$/);
  }
  await page.goBack();
  await expect(tag).toHaveText('outline');
  await page.goForward();
  await expect(tag).toHaveText('finance');
  await page.locator('[data-view="files"]').click();
  await expect(page).toHaveURL(/#files$/);
  await page.locator('[data-view="stats"]').click();
  await page.goBack();
  await expect(page.locator('#files-view')).toBeVisible();
  await page.locator('[data-view="board"]').click();
  await expect(page.locator('#category-filter')).toHaveText('Work');
  await expect(tag).toHaveText('finance');
});

test('empty board illustrations align across columns on phones', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const illustrations = page.locator('.column .empty-state .column-art');
    await expect(illustrations).toHaveCount(4);
    const offsets = await illustrations.evaluateAll((images) =>
      images.map(
        (image) =>
          image.getBoundingClientRect().left -
          image.closest('.column')!.getBoundingClientRect().left,
      ),
    );
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeLessThan(1);
  }
});

test('short columns retain their jump highlight on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const jumps = page.getByRole('navigation', { name: 'Jump to column' });
  for (const name of ['This Week', 'Later', 'Done', 'Today']) {
    const jump = jumps.getByRole('button', { name });
    await jump.click();
    await expect(page.getByRole('region', { name, exact: true })).toBeFocused();
    await expect(jump).toHaveAttribute('aria-current', 'location');
    await expect(jumps.locator('[aria-current]')).toHaveCount(1);
  }
});

test('reviewing deadlines keeps search intact and Undo works inside the results', async ({
  page,
}) => {
  await addTask(page, 'Pay invoice', true);
  await addTask(page, 'Send receipt');
  await page.locator('#open-search').click();
  await page.locator('#search').fill('receipt');
  await page.keyboard.press('Escape');
  await expect(page.locator('#task-search-dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 620 });
  const due = page.getByRole('button', { name: '1 due today' });
  await due.click();
  const review = page.getByRole('dialog', { name: 'Review tasks' });
  await expect(review.getByRole('option')).toHaveCount(1);
  await review.getByRole('option', { name: /Pay invoice/ }).click();
  await page.getByRole('button', { name: 'Delete task', exact: true }).click();
  await expect(review.getByRole('option')).toHaveCount(0);
  await review.getByRole('button', { name: 'Undo' }).click();
  await expect(review.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.locator('#open-search').click();
  await expect(page.locator('#search')).toHaveValue('receipt');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.locator('[data-view="stats"]').click();
  await page.getByRole('button', { name: 'Due today 1' }).click();
  await expect(review.getByRole('option')).toContainText('Pay invoice');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Due this week 1' }).click();
  await expect(review.getByRole('option')).toContainText('Pay invoice');
  await page.keyboard.press('Escape');
  await page.locator('[data-view="board"]').click();
  await page.getByRole('button', { name: 'Complete Pay invoice', exact: true }).click();
  await expect(due).toHaveCount(0);
});

test('card timer leads to the right row without losing elapsed time', async ({ page, context }) => {
  await addTask(page, 'Time a draft');
  await page.locator('[data-view="time"]').click();
  await page
    .getByRole('combobox', { name: 'Add task to track' })
    .selectOption({ label: 'Time a draft' });
  await page.getByRole('button', { name: 'Add to tracking' }).click();
  const row = page.locator('.time-task');
  await expect(row).toBeFocused();
  await page.getByRole('button', { name: 'Start timer for Time a draft' }).click();
  await expect(row).toContainText('Running');
  await expect(page.locator('#save-status')).toContainText('All changes synced');
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.clock.install();
  await page.locator('[data-view="board"]').click();
  await page.clock.fastForward(6500);
  const timer = page.getByRole('button', { name: 'Track time for Time a draft' });
  const seconds = (text: string | null) => Number(text?.match(/(\d+)s$/)?.[1]);
  await expect.poll(async () => seconds(await timer.textContent())).toBeGreaterThanOrEqual(6);
  const before = seconds(await timer.textContent());
  await timer.click();
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
  expect(seconds(await row.getByLabel('Tracked time').textContent())).toBeGreaterThanOrEqual(
    before,
  );
});

test('workspace header fits narrow desktops and help works from the keyboard', async ({ page }) => {
  for (const width of [761, 800, 875, 1000]) {
    await page.setViewportSize({ width, height: 640 });
    const rightEdge = await page
      .locator('.app-heading')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(rightEdge).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  await page.keyboard.press('?');
  const guide = page.getByRole('dialog', { name: 'How it works' });
  await expect(guide).toContainText('Working offline');
  await page.keyboard.press('Escape');
  await expect(guide).toHaveCount(0);
});

test('statistics keep planning and deadline counts together across screen sizes', async ({
  page,
}) => {
  await page.locator('[data-view="stats"]').click();
  for (const width of [320, 761, 960, 1440]) {
    await page.setViewportSize({ width, height: 720 });
    const stats = page.locator('#stats-view');
    expect(await stats.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const heading of ['stats-now', 'stats-trends']) {
      const tiles = page.locator('#' + heading + ' + .stat-tiles');
      const rows = await tiles.evaluate((grid) => {
        const tops = [...grid.children].map((tile) => tile.getBoundingClientRect().top);
        return [...new Set(tops)].map((top) => tops.filter((t) => t === top).length);
      });
      expect(rows[0]).toBeGreaterThanOrEqual(2);
      expect(new Set(rows).size).toBe(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
});

test('offline completion can be undone from Today focus without disturbing text editing', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await context.setOffline(true);
  await page.locator('#focus-today').click();
  const today = page.locator('.column.today');
  await today.locator('.quick-add-trigger').click();
  const input = today.locator('.quick-add input');
  for (const title of ['Read', 'Reply', 'Review']) {
    await input.fill(title);
    await input.press('Enter');
    await expect(input).toHaveValue('');
  }
  const titleButtons = today.locator('.task-title');
  const complete = (title: string) =>
    today.getByRole('button', { name: 'Complete ' + title, exact: true });
  const toast = page.locator('#toast-message');
  await complete('Reply').press('Space');
  await expect(titleButtons).toHaveText(['Read', 'Review']);
  await expect(complete('Review')).toBeFocused();
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Control+z');
  await expect(titleButtons).toHaveText(['Read', 'Reply', 'Review']);
  await expect(toast).toHaveText('Back in Today.');
  await complete('Read').click();
  await expect(titleButtons).toHaveText(['Reply', 'Review']);
  await expect(undo).toBeVisible();
  await input.press('Control+z');
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(titleButtons).toHaveText(['Read', 'Reply', 'Review']);
  await expect(toast).toHaveText('Back in Today.');
  await expect(page.locator('#save-status')).toContainText('7 changes saved');
  // A card can disappear before its save finishes. Follow the focus moved by the board.
  await complete('Read').focus();
  for (const title of ['Read', 'Reply', 'Review']) {
    await expect(complete(title)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(complete(title)).toHaveCount(0);
  }
  await expect(today).toBeFocused();
  await expect(page.locator('.day-complete')).toContainText('All done for today!');
  await page.keyboard.press('Meta+z');
  await expect(titleButtons).toHaveText(['Review']);
  await expect(page.locator('.day-complete')).toBeEmpty();
});

test('card details open the editor and a selected tag toggles off without losing category', async ({
  page,
}) => {
  await page.evaluate(() => {
    location.hash = '#board?category=work&tag=paperwork';
  });
  await expect(page.locator('#tag-filter')).toHaveText('paperwork');
  await addTask(page, 'Submit invoice', true);
  const card = page.getByRole('article', { name: /Submit invoice/ });
  await card.locator('.task-date').click();
  await expect(page.locator('#task-title')).toHaveValue('Submit invoice');
  await page.locator('#task-notes').fill('Attach the signed copy');
  for (const tag of ['billing', 'finance']) {
    await page.locator('#task-tag-input').fill(tag);
    await page.locator('#task-tag-input').press('Enter');
  }
  await page.locator('#save-task').click();
  await card.locator('.task-notes').click();
  await expect(page.locator('#task-notes')).toHaveValue('Attach the signed copy');
  await page.keyboard.press('Escape');
  const tag = card.getByRole('button', { name: 'Filter by tag paperwork' });
  await expect(tag).toHaveAttribute('aria-pressed', 'true');
  await tag.click();
  await expect(page.locator('#tag-filter')).toHaveText('All tags');
  await expect(page.locator('#category-filter')).toHaveText('Work');
  await expect(card.getByRole('button', { name: 'Filter by tag finance' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(card.getByRole('button', { name: 'View all 3 tags' })).toHaveText('+1');
});

test('Time shows running timers hidden by filters and Undo leaves them paused', async ({
  page,
}) => {
  await addTask(page, 'Edit copy');
  const nav = page.locator('[data-view="time"]');
  await nav.click();
  await page
    .getByRole('combobox', { name: 'Add task to track' })
    .selectOption({ label: 'Edit copy' });
  await page.getByRole('button', { name: 'Add to tracking' }).click();
  await page.getByRole('button', { name: 'Start timer for Edit copy' }).click();
  await page.locator('[data-view="board"]').click();
  await expect(nav).toHaveAccessibleDescription('1 running timer');
  await page.setViewportSize({ width: 320, height: 640 });
  await nav.click();
  const search = page.getByRole('searchbox', { name: 'Find a task' });
  await search.fill('absent');
  const show = page.getByRole('button', { name: 'Show all timers' });
  await expect(show).toBeVisible();
  await page.evaluate(() => {
    location.hash = '#time?category=work&tag=paperwork';
  });
  await expect(page.locator('#tag-filter')).toHaveText('paperwork');
  await show.click();
  await expect(search).toHaveValue('');
  await expect(page.locator('#tag-filter')).toHaveText('All tags');
  await expect(page.locator('#category-filter')).toHaveText('All tasks');
  await expect(page.locator('.time-task')).toBeFocused();
  await page.getByRole('button', { name: 'Complete task Edit copy', exact: true }).click();
  await expect(nav).toHaveAccessibleDescription('');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resume timer for Edit copy' })).toBeVisible();
  await expect(nav).toHaveAccessibleDescription('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('Undo keeps recent actions in reverse order through another save and clears on lock', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await context.setOffline(true);
  await addTask(page, 'First task');
  await addTask(page, 'Second task');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await page.getByRole('button', { name: 'Complete First task' }).press('Space');
  await expect(undo).toHaveAccessibleDescription('Completed · First task');
  await page.getByRole('button', { name: 'Second task', exact: true }).click();
  await page.getByRole('button', { name: 'Delete task', exact: true }).click();
  await expect(undo).toHaveAccessibleDescription('Deleted · Second task');
  await addTask(page, 'Another save');
  await expect(page.locator('#toast-message')).toContainText('Task added');
  await expect(undo).toHaveAccessibleDescription('Deleted · Second task');
  await expect(undo).toBeInViewport({ ratio: 1 });
  await undo.click();
  await expect(page.getByRole('button', { name: 'Second task', exact: true })).toBeVisible();
  await expect(undo).toHaveAccessibleDescription('Completed · First task');
  await page.keyboard.press('Meta+z');
  await expect(page.locator('.column.done .task-title')).toHaveCount(0);
  await expect(undo).toHaveCount(0);
  await page.getByRole('button', { name: 'Complete First task' }).press('Space');
  await expect(undo).toBeVisible();
  await page.locator('.app-menu').click();
  await page.getByRole('menuitem', { name: 'Lock', exact: true }).click();
  await expect(page.locator('#unlock-password')).toBeVisible();
  await expect(page.locator('#toast')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('First task');
});

test('readable exports require a choice and include archived and filtered tasks offline', async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await addTask(page, 'Finish the checklist');
  await addTask(page, 'Past project');
  await page.getByRole('button', { name: 'Past project', exact: true }).click();
  await page.getByRole('button', { name: 'Archive task', exact: true }).click();
  await expect(page.locator('.task-title')).toHaveCount(1);
  await page.evaluate(() => (location.hash = '#board?category=work'));
  await expect(page.locator('.task-title')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 560 });
  const names: string[] = [];
  page.on('download', (d) => names.push(d.suggestedFilename()));
  const open = async () => {
    await page.locator('.app-menu').click();
    await page.getByRole('menuitem', { name: 'Export tasks…' }).click();
  };
  await open();
  const dialog = page.locator('#export-dialog');
  await expect(dialog).toContainText('unencrypted');
  await expect(dialog).toContainText('1 on board · 1 archived');
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(names).toHaveLength(0);
  for (const format of ['Markdown', 'JSON']) {
    await open();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', { name: 'Download ' + format, exact: true }).click(),
    ]);
    const data = await download.createReadStream();
    let content = '';
    data.setEncoding('utf8');
    for await (const chunk of data) content += chunk;
    expect(content).toContain('Finish the checklist');
    expect(content).toContain('Past project');
    await expect(dialog).toHaveCount(0);
  }
  expect(names).toHaveLength(2);
});

test('reopening or restoring skips obsolete Undo actions and preserves unrelated ones', async ({
  page,
}) => {
  await addTask(page, 'Alpha');
  await addTask(page, 'Beta');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await page.getByRole('button', { name: 'Complete Alpha' }).click();
  await expect(undo).toHaveAccessibleDescription('Completed · Alpha');
  await page.getByRole('button', { name: 'Complete Beta' }).click();
  await expect(undo).toHaveAccessibleDescription('Completed · Beta');
  await page.getByRole('button', { name: 'Reopen Beta' }).click();
  await expect(page.locator('#toast-message')).toContainText('Reopened');
  await expect(undo).toHaveAccessibleDescription('Completed · Alpha');
  await page.getByRole('button', { name: 'Beta', exact: true }).click();
  await page.getByRole('button', { name: 'Archive task', exact: true }).click();
  await expect(undo).toHaveAccessibleDescription('Archived · Beta');
  await page.locator('[data-view="archive"]').click();
  await page.getByRole('button', { name: 'Restore Beta' }).click();
  await expect(page.locator('#toast-message')).toContainText('Restored to Today');
  await expect(undo).toHaveAccessibleDescription('Completed · Alpha');
  await undo.click();
  await expect(undo).toHaveCount(0);
  await page.locator('[data-view="board"]').click();
  await expect(page.locator('.column.today .task-title')).toHaveText('Beta');
  await expect(page.locator('.column.later .task-title')).toHaveText('Alpha');
});
