import { test, expect, type Page, type Locator } from '@playwright/test';

async function openBoard(page: Page) {
  const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
  await page.goto('/');
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill('browser harness password 2026');
  await page.locator('[name="remember"]').check();
  await page.locator('#unlock-submit').click();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
}

async function addTasks(column: Locator, titles: string[]) {
  const input = column.getByRole('textbox', { name: /Quick add/ });
  if (!(await input.isVisible())) await column.getByRole('button', { name: 'Add task' }).click();
  for (const title of titles) {
    await input.fill(title);
    await input.press('Enter');
    await expect(input).toHaveValue('');
    await expect(column.locator('.task-title', { hasText: title })).toBeVisible();
  }
}

test('board drag previews the saved slot and preserves filtered order offline', async ({
  page,
  context,
}) => {
  await openBoard(page);
  const today = page.locator('.column.today');
  const week = page.locator('.column.week');
  const titles = today.locator('.task-title');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  const filter = (category: string) =>
    page.evaluate((category) => {
      location.hash = '#board?category=' + category;
    }, category);
  await filter('work');
  await addTasks(today, ['First']);
  await filter('personal');
  await expect(titles).toHaveCount(0);
  await addTasks(today, ['Hidden personal']);
  await filter('work');
  await expect(titles).toHaveText(['First']);
  await addTasks(today, ['Second', 'Third']);
  await expect(page.locator('#save-status')).toContainText(/4 (changes saved|pending)/);

  const card = (title: string) =>
    page
      .locator('.task-card')
      .filter({ has: page.getByRole('button', { name: title, exact: true }) });
  const start = async (title: string) => {
    const box = (await card(title).boundingBox())!;
    await page.mouse.move(box.x + 5, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + 15, box.y + 10, { steps: 4 });
  };
  const over = async (locator: Locator, offset: number) => {
    const box = (await locator.boundingBox())!;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, box.y + offset, { steps: 4 });
    await page.mouse.move(x + 1, box.y + offset);
  };
  await start('Third');
  await over(card('Second'), -4);
  await expect(card('Second')).toHaveClass(/drop-before/);
  await over(card('Third'), 10);
  await expect(page.locator('.drag-over')).toHaveCount(0);
  await page.mouse.up();
  await expect(titles).toHaveText(['First', 'Second', 'Third']);

  await start('Third');
  await over(card('Second'), -4);
  await expect(card('Second')).toHaveClass(/drop-before/);
  await page.mouse.up();
  await expect(titles).toHaveText(['First', 'Third', 'Second']);
  await expect(page.locator('#save-status')).toContainText(/5 (changes saved|pending)/);

  await start('Third');
  await over(week.locator('.empty-state'), 10);
  await expect(week.locator('.task-list')).toHaveAttribute('data-append', 'true');
  await over(page.locator('.app-heading'), 5);
  await expect(page.locator('.drag-over')).toHaveCount(0);
  await page.mouse.up();
  await expect(titles).toHaveText(['First', 'Third', 'Second']);

  await start('First');
  await over(week.locator('.empty-state'), 10);
  await expect(week.locator('.task-list')).toHaveAttribute('data-append', 'true');
  await page.mouse.up();
  await expect(week.locator('.task-title')).toHaveText(['First']);
  await start('First');
  await over(today.locator('.quick-add-container'), 1);
  await expect(today.locator('.task-list')).toHaveAttribute('data-append', 'true');
  await page.mouse.up();
  await expect(titles).toHaveText(['Third', 'Second', 'First']);
  await page.reload();
  await expect(titles).toHaveText(['Third', 'Second', 'First']);
  await page.evaluate(() => {
    location.hash = '#board';
  });
  await expect(titles).toHaveText(['Hidden personal', 'Third', 'Second', 'First']);
});

test('touch handle scrolls the board under a held finger and cancels cleanly', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Trusted touch drag input uses the Chromium DevTools protocol.',
  );
  await page.setViewportSize({ width: 390, height: 720 });
  await openBoard(page);
  const today = page.locator('.column.today');
  await addTasks(today, ['One', 'Two', 'Three', 'Four', 'Five']);
  const cdp = await context.newCDPSession(page);
  const handle = page.getByRole('button', { name: 'Drag One', exact: true });
  await handle.scrollIntoViewIfNeeded();
  const box = (await handle.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const edge = { x: 100, y: (await page.locator('#sidebar').boundingBox())!.y - 8 };
  const preview = page.locator('.touch-drag-preview');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await expect(preview).toBeHidden();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [edge] });
  await expect(preview).toHaveText('One');
  await expect(preview).toBeVisible();
  // Keep the finger still until a different column scrolls into its drop position.
  await page.waitForFunction(() => !!document.querySelector('.column.week.drag-over'), null, {
    timeout: 5000,
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(preview).toBeHidden();
  await expect(page.locator('.drag-over, .task-card.dragging')).toHaveCount(0);
  await expect(today.locator('.task-title')).toHaveText(['One', 'Two', 'Three', 'Four', 'Five']);

  await handle.scrollIntoViewIfNeeded();
  const startBox = (await handle.boundingBox())!;
  const second = (await today.locator('.task-card').nth(1).boundingBox())!;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: startBox.x + 10, y: startBox.y + 10 }],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: 100, y: second.y + second.height - 5 }],
  });
  await expect(today.locator('.drop-before .task-title')).toHaveText('Three');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(today.locator('.task-title')).toHaveText(['Two', 'One', 'Three', 'Four', 'Five']);

  const first = today.locator('.task-card').first();
  await first.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const firstBox = (await first.boundingBox())!;
  const swipe = { x: firstBox.x + 10, y: firstBox.y + firstBox.height / 2 };
  const scrollBefore = await page.evaluate(() => scrollY);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [swipe] });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: swipe.x, y: swipe.y - 80 }],
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scrollBefore);
  await expect(page.locator('.task-card.dragging')).toHaveCount(0);
});

test('only finishing the full day celebrates and reduced motion keeps the message', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openBoard(page);
  const today = page.locator('.column.today');
  await addTasks(today, ['First', 'Last']);
  await page.keyboard.press('Escape');
  const message = page.getByText('All done for today!');
  await page.getByRole('button', { name: 'Complete First', exact: true }).click();
  await expect(today.locator('.task-title')).toHaveCount(1);
  await expect(message).toHaveCount(0);
  await page.getByRole('button', { name: 'Complete Last', exact: true }).click();
  await expect(message).toBeVisible();
  const particles = page.locator('.confetti');
  await expect
    .poll(() => particles.evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBeGreaterThan(0);
  await expect(message).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Reopen Last', exact: true }).click();
  await page.getByRole('button', { name: 'Complete Last', exact: true }).click();
  await expect(message).toBeVisible();
  expect(await particles.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});
