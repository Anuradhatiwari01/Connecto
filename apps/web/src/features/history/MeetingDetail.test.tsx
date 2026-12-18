import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { makeMeeting, renderApp } from '@/testing/app-render';
import { MeetingDetail } from './MeetingDetail';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

const { get, post, put } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, post, put, patch: vi.fn() } }));

const message = (id: string, senderId: string, name: string, text: string, at: string) => ({
  id,
  meetingId: ID,
  sender: { id: senderId, name },
  text,
  createdAt: at,
});

const person = (over: Record<string, unknown>) => ({
  id: String(Math.random()),
  email: 'ana@example.com',
  role: 'participant' as const,
  name: 'Ana',
  joinedAt: '2026-04-12T18:30:00.000Z',
  leftAt: '2026-04-12T19:10:00.000Z',
  ...over,
});

/** Answers the calls the page makes: the meeting, its chat and your note. */
function serve({
  meeting,
  messages = [],
  note = { meetingId: ID, text: '', updatedAt: null },
}: {
  meeting: unknown;
  messages?: unknown[];
  note?: unknown;
}) {
  get.mockImplementation((url: string) => {
    if (url === `/meetings/${ID}/notes`) return Promise.resolve(note);
    if (url === `/meetings/${ID}`) {
      return meeting instanceof Error ? Promise.reject(meeting) : Promise.resolve(meeting);
    }
    if (url.startsWith(`/meetings/${ID}/messages`)) {
      return Promise.resolve({ items: messages, nextCursor: null });
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

describe('MeetingDetail', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    put.mockReset();
  });

  it('shows the meeting and its saved chat in order, yours on the right', async () => {
    serve({
      meeting: makeMeeting({
        id: ID,
        title: 'Spring review',
        status: 'ended',
        isHost: true,
        startedAt: '2026-04-12T18:30:00.000Z',
        durationSeconds: 2400,
        participants: [
          person({ id: 'p2' }),
          person({ id: 'u3', name: null, email: 'late@example.com', joinedAt: null, leftAt: null }),
        ],
      }),
      messages: [
        message('a', 'u2', 'Ana', 'Hello doctor', '2026-04-12T18:31:00.000Z'),
        message('b', 'u1', 'Alice', 'Hi Ana', '2026-04-12T18:32:00.000Z'),
      ],
    });
    renderApp(<MeetingDetail meetingId={ID} />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Spring review' })).toBeVisible();
    expect(screen.getByText('40 min')).toBeVisible();
    expect(screen.getByText('Ended')).toBeVisible();
    expect(screen.getByText('You hosted')).toBeVisible();

    const chat = await screen.findByRole('list', { name: 'Saved chat' });
    const bubbles = within(chat).getAllByRole('listitem');
    expect(bubbles).toHaveLength(2);
    expect(bubbles[0]).toHaveTextContent('Ana');
    expect(bubbles[0]).toHaveTextContent('Hello doctor');
    expect(bubbles[1]).toHaveTextContent('You');
    expect(bubbles[1]).toHaveTextContent('Hi Ana');
    expect(bubbles[1]).toHaveClass('flex-row-reverse');
    expect(bubbles[0]).not.toHaveClass('flex-row-reverse');
  });

  it('shows your own note, and saves a change to it', async () => {
    serve({
      meeting: makeMeeting({ id: ID, status: 'ended', isHost: false }),
      note: { meetingId: ID, text: 'Follow up in May', updatedAt: '2026-04-12T19:00:00.000Z' },
    });
    put.mockResolvedValue({
      meetingId: ID,
      text: 'Follow up in June',
      updatedAt: '2026-04-13T08:00:00.000Z',
    });
    renderApp(<MeetingDetail meetingId={ID} />);

    const field = await screen.findByRole('textbox', { name: 'My notes' });
    expect(screen.getByRole('heading', { name: 'My notes' })).toBeVisible();
    expect(field).toHaveValue('Follow up in May');
    expect(field).not.toHaveAttribute('readonly');

    fireEvent.change(field, { target: { value: 'Follow up in June' } });
    // Saving waits for a pause in typing.
    await waitFor(
      () =>
        expect(put).toHaveBeenCalledWith(`/meetings/${ID}/notes`, {
          text: 'Follow up in June',
          updatedAt: '2026-04-12T19:00:00.000Z',
        }),
      { timeout: 3000 },
    );
  });

  it('keeps the rest of the page when the note cannot be loaded', async () => {
    serve({
      meeting: makeMeeting({ id: ID, title: 'Spring review', status: 'ended' }),
      note: undefined,
    });
    const served = get.getMockImplementation()!;
    get.mockImplementation((url: string) =>
      url === `/meetings/${ID}/notes` ? Promise.reject(new ApiError(500, 'boom')) : served(url),
    );
    renderApp(<MeetingDetail meetingId={ID} />);

    expect(await screen.findByText('Could not load your note.')).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Spring review' })).toBeVisible();
    expect(await screen.findByText('Nobody sent a message in this consultation.')).toBeVisible();
  });

  it('shows the note of a cancelled consultation, but read only', async () => {
    serve({
      meeting: makeMeeting({ id: ID, status: 'cancelled', isHost: true }),
      note: { meetingId: ID, text: 'Never held', updatedAt: '2026-04-12T19:00:00.000Z' },
    });
    renderApp(<MeetingDetail meetingId={ID} />);

    const field = await screen.findByRole('textbox', { name: 'My notes' });
    expect(field).toHaveValue('Never held');
    expect(field).toHaveAttribute('readonly');
  });

  it('offers Edit and Cancel to the host of a consultation that has not started, and Cancelled shows once it is', async () => {
    const meeting = makeMeeting({ id: ID, title: 'Next week', status: 'scheduled', isHost: true });
    serve({ meeting });
    post.mockImplementation(() => {
      // From now on the server reports it cancelled, to the refetch as well.
      const cancelled = { ...meeting, status: 'cancelled' as const };
      serve({ meeting: cancelled });
      return Promise.resolve(cancelled);
    });
    const user = userEvent.setup();
    renderApp(<MeetingDetail meetingId={ID} />);

    expect(await screen.findByRole('button', { name: 'Edit Next week' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Cancel Next week' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel consultation' }));

    expect(await screen.findByText('Cancelled')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Edit / })).toBeNull());
    expect(screen.queryByRole('link', { name: 'Join Next week' })).not.toBeInTheDocument();
  });

  it.each([
    ['an invitee', { isHost: false, status: 'scheduled' as const }],
    ['an ended meeting', { isHost: true, status: 'ended' as const }],
  ])('offers no Edit or Cancel for %s', async (_label, overrides) => {
    serve({ meeting: makeMeeting({ id: ID, title: 'Plain', ...overrides }) });
    renderApp(<MeetingDetail meetingId={ID} />);

    await screen.findByRole('heading', { level: 2, name: 'Plain' });
    expect(screen.queryByRole('button', { name: /^(Edit|Cancel) / })).not.toBeInTheDocument();
  });

  it('lists who was invited and when they came and went, to the host', async () => {
    serve({
      meeting: makeMeeting({
        id: ID,
        status: 'ended',
        isHost: true,
        participants: [
          person({ id: 'p2' }),
          person({ id: 'u3', name: null, email: 'late@example.com', joinedAt: null, leftAt: null }),
        ],
      }),
    });
    renderApp(<MeetingDetail meetingId={ID} />);

    const people = within(await screen.findByRole('region', { name: 'Invited' }));
    const rows = people.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Ana');
    expect(rows[0]).toHaveTextContent(/Joined \d{1,2}:\d{2} [AP]M, left \d{1,2}:\d{2} [AP]M/);
    expect(rows[1]).toHaveTextContent('late@example.com');
    expect(rows[1]).toHaveTextContent('Did not join');
  });

  it('does not list participants to an invitee, who is given only their own entry', async () => {
    serve({
      meeting: makeMeeting({
        id: ID,
        status: 'ended',
        isHost: false,
        participants: [person({ id: 'u1' })],
      }),
    });
    renderApp(<MeetingDetail meetingId={ID} />);

    await screen.findByText('You were invited');
    expect(screen.queryByRole('region', { name: 'Invited' })).not.toBeInTheDocument();
  });

  it('says so when nobody wrote anything', async () => {
    serve({ meeting: makeMeeting({ id: ID, status: 'ended' }), messages: [] });
    renderApp(<MeetingDetail meetingId={ID} />);

    expect(await screen.findByText('Nobody sent a message in this consultation.')).toBeVisible();
  });

  it('shows message text as text, never as HTML', async () => {
    serve({
      meeting: makeMeeting({ id: ID, status: 'ended' }),
      messages: [
        message('a', 'u2', 'Ana', '<img src=x onerror=alert(1)> hi', '2026-04-12T18:31:00Z'),
      ],
    });
    const { container } = renderApp(<MeetingDetail meetingId={ID} />);

    expect(await screen.findByText('<img src=x onerror=alert(1)> hi')).toBeVisible();
    expect(container.querySelector('img')).toBeNull();
  });

  it('retries the chat on its own when it fails to load', async () => {
    const user = userEvent.setup();
    let failing = true;
    get.mockImplementation((url: string) => {
      if (url === `/meetings/${ID}`) {
        return Promise.resolve(makeMeeting({ id: ID, status: 'ended' }));
      }
      if (url === `/meetings/${ID}/notes`) {
        return Promise.resolve({ meetingId: ID, text: '', updatedAt: null });
      }
      return failing
        ? Promise.reject(new ApiError(503, 'busy'))
        : Promise.resolve({
            items: [message('a', 'u2', 'Ana', 'Back now', '2026-04-12T18:31:00Z')],
            nextCursor: null,
          });
    });
    renderApp(<MeetingDetail meetingId={ID} />);

    expect(await screen.findByText('The messages could not be loaded.')).toBeVisible();
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Back now')).toBeVisible();
    // The meeting itself stayed on screen the whole time.
    expect(screen.getByRole('heading', { level: 2 })).toBeVisible();
  });

  it('explains a meeting that is not there or not yours, without asking the API about junk', async () => {
    serve({ meeting: new ApiError(404, 'Not found') });
    const { unmount } = renderApp(<MeetingDetail meetingId={ID} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/was not found/);
    expect(screen.getByRole('link', { name: 'Past consultations' })).toHaveAttribute(
      'href',
      '/history',
    );
    unmount();

    get.mockClear();
    renderApp(<MeetingDetail meetingId="not-an-id" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/was not found/);
    expect(get).not.toHaveBeenCalled();
  });

  it('shows another failure with a way to try again', async () => {
    const user = userEvent.setup();
    get.mockRejectedValueOnce(new ApiError(503, 'The service is busy.'));
    get.mockResolvedValue({ items: [], nextCursor: null });
    renderApp(<MeetingDetail meetingId={ID} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('The service is busy.');
    get.mockImplementation((url: string) =>
      Promise.resolve(
        url === `/meetings/${ID}`
          ? makeMeeting({ id: ID, title: 'Recovered', status: 'ended' })
          : { items: [], nextCursor: null },
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Recovered' })).toBeVisible();
  });

  it('offers to join a meeting that has not finished', async () => {
    serve({ meeting: makeMeeting({ id: ID, title: 'Still going', status: 'live' }) });
    renderApp(<MeetingDetail meetingId={ID} />);

    expect(await screen.findByRole('link', { name: 'Join Still going' })).toHaveAttribute(
      'href',
      '/join/k3mq-x7dp-2wzn-hb4a',
    );
  });

  it('offers no way in to a meeting that is over', async () => {
    serve({ meeting: makeMeeting({ id: ID, status: 'ended' }) });
    renderApp(<MeetingDetail meetingId={ID} />);

    await screen.findByText('Ended');
    expect(screen.queryByRole('link', { name: /^Join/ })).not.toBeInTheDocument();
  });
});
