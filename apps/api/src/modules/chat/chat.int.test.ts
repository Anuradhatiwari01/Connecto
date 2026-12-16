import { beforeEach, describe, expect, it } from 'vitest';

import { helpers, useApp } from '../../testing/meeting-harness';
import { CHAT_RATE_LIMIT } from './chat-rate-limiter';

describe('chat messages (integration)', () => {
  const h = useApp({ rateLimit: false });
  const { http, auth, tokenFor, createMeeting } = helpers(h);

  const send = (token: string, meetingId: string, body: object) =>
    http().post(`/meetings/${meetingId}/messages`).set(auth(token)).send(body);
  const history = (token: string, meetingId: string, query = '') =>
    http().get(`/meetings/${meetingId}/messages${query}`).set(auth(token));

  let meetingId: string;
  let host: string;
  let guest: string;

  beforeEach(async () => {
    meetingId = (await createMeeting()).id;
    host = await tokenFor('host', 'host');
    guest = await tokenFor('guest', 'participant');
  });

  /** Inserts messages directly so tests control timestamps. */
  async function seed(texts: string[], options: { at?: Date; senderEmail?: string } = {}) {
    const sender = await h.prisma.user.findFirstOrThrow({
      where: { email: options.senderEmail ?? 'host@example.com' },
    });
    const created = [];
    for (const [index, text] of texts.entries()) {
      created.push(
        await h.prisma.message.create({
          data: {
            organizationId: h.orgId(),
            meetingId,
            senderId: sender.id,
            body: text,
            createdAt: options.at ?? new Date(Date.now() - (texts.length - index) * 60_000),
          },
        }),
      );
    }
    return created;
  }

  describe('access', () => {
    it('requires a token', async () => {
      await http().get(`/meetings/${meetingId}/messages`).expect(401);
      await http().post(`/meetings/${meetingId}/messages`).send({ text: 'hi' }).expect(401);
    });

    it('lets the host and an invitee read and write', async () => {
      await send(host, meetingId, { text: 'hello' }).expect(201);
      await send(guest, meetingId, { text: 'hi doctor' }).expect(201);

      for (const token of [host, guest]) {
        const response = await history(token, meetingId).expect(200);
        expect(response.body.items.map((m: { text: string }) => m.text)).toEqual([
          'hello',
          'hi doctor',
        ]);
      }
    });

    it('answers 404, the same as for no meeting, to someone who was not invited', async () => {
      const stranger = await tokenFor('stranger', 'participant');

      await history(stranger, meetingId).expect(404);
      await send(stranger, meetingId, { text: 'let me in' }).expect(404);
      await history(host, '0192f6a0-0000-7000-8000-000000000009').expect(404);
      expect(await h.prisma.message.count()).toBe(0);
    });

    it('answers 404 to an organization admin who is not part of the meeting', async () => {
      await history(await tokenFor('boss', 'org_admin'), meetingId).expect(404);
    });

    it('answers 404 across organizations', async () => {
      const other = await h.prisma.organization.create({ data: { name: 'Other' } });
      const outsider = await tokenFor('outsider', 'host', { orgId: other.id });
      await seed(['secret']);

      await history(outsider, meetingId).expect(404);
      await send(outsider, meetingId, { text: 'x' }).expect(404);
    });

    it('answers 400 for a malformed meeting id', async () => {
      await history(host, 'nope').expect(400);
      await send(host, 'nope', { text: 'x' }).expect(400);
    });

    it.each(['waiting', 'denied'] as const)(
      'refuses an invitee who is %s in the waiting room, but not the host',
      async (admissionStatus) => {
        await h.prisma.meetingParticipant.updateMany({
          where: { meetingId, inviteEmail: 'guest@example.com' },
          data: { admissionStatus },
        });

        await history(guest, meetingId).expect(403);
        await send(guest, meetingId, { text: 'hello?' }).expect(403);
        await send(host, meetingId, { text: 'one moment' }).expect(201);
      },
    );
  });

  describe('sending', () => {
    it('saves the message and returns it with the sender', async () => {
      const response = await send(guest, meetingId, { text: 'Can you hear me?' }).expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        meetingId,
        sender: { id: expect.any(String), name: 'guest' },
        text: 'Can you hear me?',
        createdAt: expect.any(String),
      });
      const row = await h.prisma.message.findFirstOrThrow();
      expect(row).toMatchObject({
        organizationId: h.orgId(),
        meetingId,
        senderId: response.body.sender.id,
        body: 'Can you hear me?',
      });
    });

    it('trims surrounding whitespace and keeps line breaks, emoji and markup characters as text', async () => {
      const text = 'line one\nline two 😀 <b>bold</b> & "quotes"';
      const response = await send(host, meetingId, { text: `  ${text}\n ` }).expect(201);

      expect(response.body.text).toBe(text);
    });

    it('accepts exactly 2000 characters and refuses 2001', async () => {
      await send(host, meetingId, { text: 'a'.repeat(2000) }).expect(201);
      await send(host, meetingId, { text: 'a'.repeat(2001) }).expect(400);
    });

    it.each([
      ['no text', {}],
      ['empty text', { text: '' }],
      ['blank text', { text: '  \n\t ' }],
      ['text that is not a string', { text: 42 }],
      ['text with a NUL character', { text: 'a\u0000b' }],
      ['an unknown field', { text: 'hi', senderId: 'someone-else' }],
    ])('rejects %s with 400 and saves nothing', async (_label, body) => {
      const response = await send(host, meetingId, body).expect(400);

      expect(response.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
      expect(await h.prisma.message.count()).toBe(0);
    });

    it('always records the caller as the sender', async () => {
      await send(guest, meetingId, { text: 'mine' }).expect(201);

      const row = await h.prisma.message.findFirstOrThrow();
      const user = await h.prisma.user.findFirstOrThrow({ where: { email: 'guest@example.com' } });
      expect(row.senderId).toBe(user.id);
    });

    it('accepts messages while the meeting is scheduled or live', async () => {
      await send(host, meetingId, { text: 'early' }).expect(201);
      await h.prisma.meeting.update({ where: { id: meetingId }, data: { status: 'live' } });
      await send(host, meetingId, { text: 'live' }).expect(201);
    });

    it.each(['ended', 'cancelled'] as const)(
      'answers 410 once the meeting is %s',
      async (status) => {
        await h.prisma.meeting.update({ where: { id: meetingId }, data: { status } });

        await send(host, meetingId, { text: 'too late' }).expect(410);
        expect(await h.prisma.message.count()).toBe(0);
      },
    );

    it(`answers 429 after ${CHAT_RATE_LIMIT} messages in a minute, for that person only`, async () => {
      for (let i = 0; i < CHAT_RATE_LIMIT; i += 1) {
        await send(host, meetingId, { text: `m${i}` }).expect(201);
      }

      await send(host, meetingId, { text: 'one too many' }).expect(429);
      await send(guest, meetingId, { text: 'still fine' }).expect(201);
      expect(await h.prisma.message.count()).toBe(CHAT_RATE_LIMIT + 1);
    });

    it('does not count refused messages against the limit', async () => {
      for (let i = 0; i < CHAT_RATE_LIMIT + 5; i += 1) {
        await send(host, meetingId, { text: '' }).expect(400);
      }
      await send(host, meetingId, { text: 'fine' }).expect(201);
    });
  });

  describe('history', () => {
    it('is empty for a meeting with no messages', async () => {
      expect((await history(host, meetingId).expect(200)).body).toEqual({
        items: [],
        nextCursor: null,
      });
    });

    it('returns oldest first with sender names', async () => {
      await seed(['first', 'second']);
      await seed(['third'], {
        senderEmail: 'guest@example.com',
        at: new Date(Date.now() + 10_000),
      });

      const { items } = (await history(guest, meetingId).expect(200)).body;
      expect(items.map((m: { text: string }) => m.text)).toEqual(['first', 'second', 'third']);
      expect(items.map((m: { sender: { name: string } }) => m.sender.name)).toEqual([
        'host',
        'host',
        'guest',
      ]);
    });

    it('is still readable after the meeting ended', async () => {
      await seed(['before the end']);
      await h.prisma.meeting.update({ where: { id: meetingId }, data: { status: 'ended' } });

      for (const token of [host, guest]) {
        const response = await history(token, meetingId).expect(200);
        expect(response.body.items).toHaveLength(1);
      }
    });

    it('pages through every message exactly once', async () => {
      await seed(['1', '2', '3', '4', '5']);

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const query: string = `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const response = await history(host, meetingId, query).expect(200);
        seen.push(...response.body.items.map((m: { text: string }) => m.text));
        cursor = response.body.nextCursor;
        pages += 1;
      } while (cursor);

      expect(seen).toEqual(['1', '2', '3', '4', '5']);
      expect(pages).toBe(3);
    });

    it('keeps messages with the same timestamp in a stable order across pages', async () => {
      await seed(['a', 'b', 'c', 'd'], { at: new Date('2026-12-16T10:00:00.000Z') });

      const first = await history(host, meetingId, '?limit=3').expect(200);
      const second = await history(
        host,
        meetingId,
        `?cursor=${encodeURIComponent(first.body.nextCursor)}`,
      ).expect(200);

      const all = [...first.body.items, ...second.body.items];
      expect(new Set(all.map((m: { id: string }) => m.id)).size).toBe(4);
      expect(second.body.nextCursor).toBeNull();
    });

    it('shows a message sent while paging on a later page, without repeating earlier ones', async () => {
      await seed(['1', '2', '3']);
      const first = await history(host, meetingId, '?limit=2').expect(200);

      await send(host, meetingId, { text: '4' }).expect(201);
      const second = await history(
        host,
        meetingId,
        `?cursor=${encodeURIComponent(first.body.nextCursor)}`,
      ).expect(200);

      expect(second.body.items.map((m: { text: string }) => m.text)).toEqual(['3', '4']);
    });

    it.each(['?limit=0', '?limit=101', '?limit=abc', '?cursor=garbage', '?cursor=e30'])(
      'rejects %s with 400',
      async (query) => {
        await history(host, meetingId, query).expect(400);
      },
    );

    it('never includes another meeting messages', async () => {
      const other = await createMeeting({ title: 'Other' });
      await seed(['mine']);
      await h.prisma.message.create({
        data: {
          organizationId: h.orgId(),
          meetingId: other.id,
          senderId: (await h.prisma.user.findFirstOrThrow({ where: { email: 'host@example.com' } }))
            .id,
          body: 'not yours',
        },
      });

      const { items } = (await history(host, meetingId).expect(200)).body;
      expect(items.map((m: { text: string }) => m.text)).toEqual(['mine']);
    });
  });

  describe('database', () => {
    it('refuses empty and over-long text even when the application is bypassed', async () => {
      const sender = await h.prisma.user.findFirstOrThrow({ where: { email: 'host@example.com' } });
      const insert = (body: string) =>
        h.prisma.message.create({
          data: { organizationId: h.orgId(), meetingId, senderId: sender.id, body },
        });

      await expect(insert('')).rejects.toThrow();
      await expect(insert('x'.repeat(2001))).rejects.toThrow();
      await expect(insert('x'.repeat(2000))).resolves.toBeDefined();
    });

    it('deletes a meeting chat with the meeting', async () => {
      await seed(['gone soon']);
      await h.prisma.meetingParticipant.deleteMany({ where: { meetingId } });
      await h.prisma.meeting.delete({ where: { id: meetingId } });

      expect(await h.prisma.message.count()).toBe(0);
    });
  });
});
