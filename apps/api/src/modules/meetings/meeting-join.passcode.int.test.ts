import { afterAll, describe, expect, it, vi } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';
import { hashPasscode } from './passcode';

// Runs before the imports below load the config, which reads the environment once.
vi.hoisted(() => {
  process.env.FEATURE_MEETING_PASSCODE = 'true';
});
afterAll(() => {
  delete process.env.FEATURE_MEETING_PASSCODE;
});

describe('POST /meetings/:code/join with the passcode flag on (integration)', () => {
  const h = useApp();
  const { hostToken, guestToken, createMeeting, join } = helpers(h);

  async function protectedMeeting() {
    const meeting = await createMeeting();
    await h.prisma.meeting.update({
      where: { id: meeting.id },
      data: { passcodeHash: await hashPasscode('482913') },
    });
    return meeting;
  }

  it('refuses an invitee with no passcode or a wrong one', async () => {
    const meeting = await protectedMeeting();
    const guest = await guestToken();

    expect((await join(guest, meeting.joinCode).expect(403)).body.message).toBe(
      'Incorrect passcode',
    );
    await join(guest, meeting.joinCode, { passcode: '000000' }).expect(403);
  });

  it('lets an invitee in with the right passcode', async () => {
    const meeting = await protectedMeeting();
    await join(await guestToken(), meeting.joinCode, { passcode: '482913' }).expect(200);
  });

  it('does not ask the host for the passcode', async () => {
    const meeting = await protectedMeeting();
    await join(await hostToken(), meeting.joinCode).expect(200);
  });

  it('does not ask for a passcode when the meeting has none', async () => {
    const meeting = await createMeeting();
    await join(await guestToken(), meeting.joinCode).expect(200);
  });

  it('does not reveal the passcode check to someone who was not invited', async () => {
    const meeting = await protectedMeeting();
    const colleague = await helpers(h).tokenFor('colleague', 'participant');

    await join(colleague, meeting.joinCode, { passcode: '482913' }).expect(404);
  });

  it('rejects a passcode that is not a string', async () => {
    const meeting = await protectedMeeting();
    await join(await guestToken(), meeting.joinCode, { passcode: 482913 }).expect(400);
  });
});
