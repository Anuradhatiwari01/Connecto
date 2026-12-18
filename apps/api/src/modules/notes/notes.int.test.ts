import { describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';

const GUEST_EMAIL = 'guest@example.com';

describe('private session notes (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor, hostToken, guestToken, createMeeting } = helpers(h);

  const read = (token: string, meetingId: string) =>
    http().get(`/meetings/${meetingId}/notes`).set(auth(token));
  const save = (token: string, meetingId: string, body: object) =>
    http().put(`/meetings/${meetingId}/notes`).set(auth(token)).send(body);

  it('requires a token', async () => {
    const meeting = await createMeeting();

    await http().get(`/meetings/${meeting.id}/notes`).expect(401);
    await http().put(`/meetings/${meeting.id}/notes`).send({ text: 'x' }).expect(401);
  });

  it('is empty before the first save', async () => {
    const meeting = await createMeeting();

    const response = await read(await hostToken(), meeting.id).expect(200);

    expect(response.body).toEqual({ meetingId: meeting.id, text: '', updatedAt: null });
  });

  it('saves a note and reads it back, before and after the meeting ends', async () => {
    const meeting = await createMeeting();
    const host = await hostToken();

    const saved = await save(host, meeting.id, { text: 'Follow up on sleep' }).expect(200);
    expect(saved.body).toMatchObject({ meetingId: meeting.id, text: 'Follow up on sleep' });
    expect(new Date(saved.body.updatedAt).getTime()).not.toBeNaN();

    await h.prisma.meeting.update({
      where: { id: meeting.id },
      data: { status: 'ended', endedAt: new Date() },
    });
    const after = await read(host, meeting.id).expect(200);
    expect(after.body).toEqual(saved.body);
  });

  it('keeps one note per person per meeting, and an empty text clears it', async () => {
    const meeting = await createMeeting();
    const host = await hostToken();

    await save(host, meeting.id, { text: 'one' }).expect(200);
    await save(host, meeting.id, { text: 'two' }).expect(200);
    expect(await h.prisma.note.count()).toBe(1);

    const cleared = await save(host, meeting.id, { text: '' }).expect(200);
    expect(cleared.body.text).toBe('');
  });

  describe('privacy', () => {
    it('gives each person their own note, and the host cannot read an invitee’s', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();
      const guest = await guestToken();
      await save(guest, meeting.id, { text: 'My private worry' }).expect(200);
      await save(host, meeting.id, { text: 'Clinical impression' }).expect(200);

      const hostSees = await read(host, meeting.id).expect(200);
      const guestSees = await read(guest, meeting.id).expect(200);

      expect(hostSees.body.text).toBe('Clinical impression');
      expect(guestSees.body.text).toBe('My private worry');
      expect(JSON.stringify(hostSees.body)).not.toContain('worry');
    });

    it('does not let one person’s save touch another’s note', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();
      const guest = await guestToken();
      const hostNote = await save(host, meeting.id, { text: 'Host text' }).expect(200);

      // Even with the host's updatedAt, the guest only ever reaches their own row.
      await save(guest, meeting.id, {
        text: 'Guest text',
        updatedAt: hostNote.body.updatedAt,
      }).expect(409);

      expect((await read(guest, meeting.id)).body.text).toBe('');
      expect((await read(host, meeting.id)).body.text).toBe('Host text');
    });

    it('hides the meeting from someone who is not part of it with 404', async () => {
      const meeting = await createMeeting();
      const stranger = await tokenFor('stranger', 'participant');

      await read(stranger, meeting.id).expect(404);
      await save(stranger, meeting.id, { text: 'x' }).expect(404);
      expect(await h.prisma.note.count()).toBe(0);
    });

    it('hides the meeting from a host of another organization with 404', async () => {
      const meeting = await createMeeting();
      const other = await h.prisma.organization.create({ data: { name: 'Other clinic' } });
      const outsider = await tokenFor('outsider', 'host', { orgId: other.id });

      await read(outsider, meeting.id).expect(404);
      await save(outsider, meeting.id, { text: 'x' }).expect(404);
    });

    it('gives a guest who joined by invite link no notes', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();
      const link = await http()
        .post(`/meetings/${meeting.id}/guest-invites`)
        .set(auth(host))
        .send({ email: GUEST_EMAIL })
        .expect(200);
      const joined = await http()
        .post('/meetings/join/guest')
        .send({ token: link.body.token, name: 'Priya' })
        .expect(200);
      const credential = joined.body.guestToken as string;

      await read(credential, meeting.id).expect(401);
      await save(credential, meeting.id, { text: 'x' }).expect(401);
      expect(await h.prisma.note.count()).toBe(0);
    });

    it('refuses someone still in the waiting room with 403', async () => {
      const meeting = await createMeeting();
      const guest = await guestToken();
      await h.prisma.meetingParticipant.updateMany({
        where: { meetingId: meeting.id, inviteEmail: GUEST_EMAIL },
        data: { admissionStatus: 'waiting' },
      });

      await read(guest, meeting.id).expect(403);
      await save(guest, meeting.id, { text: 'x' }).expect(403);
    });
  });

  describe('validation', () => {
    it('accepts a note of exactly the limit and refuses one character more', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();

      await save(host, meeting.id, { text: 'a'.repeat(20_000) }).expect(200);
      await save(host, meeting.id, { text: 'a'.repeat(20_001) }).expect(400);

      expect((await read(host, meeting.id)).body.text).toHaveLength(20_000);
    });

    it('refuses a missing text, a text that is not a string and a NUL character', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();

      await save(host, meeting.id, {}).expect(400);
      await save(host, meeting.id, { text: 12 }).expect(400);
      await save(host, meeting.id, { text: 'a\u0000b' }).expect(400);
      await save(host, meeting.id, { text: 'ok', updatedAt: 'not a date' }).expect(400);
    });

    it('rejects a meeting id that is not a uuid', async () => {
      await read(await hostToken(), 'not-a-uuid').expect(400);
    });

    it('is enforced by the database too', async () => {
      const meeting = await createMeeting();
      const host = await h.prisma.user.findFirstOrThrow({ where: { name: 'host' } });

      await expect(
        h.prisma.note.create({
          data: {
            organizationId: h.orgId(),
            meetingId: meeting.id,
            userId: host.id,
            body: 'a'.repeat(20_001),
          },
        }),
      ).rejects.toThrow();
    });
  });

  describe('saving with updatedAt', () => {
    it('saves when the note is still the one that was read, and returns the new updatedAt', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();
      const first = await save(host, meeting.id, { text: 'one' }).expect(200);

      const second = await save(host, meeting.id, {
        text: 'two',
        updatedAt: first.body.updatedAt,
      }).expect(200);

      expect(second.body.text).toBe('two');
      expect(new Date(second.body.updatedAt).getTime()).toBeGreaterThanOrEqual(
        new Date(first.body.updatedAt).getTime(),
      );
    });

    it('refuses a stale save with 409 and writes nothing', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();
      const first = await save(host, meeting.id, { text: 'one' }).expect(200);
      const newer = await save(host, meeting.id, { text: 'newer' }).expect(200);

      await save(host, meeting.id, {
        text: 'late autosave',
        updatedAt: first.body.updatedAt,
      }).expect(409);

      expect((await read(host, meeting.id)).body).toEqual(newer.body);
    });

    it('lets a save without updatedAt overwrite, so the last write wins', async () => {
      const meeting = await createMeeting();
      const host = await hostToken();
      await save(host, meeting.id, { text: 'one' }).expect(200);

      await save(host, meeting.id, { text: 'forced' }).expect(200);

      expect((await read(host, meeting.id)).body.text).toBe('forced');
    });

    it('refuses updatedAt when there is no note yet', async () => {
      const meeting = await createMeeting();

      await save(await hostToken(), meeting.id, {
        text: 'x',
        updatedAt: new Date().toISOString(),
      }).expect(409);
    });
  });

  it('can still be read, but not changed, once the meeting was cancelled', async () => {
    const meeting = await createMeeting();
    const host = await hostToken();
    await save(host, meeting.id, { text: 'kept' }).expect(200);
    await h.prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'cancelled' } });

    expect((await read(host, meeting.id).expect(200)).body.text).toBe('kept');
    await save(host, meeting.id, { text: 'changed' }).expect(410);
  });

  it('is deleted with its meeting', async () => {
    const meeting = await createMeeting();
    await save(await hostToken(), meeting.id, { text: 'x' }).expect(200);

    await h.prisma.meeting.delete({ where: { id: meeting.id } });

    expect(await h.prisma.note.count()).toBe(0);
  });
});
