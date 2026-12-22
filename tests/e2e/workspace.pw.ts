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
