import { expect } from '@playwright/test';
import { offlineTest as it } from './offline';

it.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { userId } = await (await page.request.get('/test-account?fresh=1')).json();
  await page.goto('/');
  await page.locator('#unlock-user').fill(userId);
  await page.locator('#unlock-password').fill('browser harness password 2026');
  await page.locator('[name="remember"]').check();
  await page.locator('#unlock-submit').click();
  await expect(page.locator('#save-status')).toContainText('All changes synced');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.locator('[data-view="calendar"]').click();
});

it('week slots, dragging and resizing persist offline across desktop and phone', async ({
  page,
  context,
  disconnect,
  browserName,
}) => {
  await disconnect();
  const tracks = page.locator('.week-track');
  await expect(tracks).toHaveCount(7);
  const checkAlignment = async (count = 7) => {
    const errors = await page.locator('.week-scroll').evaluate((pane) => {
      const center = (el: Element) => {
        const box = el.getBoundingClientRect();
        return box.left + box.width / 2;
      };
      const columns = pane.querySelectorAll('.week-track');
      return Array.from(pane.querySelectorAll('.week-day h3 button')).flatMap((header, i) =>
        Array.from(header.children, (child) => Math.abs(center(child) - center(columns[i]))),
      );
    });
    expect(errors).toHaveLength(count * 2);
    expect(Math.max(...errors)).toBeLessThan(1);
    const marker = page.locator('.week-time-line time');
    await expect(marker).toHaveText(/^\d\d:\d\d$/);
    const clock = (await marker.boundingBox())!;
    const line = (await page.locator('.week-now').boundingBox())!;
    expect(Math.abs(clock.y + clock.height / 2 - line.y - line.height / 2)).toBeLessThan(1);
    const gap = await page
      .locator('.week-times span')
      .evaluateAll(
        (labels, y) =>
          Math.min(
            ...labels
              .filter((el) => el.textContent)
              .map((el) => Math.abs(el.getBoundingClientRect().top + 9 - y)),
          ),
        clock.y + clock.height / 2,
      );
    expect(gap).toBeGreaterThan(18);
  };
  await page.getByRole('button', { name: '3 days', exact: true }).click();
  await expect(tracks).toHaveCount(3);
  await expect(tracks.nth(1)).toHaveClass(/is-today/);
  await checkAlignment(3);
  const pane = page.locator('.week-scroll');
  const away = await pane.evaluate((el) => {
    el.scrollTop = el.scrollTop > 100 ? 0 : el.scrollHeight;
    return el.scrollTop;
  });
  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(tracks.first()).toHaveClass(/is-today/);
  await expect(pane).toHaveJSProperty('scrollTop', away);
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(tracks.nth(1)).toHaveClass(/is-today/);
  await page.locator('.calendar-step').getByText('Today').click();
  await expect(pane).not.toHaveJSProperty('scrollTop', away);
  await expect(page.locator('.week-time-line time')).toBeInViewport();
  await page.reload();
  await expect(tracks).toHaveCount(3);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await checkAlignment();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.locator('.week-time-line')).toHaveCount(0);
  await page.locator('.calendar-step').getByText('Today').click();
  const showMorning = async () => {
    await page.locator('.week-scroll').evaluate((el) => {
      el.scrollTop = parseFloat(getComputedStyle(el).getPropertyValue('--hour')) * 7;
    });
  };
  await showMorning();
  const track = (await tracks.nth(1).boundingBox())!;
  await page.mouse.click(track.x + track.width / 2, track.y + (track.height * 9) / 24 + 4);
  const scheduled = page.getByRole('button', { name: /^Scheduled start:/ });
  await expect(scheduled).toContainText('09:00');
  await expect(page.getByRole('spinbutton', { name: 'Duration (minutes)' })).toHaveValue('30');
  await page.locator('#task-title').fill('Weekly planning');
  await page.locator('#save-task').click();
  const block = page.locator('.week-block').filter({ hasText: 'Weekly planning' });
  await expect(block).toHaveAttribute('title', /09:00–09:30/);
  await expect(block.locator('small')).toBeVisible();
  const drag = async (resize: boolean) => {
    const box = (await block.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + (resize ? box.height - 3 : 8);
    await page.mouse.move(x, y);
    await page.mouse.down();
    const halfHour = track.height / 48;
    await page.mouse.move(x + (resize ? 0 : track.width), y + (resize ? halfHour : -halfHour), {
      steps: 6,
    });
    await expect(page.locator('.week-preview')).toBeVisible();
    if (!resize) {
      await expect(page.locator('.week-preview')).toContainText('08:30');
      await pane.evaluate((el, hour) => {
        el.scrollTop += hour;
      }, track.height / 24);
      await expect(page.locator('.week-preview')).toContainText('09:30');
    }
    await page.mouse.up();
  };
  await drag(false);
  await expect(tracks.nth(2).locator('.week-block')).toHaveAttribute('title', /09:30–10:00/);
  await drag(true);
  await expect(block).toHaveAttribute('title', /09:30–10:30/);
  await page.reload();
  await expect(block).toHaveAttribute('title', /09:30–10:30/);
  await page.setViewportSize({ width: 390, height: 844 });
  await showMorning();
  await expect(block).toBeInViewport();
  await expect(block).toHaveAttribute('data-progress', 'open');
  await expect(block).toHaveCSS('border-left-width', '0px');
  await expect(block.locator('svg')).toHaveCount(0);
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  const bubble = page.locator('.month-chips .calendar-task').filter({ hasText: 'Weekly planning' });
  // The Wednesday of the current week may be in an adjacent month.
  if ((await bubble.count()) === 0) {
    const todayColumn = await page
      .locator('.month-cell.is-today')
      .evaluate((el) => Array.from(el.parentElement!.children).indexOf(el) % 7);
    await page
      .getByRole('button', { name: todayColumn > 2 ? 'Previous month' : 'Next month' })
      .click();
  }
  await expect(bubble).toBeVisible();
  await expect(bubble.locator('small')).toHaveText('09:30–10:30');
  await expect(bubble.locator('svg')).toHaveCount(0);
  await expect(bubble).toHaveCSS('border-left-width', '0px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('.calendar-step').getByText('Today').click();
  await page.getByRole('button', { name: '3 days', exact: true }).click();
  await checkAlignment(3);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await showMorning();
  await checkAlignment();
  await expect(page.locator('.week-scroll')).toHaveJSProperty(
    'scrollWidth',
    await page.locator('.week-scroll').evaluate((el) => el.clientWidth),
  );
  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page);
    const box = (await block.boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + 8 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await expect(page.locator('.week-preview')).toBeVisible();
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: point.x + box.width, y: point.y + 24 }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(tracks.nth(3).locator('.week-block')).toHaveAttribute('title', /10:00–11:00/);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: point.x - 100, y: point.y }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(block).toHaveCount(0);
    await page.locator('.calendar-step').getByText('Today').click();
  }
  await block.click();
  await expect(page.getByRole('spinbutton', { name: 'Duration (minutes)' })).toHaveValue('60');
  await expect(page.getByRole('checkbox', { name: 'Due date', exact: true })).not.toBeChecked();
  await page.keyboard.press('Escape');
  await page.locator('[data-view="board"]').click();
  const card = page.locator('.task-card').filter({ hasText: 'Weekly planning' });
  await expect(card.locator('.task-slot')).toContainText(
    browserName === 'chromium' ? '10:00' : '09:30',
  );
  await expect(card.locator('.task-date')).toHaveCount(0);
});

it('busy dates reveal every deadline and lead to the full month agenda offline', async ({
  page,
  disconnect,
}) => {
  await disconnect();
  const today = page.locator('.week-day.is-today');
  for (const title of ['A', 'B', 'C', 'D']) {
    await today.locator('h3 button').click();
    await page.locator('#task-title').fill('Deadline ' + title);
    await page.locator('#save-task').click();
    await expect(page.locator('#task-dialog')).toHaveCount(0);
  }
  const more = today.locator('.calendar-more');
  await expect(more).toHaveText('+2 more');
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(more).toHaveAccessibleName(/^\+3 more\. Show all 4 tasks due/);
  await more.press('Enter');
  const list = page.locator('#calendar-deadlines');
  await expect(list.locator('.calendar-task')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await more.click();
  await list.getByRole('button', { name: /^Deadline D/ }).click();
  await expect(page.locator('#task-title')).toHaveValue('Deadline D');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  const date = page.locator('.month-cell:not(.is-today) .month-day').first();
  await date.press('Enter');
  await expect(page.locator('#calendar-agenda')).toBeFocused();
  await expect(page.locator('#calendar-agenda-title')).toBeInViewport();
  await page.getByRole('button', { name: 'Back to selected date in month' }).click();
  await expect(date).toBeFocused();
  await expect(date.locator('.month-day-number')).toBeInViewport();
  const overflow = page.locator('.month-cell.is-today .month-more');
  await expect(overflow).toHaveText('+1 more');
  await overflow.click();
  await expect(page.locator('.month-cell.is-today .month-day')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('#calendar-agenda')).toBeFocused();
  await expect(page.locator('#calendar-agenda-title')).toBeInViewport();
  await expect(page.locator('#calendar-agenda .calendar-task')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

it('timed tasks stay visible below pinned deadlines and retain full times in the agenda', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.week-day.is-today h3 button').press('Enter');
  await page.locator('#task-title').fill('A deadline');
  await page.locator('#save-task').click();
  await expect(page.locator('.week-due .calendar-task')).toHaveCount(1);
  const slot = page.locator('.week-track.is-today .week-slot');
  await slot.press('Enter');
  await page.locator('#task-title').fill('Morning planning');
  await page.locator('#save-task').click();
  const block = page.locator('.week-block');
  await expect(block).toHaveAttribute('title', /09:00–09:30/);
  await slot.focus();
  await page.locator('.week-scroll').evaluate((pane) => {
    pane.scrollTop = parseFloat(getComputedStyle(pane).getPropertyValue('--hour')) * 10;
  });
  await block.focus();
  await expect(block).toBeFocused();
  const header = (await page.locator('.week-head').boundingBox())!;
  expect((await block.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);

  await page.getByRole('button', { name: 'Month', exact: true }).click();
  const cell = page.locator('.month-cell.is-today');
  const first = cell.locator('.calendar-task').first();
  await expect(first).toHaveAccessibleName(/Morning planning.*09:00–09:30/);
  await expect(first.locator('.calendar-end')).toBeHidden();
  await cell.locator('.month-day-number').click();
  await expect(page.locator('#calendar-agenda small')).toHaveText(['09:00–09:30', 'Due']);
});

it('a drop keeps the schedule saved in another tab during the drag', async ({ page, context }) => {
  await page.locator('.week-track.is-today .week-slot').press('Enter');
  await page.locator('#task-title').fill('Planning');
  await page.locator('#save-task').click();
  const block = page.locator('.week-block').filter({ hasText: 'Planning' });
  await expect(block).toHaveAttribute('title', /09:00–09:30/);

  const other = await context.newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Planning', exact: true }).press('Enter');
  await other.getByRole('spinbutton', { name: 'Duration (minutes)' }).fill('45');
  await page.bringToFront();
  await page.locator('.week-scroll').evaluate((el) => {
    el.scrollTop = parseFloat(getComputedStyle(el).getPropertyValue('--hour')) * 7;
  });
  const box = (await block.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 60, { steps: 6 });
  await expect(page.locator('.week-preview')).toBeVisible();
  await other.locator('#save-task').evaluate((button: HTMLButtonElement) => button.click());
  await expect(block).toHaveAttribute('title', /09:00–09:45/);
  await page.mouse.up();
  await expect(page.locator('#calendar-view [role="alert"]')).toContainText('schedule changed');
  await expect(block).toHaveAttribute('title', /09:00–09:45/);
});

it('a phone agenda gives timed and due tasks full titles without moving the time grid', async ({
  page,
  disconnect,
}) => {
  await disconnect();
  await page.setViewportSize({ width: 320, height: 640 });
  const button = page.getByRole('button', { name: 'Agenda', exact: true });
  const agenda = page.locator('#range-agenda');
  await button.press('Enter');
  await expect(agenda).toContainText('No scheduled tasks');
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await page.locator('.week-day.is-today h3 button').press('Enter');
  await page.locator('#task-title').fill('Read the project brief');
  await page.locator('#save-task').click();
  await expect(page.locator('.week-due .calendar-task')).toHaveCount(1);
  await page.locator('.week-track.is-today .week-slot').press('Enter');
  const title = 'Prepare the questions for the afternoon meeting';
  await page.locator('#task-title').fill(title);
  await page.locator('#save-task').click();
  await expect(page.locator('.week-block')).toHaveCount(1);
  const pane = page.locator('.week-scroll');
  const offset = await pane.evaluate((el) => (el.scrollTop = 320));
  await button.click();
  await expect(agenda.locator('.calendar-task-title')).toHaveText([
    title,
    'Read the project brief',
  ]);
  await expect(agenda.locator('small')).toHaveText(['09:00–09:30', 'Due']);
  await expect(agenda.locator('h3[aria-current=date]')).toBeVisible();
  expect(await agenda.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(pane).toHaveJSProperty('scrollTop', offset);
  await page.getByRole('button', { name: '3 days', exact: true }).click();
  await button.click();
  await agenda.getByRole('button', { name: /Prepare the questions/ }).click();
  await expect(page.locator('#task-title')).toHaveValue(title);
  await expect(agenda).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.week-track')).toHaveCount(3);
});
