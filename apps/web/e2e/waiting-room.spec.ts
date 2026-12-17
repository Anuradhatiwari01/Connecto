import { expect, test, type Page } from '@playwright/test';

import { expectNoAccessibilityViolations } from './support/a11y';
import { guestContext, makeGuestLink } from './support/guest';
import { joinCall } from './support/steps';

/** The guest types a name, checks the devices and presses Join: with a waiting room they wait. */
async function guestAsksToJoin(page: Page, token: string, name: string) {
  await page.goto(`/join/guest/${token}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Join now' })).toBeEnabled();
  await page.getByRole('button', { name: 'Join now' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting for the host' })).toBeVisible();
}

async function hostInCall(host: Page, joinCode: string) {
  await host.goto(`/join/${joinCode}`);
  await expect(host.getByRole('button', { name: 'Join now' })).toBeEnabled();
  await joinCall(host);
}

test('the host admits someone from the waiting room and they enter the call', async ({
  page: host,
  browser,
}) => {
  const { meeting, token } = await makeGuestLink(host, `E2E waiting ${Date.now()}`, {
    waitingRoomEnabled: true,
  });
  const context = await guestContext(browser);
  const guest = await context.newPage();
  await hostInCall(host, meeting.joinCode);

  await test.step('the guest waits on a calm screen, with no accessibility violations', async () => {
    await guestAsksToJoin(guest, token, 'Priya Waiting');
    await expect(guest.getByRole('status')).toContainText('The host will let you in soon');
    await expect(guest.getByLabel('Call controls')).toHaveCount(0);
    await expectNoAccessibilityViolations(guest, 'Waiting for the host');
  });

  await test.step('the host is told, and sees who waits in the Participants panel', async () => {
    await expect(host.getByRole('button', { name: 'Participants, 1 waiting' })).toBeVisible();
    await expect(host.getByText('Priya Waiting is waiting to be admitted.')).toBeAttached();
    await host.getByRole('button', { name: 'Participants, 1 waiting' }).click();
    const panel = host.getByRole('complementary', { name: 'Participants' });
    await expect(panel.getByText('Priya Waiting')).toBeVisible();
    await expect(panel.getByText(/Waiting (just now|\d+ min)/)).toBeVisible();
    await expectNoAccessibilityViolations(host, 'Host with someone waiting');
  });

  await test.step('the host admits them and the guest moves into the call', async () => {
    await host.getByRole('button', { name: 'Admit Priya Waiting' }).click();
    await expect(guest.getByLabel('Call controls')).toBeVisible();
    await expect(host.getByText('2 people in the call')).toBeVisible();
    await expect(host.getByRole('button', { name: 'Participants' })).toBeVisible();
  });

  await context.close();
});

test('the host turns someone away and they are told plainly', async ({ page: host, browser }) => {
  const { meeting, token } = await makeGuestLink(host, `E2E denied ${Date.now()}`, {
    waitingRoomEnabled: true,
  });
  const context = await guestContext(browser, { width: 390, height: 844 });
  const guest = await context.newPage();
  await hostInCall(host, meeting.joinCode);
  await guestAsksToJoin(guest, token, 'Sam Waiting');

  await test.step('a phone fits the waiting screen', async () => {
    const overflow = await guest.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });

  await host.getByRole('button', { name: 'Participants, 1 waiting' }).click();
  await host.getByRole('button', { name: 'Deny Sam Waiting' }).click();

  await expect(guest.getByRole('heading', { name: 'The host did not let you in' })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expectNoAccessibilityViolations(guest, 'Turned away from the waiting room');
  await expect(host.getByRole('button', { name: 'Participants' })).toBeVisible();

  await context.close();
});

test('someone who leaves the waiting room is gone from the host’s list', async ({
  page: host,
  browser,
}) => {
  const { meeting, token } = await makeGuestLink(host, `E2E left ${Date.now()}`, {
    waitingRoomEnabled: true,
  });
  const context = await guestContext(browser);
  const guest = await context.newPage();
  await hostInCall(host, meeting.joinCode);
  await guestAsksToJoin(guest, token, 'Lee Waiting');
  await expect(host.getByRole('button', { name: 'Participants, 1 waiting' })).toBeVisible();

  await guest.getByRole('button', { name: 'Leave the waiting room' }).click();

  await expect(host.getByRole('button', { name: 'Participants' })).toBeVisible();
  await context.close();
});
