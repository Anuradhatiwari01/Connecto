import { expect, test } from '@playwright/test';

import { createInstantConsultation, endConsultation, joinCall, openChat } from './support/steps';

test('a host starts a consultation, chats, ends it and finds it in the history', async ({
  page,
}) => {
  const title = `E2E consultation ${Date.now()}`;
  const message = `Hello from the end-to-end test ${Date.now()}`;

  await test.step('start and join with the fake camera and microphone', async () => {
    await createInstantConsultation(page, title);
    await joinCall(page);
    await expect(page.getByRole('button', { name: /Mute microphone/ })).toBeVisible();
  });

  await test.step('send a chat message and see it appear once', async () => {
    await openChat(page);
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await page.getByRole('textbox', { name: 'Message' }).press('Enter');

    const log = page.getByRole('log', { name: 'Messages' });
    await expect(log.getByText(message)).toHaveCount(1);
    await expect(log.getByText('You', { exact: true })).toBeVisible();
    // The composer is empty again and nothing went wrong.
    await expect(page.getByRole('textbox', { name: 'Message' })).toHaveValue('');
    // (Next's own route announcer is an alert too, outside the page's main area.)
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  });

  await test.step('end the consultation for everyone', async () => {
    await endConsultation(page);
  });

  await test.step('it is in the history, with its chat', async () => {
    await page.getByRole('link', { name: 'Past consultations' }).click();
    await expect(page).toHaveURL('/history');
    await page.getByRole('link', { name: title }).click();

    // The list shows the same title and badge, so wait until this is the meeting's own page.
    await expect(page).toHaveURL(/\/history\/[0-9a-f-]{36}$/);
    const meeting = page.getByRole('region', { name: title });
    await expect(meeting.getByText('Ended', { exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Saved chat' }).getByText(message)).toBeVisible();
  });
});

test('someone who is not signed in is sent to sign in', async ({ browser }) => {
  // A fresh context has no session.
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto('/history');
  await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth/);
  await context.close();
});
