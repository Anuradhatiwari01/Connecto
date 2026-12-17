import { expect, test, type Browser, type Page } from '@playwright/test';

import { expectNoAccessibilityViolations } from './support/a11y';
import { joinCall, openChat } from './support/steps';

const GUEST_EMAIL = 'guest-e2e@example.com';
const EMPTY_STATE = { cookies: [], origins: [] };

/**
 * A guest's own browser: no session, and the fake camera and microphone. A context made with
 * `browser.newContext()` does not get the project's settings, so they are set here.
 */
function guestContext(browser: Browser, viewport = { width: 1280, height: 720 }) {
  return browser.newContext({
    storageState: EMPTY_STATE,
    permissions: ['camera', 'microphone'],
    viewport,
  });
}

/** What the host's browser does through the API: a meeting for an invitee with no account, and a link. */
async function makeGuestLink(page: Page, title: string) {
  const { accessToken } = (await (await page.request.get('/auth/token')).json()) as {
    accessToken: string;
  };
  const headers = { authorization: `Bearer ${accessToken}` };
  const meeting = (await (
    await page.request.post('/api/meetings', { headers, data: { title, invitees: [GUEST_EMAIL] } })
  ).json()) as { id: string; joinCode: string };
  const invite = await page.request.post(`/api/meetings/${meeting.id}/guest-invites`, {
    headers,
    data: { email: GUEST_EMAIL },
  });
  expect(invite.ok()).toBe(true);
  const { token } = (await invite.json()) as { token: string };
  const revoke = () =>
    page.request.post(`/api/meetings/${meeting.id}/guest-invites/revoke`, {
      headers,
      data: { email: GUEST_EMAIL },
    });
  return { meeting, token, revoke };
}

async function guestJoinsCall(page: Page, token: string, name: string) {
  await page.goto(`/join/guest/${token}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Join now' })).toBeEnabled();
  await page.getByRole('button', { name: 'Join now' }).click();
  await expect(page.getByLabel('Call controls')).toBeVisible();
}

test('a guest joins from an invite link, chats with the host and sees nothing else', async ({
  page: host,
  browser,
}) => {
  const title = `E2E guest ${Date.now()}`;
  const { meeting, token, revoke } = await makeGuestLink(host, title);
  const guestContextA = await guestContext(browser);
  const guest = await guestContextA.newPage();

  await test.step('the host is in the call', async () => {
    await host.goto(`/join/${meeting.joinCode}`);
    await expect(host.getByRole('button', { name: 'Join now' })).toBeEnabled();
    await joinCall(host);
    await openChat(host);
  });

  await test.step('the guest is asked for a name, with no accessibility violations', async () => {
    await guest.goto(`/join/guest/${token}`);
    await expect(guest.getByRole('heading', { name: 'Join the consultation' })).toBeVisible();
    await expectNoAccessibilityViolations(guest, 'Guest name');
    // No sidebar, no history, no account menu.
    await expect(guest.getByRole('navigation')).toHaveCount(0);
    await expect(guest.getByRole('link')).toHaveCount(0);
  });

  await test.step('then checks their camera and microphone', async () => {
    await guest.getByLabel('Your name').fill('Priya Guest');
    await guest.getByRole('button', { name: 'Continue' }).click();
    await expect(guest.getByRole('heading', { name: 'Ready to join?' })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Join now' })).toBeEnabled();
    await expectNoAccessibilityViolations(guest, 'Guest pre-join');
  });

  await test.step('and joins the call, where the host sees them', async () => {
    await guest.getByRole('button', { name: 'Join now' }).click();
    await expect(guest.getByLabel('Call controls')).toBeVisible();
    // The address keeps the link, and there is no call route for a guest to land on.
    await expect(guest).toHaveURL(new RegExp(`/join/guest/${token}$`));
    await expect(host.getByText('2 people in the call')).toBeVisible();
    await expectNoAccessibilityViolations(guest, 'Guest call');
  });

  await test.step('the guest and the host chat', async () => {
    await openChat(guest);
    const toHost = `Hello Doctor ${Date.now()}`;
    await guest.getByRole('textbox', { name: 'Message' }).fill(toHost);
    await guest.getByRole('textbox', { name: 'Message' }).press('Enter');
    const guestLog = guest.getByRole('log', { name: 'Messages' });
    await expect(guestLog.getByText(toHost)).toHaveCount(1);
    await expect(guestLog.getByText('You', { exact: true })).toBeVisible();

    const hostLog = host.getByRole('log', { name: 'Messages' });
    await expect(hostLog.getByText(toHost)).toHaveCount(1);
    await expect(hostLog.getByText('Priya Guest')).toBeVisible();

    const toGuest = `Welcome ${Date.now()}`;
    await host.getByRole('textbox', { name: 'Message' }).fill(toGuest);
    await host.getByRole('textbox', { name: 'Message' }).press('Enter');
    await expect(guestLog.getByText(toGuest)).toHaveCount(1);
    await expectNoAccessibilityViolations(guest, 'Guest call with chat open');
  });

  await test.step('the guest cannot reach any member page, or the API', async () => {
    const response = await guest.request.get('/api/meetings', { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    // A new tab in the same browser: a member page sends the guest to sign in.
    const other = await guestContextA.newPage();
    await other.goto('/history');
    await expect(other).toHaveURL(/\/protocol\/openid-connect\/auth/);
    await other.close();
  });

  await test.step('when the host withdraws the link the guest is told that chat has ended', async () => {
    expect((await revoke()).ok()).toBe(true);
    await guest.getByRole('textbox', { name: 'Message' }).fill('Still there?');
    await guest.getByRole('textbox', { name: 'Message' }).press('Enter');
    await expect(guest.getByText(/Your guest access has ended/)).toBeVisible();
  });

  await test.step('the guest leaves and sees a plain closing page', async () => {
    await guest.getByRole('button', { name: 'Leave the call' }).click();
    await guest.getByRole('button', { name: 'Leave' }).click();
    await expect(guest.getByRole('heading', { name: 'You left the consultation' })).toBeVisible();
    await expect(guest.getByRole('link')).toHaveCount(0);
  });

  await guestContextA.close();
});

test('a link that does not work says so and what to do, on a phone too', async ({ browser }) => {
  const context = await guestContext(browser, { width: 390, height: 844 });
  const page = await context.newPage();

  await test.step('the name step fits a phone and is accessible', async () => {
    await page.goto(`/join/guest/${'a'.repeat(43)}`);
    await expect(page.getByRole('heading', { name: 'Join the consultation' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    await expectNoAccessibilityViolations(page, 'Guest name on a phone');
  });

  await test.step('a link the server does not know gets a clear page', async () => {
    await page.getByLabel('Your name').fill('Priya');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('button', { name: 'Join now' })).toBeEnabled();
    await page.getByRole('button', { name: 'Join now' }).click();

    await expect(page.getByRole('heading', { name: 'This link does not work' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'Ask the host to send you a new link',
    );
    await expectNoAccessibilityViolations(page, 'Guest link that does not work');
  });

  await test.step('a malformed link is answered without asking the server', async () => {
    await page.goto('/join/guest/not-a-token');
    await expect(page.getByRole('heading', { name: 'This link does not work' })).toBeVisible();
  });

  await context.close();
});

test('a guest can join from a phone', async ({ page: host, browser }) => {
  const { meeting, token } = await makeGuestLink(host, `E2E guest phone ${Date.now()}`);
  void meeting;
  const context = await guestContext(browser, { width: 390, height: 844 });
  const guest = await context.newPage();

  await guestJoinsCall(guest, token, 'Priya Phone');
  await openChat(guest);
  const overflow = await guest.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
  await expectNoAccessibilityViolations(guest, 'Guest call on a phone');

  await context.close();
});
