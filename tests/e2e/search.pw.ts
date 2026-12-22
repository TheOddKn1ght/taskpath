import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
  await page.goto('/');
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill('browser harness password 2026');
  await page.locator('#unlock-submit').click();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
  await page.locator('.app-menu').click();
  await page.getByRole('menuitem', { name: 'Import Markdown…' }).click();
  const tasks = Array.from(
    { length: 52 },
    (_, i) => `- [ ] Review invoice ${i}\n  - Tags: ["project-${i}"]`,
  );
  tasks[12] = tasks[12].replace('project-12', 'w'.repeat(32));
  tasks[12] += '\n  - Schedule: 2090-02-01T10:30 30\n  - Reminder: 2090-02-01T09:30:00Z';
  await page.locator('#markdown-text').fill(tasks.join('\n'));
  await page.locator('#preview-markdown').click();
  await page.locator('#confirm-import').click();
  await expect(page.locator('#import-dialog')).toHaveCount(0);
  await page.keyboard.press('/');
  await expect(page.locator('#search')).toBeFocused();
});

test('keyboard search crosses result pages and keeps the selected task in view', async ({
  page,
}) => {
  const query = page.locator('#search');
  const results = page.getByRole('option');
  await query.fill('invoice');
  await expect(results).toHaveCount(50);
  await query.press('ArrowDown');
  await expect(results.first()).toHaveAttribute('aria-selected', 'true');
  await query.press('ArrowUp');
  await expect(results.last()).toHaveAttribute('aria-selected', 'true');
  await query.press('ArrowDown');
  await expect(results).toHaveCount(52);
  const next = results.nth(50);
  await expect(query).toBeFocused();
  await expect(next).toBeInViewport({ ratio: 1 });
  await expect(query).toHaveAttribute('aria-activedescendant', (await next.getAttribute('id'))!);
  await expect(page.locator('#task-search-results [tabindex="0"]')).toHaveCount(1);
  const title = await next.locator('strong').innerText();
  await query.press('Enter');
  await expect(page.locator('#task-title')).toHaveValue(title);
  await page.keyboard.press('Escape');
  await expect(next).toBeInViewport({ ratio: 1 });
  await query.fill('review');
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(next).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(results.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(results.first()).toBeFocused();
});

test('phone search keeps controls visible and can remove filters without losing the query', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 560 });
  const query = page.locator('#search');
  await query.fill('"invoice 12"');
  const filters = page.getByRole('button', { name: /^Filters/ });
  await filters.click();
  const tag = page.getByRole('checkbox', { name: 'project-9', exact: true });
  await tag.check();
  await expect(tag).toBeInViewport();
  await expect(query).toBeInViewport({ ratio: 1 });
  await expect(filters).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.task-search-tools [role="status"]')).toHaveText('0 results');
  await filters.click();
  await page.getByRole('button', { name: 'Search without filters' }).click();
  await expect(query).toHaveValue('"invoice 12"');
  await expect(query).toBeFocused();
  const task = page.getByRole('option');
  await expect(task).toContainText('Review invoice 12');
  await expect(task).toHaveAccessibleName(/Scheduled .*10:30.*Reminder/);
  await expect(task).toBeInViewport({ ratio: 1 });
  expect(
    await page.locator('.task-search-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.setViewportSize({ width: 320, height: 260 });
  await expect(query).toBeInViewport({ ratio: 1 });
  await expect(filters).toBeInViewport({ ratio: 1 });
  await expect(task.locator('strong')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Close Search tasks' })).toBeInViewport({
    ratio: 1,
  });
  await page.setViewportSize({ width: 320, height: 560 });
  await page.keyboard.press('Escape');
  await page.locator('[data-view="stats"]').click();
  await page.getByRole('button', { name: 'Reminders set 1' }).click();
  await expect(task).toHaveAccessibleName(/Review invoice 12.*Reminder/);
  await expect(task.locator('time[datetime^="2090-02-01T09:30"]')).toBeInViewport();
});
