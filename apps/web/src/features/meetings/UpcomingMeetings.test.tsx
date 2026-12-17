import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { makeMeeting, renderApp } from '@/testing/app-render';
import { UpcomingMeetings } from './UpcomingMeetings';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, post, patch: vi.fn() } }));

describe('UpcomingMeetings', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it('asks the API for upcoming meetings, 20 at a time', async () => {
    get.mockResolvedValue({ items: [], nextCursor: null });
    renderApp(<UpcomingMeetings canCreate onStart={vi.fn()} />);

    await screen.findByText(/No upcoming consultations/);
    expect(get).toHaveBeenCalledWith(
      '/meetings?when=upcoming&limit=20',
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('says it is loading, politely, with placeholders that are hidden from screen readers', () => {
    get.mockReturnValue(new Promise(() => {}));
    renderApp(<UpcomingMeetings canCreate onStart={vi.fn()} />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading your consultations...');
    expect(status).toHaveAttribute('aria-busy', 'true');
  });

  it('lists each meeting with its title, time, role and actions', async () => {
    get.mockResolvedValue({
      items: [
        makeMeeting({ title: 'Morning check-in', scheduledAt: '2999-04-12T12:00:00.000Z' }),
        makeMeeting({ title: 'Instant one', scheduledAt: null, status: 'live', isHost: false }),
      ],
      nextCursor: null,
    });
    renderApp(<UpcomingMeetings canCreate onStart={vi.fn()} />);

    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);

    const first = within(items[0]!);
    expect(first.getByRole('heading', { level: 3, name: 'Morning check-in' })).toBeVisible();
    expect(first.getByText(/12 April 2999 \d{1,2}:\d{2} [AP]M/)).toBeVisible();
    expect(first.getByText('You are hosting')).toBeVisible();
    expect(first.queryByText('Live now')).not.toBeInTheDocument();
    expect(first.getByRole('link', { name: 'Join Morning check-in' })).toHaveAttribute(
      'href',
      '/join/k3mq-x7dp-2wzn-hb4a',
    );
    expect(
      first.getByRole('button', { name: 'Copy join link for Morning check-in' }),
    ).toBeVisible();

    const second = within(items[1]!);
    expect(second.getByText('Instant consultation')).toBeVisible();
    expect(second.getByText('Live now')).toBeVisible();
    expect(second.getByText('You are invited')).toBeVisible();
  });

  it('offers Edit and Cancel on a meeting you host, not on one you are invited to or that is live', async () => {
    get.mockResolvedValue({
      items: [
        makeMeeting({ title: 'Mine' }),
        makeMeeting({ title: 'Theirs', isHost: false }),
        makeMeeting({ title: 'Running', status: 'live' }),
      ],
      nextCursor: null,
    });
    renderApp(<UpcomingMeetings canCreate onStart={vi.fn()} />);

    const [mine, theirs, running] = await screen.findAllByRole('listitem');
    expect(within(mine!).getByRole('button', { name: 'Edit Mine' })).toBeVisible();
    expect(within(mine!).getByRole('button', { name: 'Cancel Mine' })).toBeVisible();
    expect(within(theirs!).queryByRole('button', { name: /^(Edit|Cancel) / })).toBeNull();
    expect(within(running!).queryByRole('button', { name: /^(Edit|Cancel) / })).toBeNull();
  });

  it('drops a cancelled meeting from the list without a reload', async () => {
    const mine = makeMeeting({ title: 'Mine' });
    get.mockResolvedValueOnce({ items: [mine, makeMeeting({ title: 'Other' })], nextCursor: null });
    get.mockResolvedValue({ items: [makeMeeting({ title: 'Other' })], nextCursor: null });
    post.mockResolvedValue({ ...mine, status: 'cancelled' });
    const user = userEvent.setup();
    renderApp(<UpcomingMeetings canCreate onStart={vi.fn()} />);

    await user.click(await screen.findByRole('button', { name: 'Cancel Mine' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel consultation' }));

    await waitFor(() => expect(screen.queryByText('Mine')).not.toBeInTheDocument());
    expect(screen.getByText('Other')).toBeVisible();
  });

  it('shows an empty state with a way to start, for someone who can create', async () => {
    get.mockResolvedValue({ items: [], nextCursor: null });
    const onStart = vi.fn();
    const user = userEvent.setup();
    renderApp(<UpcomingMeetings canCreate onStart={onStart} />);

    await screen.findByText(/Start one now or schedule one for later/);
    await user.click(screen.getByRole('button', { name: 'Start a consultation' }));

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('shows an empty state without a start button for a participant', async () => {
    get.mockResolvedValue({ items: [], nextCursor: null });
    renderApp(<UpcomingMeetings canCreate={false} onStart={vi.fn()} />);

    expect(await screen.findByText(/When someone invites you/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Start a consultation' })).not.toBeInTheDocument();
  });

  it('shows the error and recovers on Try again', async () => {
    get.mockRejectedValueOnce(new ApiError(503, 'The service is unavailable.'));
    get.mockResolvedValueOnce({ items: [makeMeeting({ title: 'Back again' })], nextCursor: null });
    const user = userEvent.setup();
    renderApp(<UpcomingMeetings canCreate onStart={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('The service is unavailable.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Back again')).toBeVisible();
  });

  it('uses a generic message for an unexpected error', async () => {
    get.mockRejectedValue(new Error('internal detail'));
    renderApp(<UpcomingMeetings canCreate onStart={vi.fn()} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Try again.');
    expect(alert).not.toHaveTextContent('internal detail');
  });

  it('loads the next page with the cursor when asked', async () => {
    get.mockResolvedValueOnce({
      items: [makeMeeting({ title: 'Page one' })],
      nextCursor: 'abc/+=',
    });
    get.mockResolvedValueOnce({ items: [makeMeeting({ title: 'Page two' })], nextCursor: null });
    const user = userEvent.setup();
    renderApp(<UpcomingMeetings canCreate onStart={vi.fn()} />);

    await screen.findByText('Page one');
    await user.click(screen.getByRole('button', { name: 'Show more' }));

    expect(await screen.findByText('Page two')).toBeVisible();
    expect(screen.getByText('Page one')).toBeVisible();
    expect(get.mock.calls[1]![0]).toBe('/meetings?when=upcoming&limit=20&cursor=abc%2F%2B%3D');
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });
});
