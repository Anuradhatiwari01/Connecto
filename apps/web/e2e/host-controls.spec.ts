import { expect, test, type Page } from '@playwright/test';

import { expectNoAccessibilityViolations } from './support/a11y';
import { guestContext, makeGuestLink } from './support/guest';
import { joinCall } from './support/steps';

/** The guest types a name, checks the devices and joins. The waiting room is off, so they are in. */
async function guestJoins(page: Page, token: string, name: string) {
  await page.goto(`/join/guest/${token}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Join now' })).toBeEnabled();
  await page.getByRole('button', { name: 'Join now' }).click();
  await expect(page.getByLabel('Call controls')).toBeVisible();
}

async function openMenuFor(host: Page, name: string) {
  await host.getByRole('button', { name: `Actions for ${name}` }).click();
  await expect(host.getByRole('menu')).toBeVisible();
}

test('the host mutes, asks and removes a guest, and the guest is told each time', async ({
  page: host,
  browser,
}) => {
  const { meeting, token } = await makeGuestLink(host, `E2E host controls ${Date.now()}`);
  const context = await guestContext(browser);
  const guest = await context.newPage();
  await host.goto(`/join/${meeting.joinCode}`);
  await expect(host.getByRole('button', { name: 'Join now' })).toBeEnabled();
  await joinCall(host);
  await guestJoins(guest, token, 'Priya Guest');
  await expect(host.getByText('2 people in the call')).toBeVisible();
  await host.getByRole('button', { name: 'Participants' }).click();

  await test.step('the host has a menu for the guest, and none for themselves', async () => {
    const panel = host.getByRole('complementary', { name: 'Participants' });
    await expect(panel.getByRole('button', { name: 'Actions for Priya Guest' })).toBeVisible();
    await expect(panel.getByRole('button', { name: /Actions for .*\(You\)/ })).toHaveCount(0);
    await expect(guest.getByRole('button', { name: /Actions for/ })).toHaveCount(0);
    await openMenuFor(host, 'Priya Guest');
    await expectNoAccessibilityViolations(host, 'Host with the participant menu open');
    await host.keyboard.press('Escape');
  });

  await test.step('muting tells the guest, who can turn the microphone back on', async () => {
    await expect(guest.getByRole('button', { name: 'Mute microphone' })).toBeVisible();
    await openMenuFor(host, 'Priya Guest');
    await host.getByRole('menuitem', { name: 'Mute' }).click();

    const notice = guest.getByRole('status').filter({ hasText: 'turned off your microphone' });
    await expect(notice).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Unmute microphone' })).toBeVisible();
    await expectNoAccessibilityViolations(guest, 'Guest told they were muted');
    await notice.getByRole('button', { name: 'Turn on microphone' }).click();
    await expect(guest.getByRole('button', { name: 'Mute microphone' })).toBeVisible();
    await expect(notice).toHaveCount(0);
  });

  await test.step('asking tells the guest, and nothing is switched off for them', async () => {
    await expect(guest.getByRole('button', { name: 'Turn off camera' })).toBeVisible();
    await openMenuFor(host, 'Priya Guest');
    await host.getByRole('menuitem', { name: 'Ask to turn camera off' }).click();

    const notice = guest
      .getByRole('status')
      .filter({ hasText: 'asked you to turn your camera off' });
    await expect(notice).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Turn off camera' }).first()).toBeVisible();
    await notice.getByRole('button', { name: 'Got it' }).click();
    await expect(notice).toHaveCount(0);
  });

  await test.step('removing asks first, then the guest is out of the call', async () => {
    await openMenuFor(host, 'Priya Guest');
    await host.getByRole('menuitem', { name: 'Remove from call' }).click();
    const dialog = host.getByRole('dialog', { name: 'Remove Priya Guest?' });
    await expect(dialog).toBeVisible();
    await expectNoAccessibilityViolations(host, 'Host confirming a removal');

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(host.getByText('2 people in the call')).toBeVisible();
    await expect(guest.getByLabel('Call controls')).toBeVisible();

    await openMenuFor(host, 'Priya Guest');
    await host.getByRole('menuitem', { name: 'Remove from call' }).click();
    await host.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();

    await expect(
      guest.getByRole('heading', { name: 'You were removed from the consultation' }),
    ).toBeVisible();
    await expect(guest.getByRole('link', { name: 'Rejoin' })).toHaveCount(0);
    await expect(host.getByText('1 person in the call')).toBeVisible();
  });

  await context.close();
});
