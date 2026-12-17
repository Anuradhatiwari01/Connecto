import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { makeMeeting, renderApp } from '@/testing/app-render';
import { HistoryScreen } from './HistoryScreen';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, post: vi.fn() } }));

const joined = (role: 'host' | 'participant', name: string) => ({
  id: name,
  email: `${name.toLowerCase()}@example.com`,
  role,
  name,
  joinedAt: '2026-04-12T18:30:00.000Z',
  leftAt: '2026-04-12T19:15:00.000Z',
});

describe('HistoryScreen', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it('asks the API for past meetings, 20 at a time', async () => {
    get.mockResolvedValue({ items: [], nextCursor: null });
    renderApp(<HistoryScreen />);

    await screen.findByText(/No past consultations yet/);
    expect(get).toHaveBeenCalledWith(
      '/meetings?when=past&limit=20',
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('says it is loading, politely', () => {
    get.mockReturnValue(new Promise(() => {}));
    renderApp(<HistoryScreen />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading your past consultations...');
    expect(status).toHaveAttribute('aria-busy', 'true');
  });

  it('lists each meeting with its date, duration, participants and a link to its page', async () => {
    get.mockResolvedValue({
      items: [
        makeMeeting({
          id: 'm-a',
          title: 'Spring review',
          status: 'ended',
          isHost: true,
          startedAt: '2026-04-12T10:30:00.000Z',
          endedAt: '2026-04-12T11:35:00.000Z',
          durationSeconds: 3900,
          participants: [joined('participant', 'Ana'), joined('participant', 'Ben')],
        }),
        makeMeeting({
          id: 'm-b',
          title: 'Invited one',
          status: 'cancelled',
          isHost: false,
          startedAt: null,
          scheduledAt: '2026-03-01T09:00:00.000Z',
        }),
      ],
      nextCursor: null,
    });
    renderApp(<HistoryScreen />);

    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);

    const first = within(items[0]!);
    expect(first.getByRole('heading', { level: 3, name: 'Spring review' })).toBeVisible();
    expect(first.getByRole('link', { name: 'Spring review' })).toHaveAttribute(
      'href',
      '/history/m-a',
    );
    expect(first.getByText(/12 April \d{1,2}:\d{2} [AP]M/)).toBeVisible();
    expect(first.getByText('1 h 5 min')).toBeVisible();
    expect(first.getByText('Ana and Ben')).toBeVisible();
    expect(first.getByText('Ended')).toBeVisible();
    expect(first.getByText('You hosted')).toBeVisible();

    const second = within(items[1]!);
    expect(second.getByText('Cancelled')).toBeVisible();
    expect(second.getByText('You were invited')).toBeVisible();
    // An invitee is not shown the other people, and a meeting with no duration shows none.
    expect(second.queryByText(/Participants/)).not.toBeInTheDocument();
    expect(second.queryByText(/Duration/)).not.toBeInTheDocument();
  });

  it('gives screen readers the label that the icons stand for', async () => {
    get.mockResolvedValue({
      items: [
        makeMeeting({
          status: 'ended',
          durationSeconds: 600,
          participants: [joined('participant', 'Alice')],
        }),
      ],
      nextCursor: null,
    });
    renderApp(<HistoryScreen />);

    const item = within(await screen.findByRole('listitem'));
    expect(item.getByText('Duration:')).toHaveClass('sr-only');
    expect(item.getByText('Participants:')).toHaveClass('sr-only');
  });

  it('shows an empty state', async () => {
    get.mockResolvedValue({ items: [], nextCursor: null });
    renderApp(<HistoryScreen />);

    expect(await screen.findByText(/No past consultations yet/)).toBeVisible();
  });

  it('shows the error with a way to try again', async () => {
    get.mockRejectedValueOnce(new ApiError(503, 'The service is busy.'));
    get.mockResolvedValueOnce({ items: [makeMeeting({ title: 'Back again' })], nextCursor: null });
    const user = userEvent.setup();
    renderApp(<HistoryScreen />);

    expect(await screen.findByRole('alert')).toHaveTextContent('The service is busy.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('link', { name: 'Back again' })).toBeVisible();
  });

  it('loads the next page on request, using the cursor', async () => {
    get.mockResolvedValueOnce({ items: [makeMeeting({ title: 'First page' })], nextCursor: 'c1' });
    get.mockResolvedValueOnce({ items: [makeMeeting({ title: 'Second page' })], nextCursor: null });
    const user = userEvent.setup();
    renderApp(<HistoryScreen />);

    await screen.findByRole('link', { name: 'First page' });
    await user.click(screen.getByRole('button', { name: 'Show more' }));

    expect(await screen.findByRole('link', { name: 'Second page' })).toBeVisible();
    expect(get).toHaveBeenLastCalledWith(
      '/meetings?when=past&limit=20&cursor=c1',
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });
});
