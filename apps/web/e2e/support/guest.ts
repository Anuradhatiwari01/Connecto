import { expect, type Browser, type Page } from '@playwright/test';

export const GUEST_EMAIL = 'guest-e2e@example.com';
const EMPTY_STATE = { cookies: [], origins: [] };

/**
 * A guest's own browser: no session, and the fake camera and microphone. A context made with
 * `browser.newContext()` does not get the project's settings, so they are set here.
 */
export function guestContext(browser: Browser, viewport = { width: 1280, height: 720 }) {
  return browser.newContext({
    storageState: EMPTY_STATE,
    permissions: ['camera', 'microphone'],
    viewport,
  });
}

/** What the host's browser does through the API: a meeting for an invitee with no account, and a link. */
export async function makeGuestLink(
  page: Page,
  title: string,
  extra: { waitingRoomEnabled?: boolean } = {},
) {
  const { accessToken } = (await (await page.request.get('/auth/token')).json()) as {
    accessToken: string;
  };
  const headers = { authorization: `Bearer ${accessToken}` };
  const meeting = (await (
    await page.request.post('/api/meetings', {
      headers,
      data: { title, invitees: [GUEST_EMAIL], ...extra },
    })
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
