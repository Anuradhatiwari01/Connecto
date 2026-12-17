import { expect, test } from '@playwright/test';

import { expectNoAccessibilityViolations } from './support/a11y';

/** A datetime-local value for a moment `days` ahead, in this machine's time zone (the browser's too). */
function inDays(days: number): string {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

test('a host schedules a consultation, edits it, cancels it, and finds it cancelled in the history', async ({
  page,
}) => {
  const stamp = Date.now();
  const title = `E2E scheduled ${stamp}`;
  const renamed = `E2E rescheduled ${stamp}`;
  const card = (name: string) => page.getByRole('listitem').filter({ hasText: name });

  await test.step('schedule it for next week', async () => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Schedule' }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title').fill(title);
    await dialog.getByLabel('Date and time').fill(inDays(7));
    await dialog.getByLabel('Invitees (optional)').fill('someone-e2e@example.com');
    await dialog.getByRole('button', { name: 'Schedule consultation' }).click();

    await expect(dialog.getByRole('heading', { name: 'Consultation scheduled' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(card(title)).toBeVisible();
  });

  await test.step('edit the title and the time, and the list updates without a reload', async () => {
    await card(title)
      .getByRole('button', { name: `Edit ${title}` })
      .click();

    const dialog = page.getByRole('dialog', { name: 'Edit consultation' });
    await expect(dialog.getByLabel('Title')).toHaveValue(title);
    await expect(dialog.getByLabel('Invitees (optional)')).toHaveValue('someone-e2e@example.com');
    await expectNoAccessibilityViolations(page, 'Edit consultation dialog');

    await dialog.getByLabel('Title').fill(renamed);
    await dialog.getByLabel('Date and time').fill(inDays(8));
    await dialog.getByRole('button', { name: 'Save changes' }).click();

    await expect(dialog).toBeHidden();
    await expect(card(renamed)).toBeVisible();
    await expect(card(title)).toHaveCount(0);
  });

  await test.step('cancel it after confirming', async () => {
    await card(renamed)
      .getByRole('button', { name: `Cancel ${renamed}` })
      .click();

    const dialog = page.getByRole('alertdialog', { name: 'Cancel this consultation?' });
    await expect(dialog.getByRole('button', { name: 'Keep consultation' })).toBeFocused();
    await expectNoAccessibilityViolations(page, 'Cancel consultation dialog');

    await dialog.getByRole('button', { name: 'Cancel consultation', exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect(card(renamed)).toHaveCount(0);
  });

  await test.step('it shows as cancelled in the history, with no way to change it', async () => {
    await page.getByRole('link', { name: 'Past consultations' }).click();
    await expect(page).toHaveURL('/history');
    await page.getByRole('link', { name: renamed }).click();

    await expect(page).toHaveURL(/\/history\/[0-9a-f-]{36}$/);
    const meeting = page.getByRole('region', { name: renamed });
    await expect(meeting.getByText('Cancelled', { exact: true })).toBeVisible();
    await expect(meeting.getByRole('button', { name: /^(Edit|Cancel) / })).toHaveCount(0);
  });
});
