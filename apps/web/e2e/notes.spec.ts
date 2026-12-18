import { expect, test } from '@playwright/test';

import { expectNoAccessibilityViolations } from './support/a11y';
import { createInstantConsultation, endConsultation, joinCall } from './support/steps';

test('private notes are written in the call, kept, and edited again from the history', async ({
  page,
}) => {
  const title = `E2E notes ${Date.now()}`;
  const first = `Ask about sleep ${Date.now()}`;
  await createInstantConsultation(page, title);
  await joinCall(page);
  const grid = page.getByRole('list', { name: 'Participants' });
  const sheet = () => page.getByRole('dialog', { name: 'Note pad' });
  const tile = page.getByRole('region', { name: 'Quick tools' }).getByRole('button', {
    name: 'Note pad',
  });

  await test.step('the Note pad tile opens the panel beside the video without moving it', async () => {
    // Let the call finish connecting, or its own changes would be taken for the panel's.
    await expect(page.getByText('1 person in the call')).toBeVisible();
    await expect(page.getByText('Connecting...')).toHaveCount(0);
    // The tile is under the video: bring it into view first, so pressing it scrolls nothing.
    await tile.scrollIntoViewIfNeeded();
    const before = await grid.boundingBox();
    await tile.click();
    await expect(sheet()).toBeVisible();
    // The panel's own heading is the only visible one.
    await expect(sheet().getByRole('heading', { name: 'Note pad' })).toBeVisible();
    await expect(sheet().getByRole('textbox', { name: 'Notes' })).toBeVisible();
    await expect(tile).toHaveAttribute('aria-pressed', 'true');
    expect(await grid.boundingBox()).toEqual(before);
    await expectNoAccessibilityViolations(page, 'Call with the note pad open');
  });

  await test.step('typing is saved after a pause', async () => {
    const field = page.getByRole('textbox', { name: 'Notes' });
    await field.fill(first);
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    await expect(sheet().getByRole('alert')).toHaveCount(0);
  });

  await test.step('the keyboard reaches the field, and Escape gives focus back to the tile', async () => {
    await page.getByRole('textbox', { name: 'Notes' }).focus();
    await expect(page.getByRole('textbox', { name: 'Notes' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(tile).toBeFocused();
  });

  await test.step('reopened, the note is still there, and Chat replaces it', async () => {
    await page.keyboard.press('Enter');
    await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue(first);

    await page.getByRole('button', { name: 'Chat' }).click();
    await expect(page.getByRole('dialog', { name: 'Chat' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Note pad' })).toHaveCount(0);
  });

  await endConsultation(page);

  await test.step('the note is on the consultation in the history, and can be edited there', async () => {
    await page.getByRole('link', { name: 'Past consultations' }).click();
    await page.getByRole('link', { name: title }).click();
    await expect(page).toHaveURL(/\/history\/[0-9a-f-]{36}$/);

    const field = page.getByRole('textbox', { name: 'My notes' });
    await expect(field).toHaveValue(first);
    await expectNoAccessibilityViolations(page, 'Meeting detail with a note');

    const second = `${first} and diet`;
    await field.fill(second);
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('textbox', { name: 'My notes' })).toHaveValue(second);
  });
});

test('a note that cannot be saved is kept on screen and saved once the server is back', async ({
  page,
}) => {
  const title = `E2E notes retry ${Date.now()}`;
  await createInstantConsultation(page, title);
  await joinCall(page);
  const sheet = () => page.getByRole('dialog', { name: 'Note pad' });
  await page.getByRole('button', { name: 'Note pad' }).click();
  const field = page.getByRole('textbox', { name: 'Notes' });
  await expect(field).toBeVisible();

  await test.step('the save fails: the text stays, and the call carries on', async () => {
    await page.route('**/api/meetings/*/notes', (route) =>
      route.request().method() === 'PUT' ? route.abort('failed') : route.continue(),
    );
    await field.fill('Kept through an outage');
    await expect(sheet().getByRole('alert')).toContainText('Could not save');
    await expect(field).toHaveValue('Kept through an outage');
    // The call is not affected.
    await expect(page.getByLabel('Call controls')).toBeVisible();
    await expectNoAccessibilityViolations(page, 'Note pad with a failed save');
  });

  await test.step('Try again saves it once the server answers', async () => {
    await page.unroute('**/api/meetings/*/notes');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    await expect(sheet().getByRole('alert')).toHaveCount(0);
  });

  await endConsultation(page);
});
