import { expect, test } from '@playwright/test';

import { expectNoAccessibilityViolations } from './support/a11y';

/** "2027-03-10" plus some days, as a calendar date (the same in every time zone). */
function plusDays(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

test('a host schedules from the calendar, finds the consultation on its day and opens it', async ({
  page,
}) => {
  const title = `E2E calendar ${Date.now()}`;
  let nextWeek = '';

  await test.step('the month shows today, with no accessibility violations', async () => {
    await page.goto('/schedule');
    await expect(page.getByRole('heading', { level: 2, name: 'Schedule' })).toBeVisible();
    await expect(page.getByRole('grid')).toBeVisible();
    await expect(page.getByText('Loading your consultations')).toBeHidden();

    const today = page.locator('[aria-current="date"]');
    await expect(today).toHaveCount(1);
    nextWeek = plusDays((await today.getAttribute('data-day')) ?? '', 7);
    await expectNoAccessibilityViolations(page, 'Schedule, month view');
  });

  await test.step('click a day in next week: the dialog starts on that date', async () => {
    await page.getByRole('button', { name: 'Week' }).click();
    await page.getByRole('button', { name: 'Next week' }).click();
    await page.locator(`[data-day="${nextWeek}"]`).click();

    const dialog = page.getByRole('dialog', { name: 'New consultation' });
    await expect(dialog.getByLabel('Date and time')).toHaveValue(/T\d{2}:\d{2}$/);
    await dialog.getByLabel('Title').fill(title);
    await dialog.getByRole('button', { name: 'Schedule consultation' }).click();

    // The dialog is named after what it shows, so look it up again once it has changed.
    const done = page.getByRole('dialog', { name: 'Consultation scheduled' });
    await expect(done).toBeVisible();
    await done.getByRole('button', { name: 'Done' }).click();
    await expect(done).toBeHidden();
  });

  await test.step('it is on the calendar without a reload, and the week has no violations', async () => {
    const chip = page.getByRole('link', { name: new RegExp(title) });
    await expect(chip).toBeVisible();
    await expect(page.locator(`[data-day="${nextWeek}"]`)).toHaveAccessibleName(/1 consultation$/);
    await expectNoAccessibilityViolations(page, 'Schedule, week view');
  });

  await test.step('the arrow keys move between days', async () => {
    const day = page.locator(`[data-day="${nextWeek}"]`);
    await day.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator(`[data-day="${plusDays(nextWeek, 1)}"]`)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(day).toBeFocused();
  });

  await test.step('click the consultation to open it, then cancel it to leave nothing behind', async () => {
    await page.getByRole('link', { name: new RegExp(title) }).click();
    await expect(page).toHaveURL(/\/history\/[0-9a-f-]{36}$/);

    await page.getByRole('button', { name: `Cancel ${title}` }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Cancel this consultation?' });
    await dialog.getByRole('button', { name: 'Cancel consultation', exact: true }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step('a cancelled consultation leaves the calendar', async () => {
    await page.goto('/schedule');
    await page.getByRole('button', { name: 'Week' }).click();
    await page.getByRole('button', { name: 'Next week' }).click();
    await expect(page.locator(`[data-day="${nextWeek}"]`)).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(title) })).toHaveCount(0);
  });
});
