import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toLocalInput } from '@/features/meetings';
import { host, makeMeeting, renderApp } from '@/testing/app-render';
import { ScheduleScreen } from './ScheduleScreen';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, post } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

// Wednesday 10 March 2027, 10:00 UTC. Only Date is faked, so the user-event timers still run.
const NOW = new Date('2027-03-10T10:00:00Z');
const empty = { items: [], nextCursor: null };
const page = (...items: ReturnType<typeof makeMeeting>[]) => ({ items, nextCursor: null });

/** The query of the nth list request. */
const request = (n = 0) =>
  new URLSearchParams(String((get.mock.calls[n] as [string])[0]).split('?')[1]);

const day = (label: string, suffix = '') =>
  screen.getByRole('button', { name: new RegExp(`^${label}${suffix}`) });

describe('ScheduleScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    get.mockReset().mockResolvedValue(empty);
    post.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the month around today, Monday first, and asks for exactly those days', async () => {
    renderApp(<ScheduleScreen />);

    expect(await screen.findByRole('heading', { level: 3, name: 'March 2027' })).toBeVisible();
    expect(
      screen.getAllByRole('columnheader').map((header) => header.getAttribute('aria-label')),
    ).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    expect(screen.getAllByRole('gridcell')).toHaveLength(35);
    expect(request().get('from')).toBe('2027-03-01T00:00:00.000Z');
    expect(request().get('to')).toBe('2027-04-05T00:00:00.000Z');
    expect(request().get('limit')).toBe('50');
  });

  it('marks today, and only today', async () => {
    renderApp(<ScheduleScreen />);
    await screen.findByText('No consultations this month.', { exact: false });

    const current = document.querySelectorAll('[aria-current="date"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName('Wednesday 10 March 2027, today');
  });

  it('shows each consultation on its day, in the person’s time zone, and links to it', async () => {
    // 20:00 UTC on 12 March is 01:30 on the 13th in India.
    get.mockResolvedValue(
      page(
        makeMeeting({ id: 'late', title: 'Evening review', scheduledAt: '2027-03-12T20:00:00Z' }),
        makeMeeting({ id: 'morning', title: 'Morning check', scheduledAt: '2027-03-12T04:00:00Z' }),
      ),
    );
    renderApp(<ScheduleScreen />, { user: { ...host, timezone: 'Asia/Kolkata' } });

    const evening = await screen.findByRole('link', { name: /Evening review/ });
    const morning = screen.getByRole('link', { name: /Morning check/ });

    expect(evening).toHaveAttribute('href', '/history/late');
    expect(evening).toHaveTextContent('1:30 AM');
    expect(morning).toHaveTextContent('9:30 AM');
    const cellOf = (el: HTMLElement) => el.closest('[role="gridcell"]') as HTMLElement;
    expect(within(cellOf(morning)).getByRole('button')).toHaveAccessibleName(
      'Friday 12 March 2027, 1 consultation',
    );
    expect(within(cellOf(evening)).getByRole('button')).toHaveAccessibleName(
      'Saturday 13 March 2027, 1 consultation',
    );
    expect(screen.getByText('Times are shown in Asia/Kolkata.')).toBeVisible();
  });

  it('does not show a cancelled consultation', async () => {
    get.mockResolvedValue(
      page(
        makeMeeting({
          title: 'Called off',
          scheduledAt: '2027-03-12T09:00:00Z',
          status: 'cancelled',
        }),
      ),
    );
    renderApp(<ScheduleScreen />);

    await screen.findByText(/No consultations this month/);
    expect(screen.queryByRole('link', { name: /Called off/ })).not.toBeInTheDocument();
  });

  it('follows the API pages to get the whole range', async () => {
    get
      .mockResolvedValueOnce({
        items: [makeMeeting({ title: 'First page', scheduledAt: '2027-03-02T09:00:00Z' })],
        nextCursor: 'next-page',
      })
      .mockResolvedValueOnce(
        page(makeMeeting({ title: 'Second page', scheduledAt: '2027-03-20T09:00:00Z' })),
      );
    renderApp(<ScheduleScreen />);

    expect(await screen.findByRole('link', { name: /Second page/ })).toBeVisible();
    expect(screen.getByRole('link', { name: /First page/ })).toBeVisible();
    expect(request(1).get('cursor')).toBe('next-page');
  });

  it('starts the Schedule dialog on the day that was clicked', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp(<ScheduleScreen />);
    await screen.findByText(/No consultations this month/);

    await user.click(day('Friday 12 March 2027'));

    const dialog = await screen.findByRole('dialog', { name: 'New consultation' });
    expect(within(dialog).getByLabelText('Date and time')).toHaveValue(
      toLocalInput(new Date('2027-03-12T09:00:00Z')),
    );
  });

  it('starts on the next whole hour when today is clicked', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp(<ScheduleScreen />);
    await screen.findByText(/No consultations this month/);

    await user.click(day('Wednesday 10 March 2027'));

    const dialog = await screen.findByRole('dialog', { name: 'New consultation' });
    expect(within(dialog).getByLabelText('Date and time')).toHaveValue(
      toLocalInput(new Date('2027-03-10T11:00:00Z')),
    );
  });

  it('says so, and opens nothing, when a day has passed', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp(<ScheduleScreen />);
    await screen.findByText(/No consultations this month/);

    await user.click(day('Friday 5 March 2027'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('That day has passed');
  });

  it('opens the dialog from the header button with no time chosen', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp(<ScheduleScreen />);
    await screen.findByText(/No consultations this month/);

    await user.click(screen.getByRole('button', { name: 'Schedule consultation' }));

    const dialog = await screen.findByRole('dialog', { name: 'New consultation' });
    expect(within(dialog).getByLabelText('Date and time')).toHaveValue('');
  });

  it('lets a participant look but not schedule', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp(<ScheduleScreen />, { user: { ...host, role: 'participant' } });
    await screen.findByText(/No consultations this month/);

    expect(screen.queryByRole('button', { name: 'Schedule consultation' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).not.toHaveTextContent('Choose a day');
    await user.click(day('Friday 12 March 2027'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('navigation', () => {
    it('goes to the next and previous month and back to today', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp(<ScheduleScreen />);
      await screen.findByText(/No consultations this month/);

      await user.click(screen.getByRole('button', { name: 'Next month' }));
      expect(await screen.findByRole('heading', { level: 3, name: 'April 2027' })).toBeVisible();
      await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
      expect(request(1).get('from')).toBe('2027-03-29T00:00:00.000Z');

      await user.click(screen.getByRole('button', { name: 'Previous month' }));
      await user.click(screen.getByRole('button', { name: 'Previous month' }));
      expect(screen.getByRole('heading', { level: 3, name: 'February 2027' })).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Today' }));
      expect(screen.getByRole('heading', { level: 3, name: 'March 2027' })).toBeVisible();
    });

    it('switches to a week, and pages by weeks', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp(<ScheduleScreen />);
      await screen.findByText(/No consultations this month/);

      await user.click(screen.getByRole('button', { name: 'Week' }));

      expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      expect(screen.getByRole('heading', { level: 3, name: '8 to 14 March 2027' })).toBeVisible();
      expect(screen.getAllByRole('gridcell')).toHaveLength(7);
      await user.click(screen.getByRole('button', { name: 'Next week' }));
      expect(screen.getByRole('heading', { level: 3, name: '15 to 21 March 2027' })).toBeVisible();
    });

    it('moves from "more" to the week that holds the whole day', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      get.mockResolvedValue(
        page(
          ...[9, 10, 11, 12, 13].map((hour) =>
            makeMeeting({
              title: `At ${hour}`,
              scheduledAt: `2027-03-12T${String(hour).padStart(2, '0')}:00:00Z`,
            }),
          ),
        ),
      );
      renderApp(<ScheduleScreen />);

      expect(await screen.findAllByRole('link')).toHaveLength(3);
      await user.click(screen.getByRole('button', { name: '2 more' }));

      expect(screen.getByRole('heading', { level: 3, name: '8 to 14 March 2027' })).toBeVisible();
      expect(screen.getAllByRole('link')).toHaveLength(5);
    });
  });

  describe('keyboard', () => {
    it('puts one day in the tab order, and moves it with the arrow keys', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp(<ScheduleScreen />);
      await screen.findByText(/No consultations this month/);

      const stops = screen
        .getAllByRole('button')
        .filter((button) => button.hasAttribute('data-day') && button.tabIndex === 0);
      expect(stops).toHaveLength(1);
      expect(stops[0]).toHaveAccessibleName('Wednesday 10 March 2027, today');

      stops[0]!.focus();
      await user.keyboard('{ArrowRight}');
      expect(day('Thursday 11 March 2027')).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(day('Thursday 18 March 2027')).toHaveFocus();
      await user.keyboard('{ArrowLeft}{ArrowUp}');
      expect(day('Wednesday 10 March 2027')).toHaveFocus();
      await user.keyboard('{End}');
      expect(day('Sunday 14 March 2027')).toHaveFocus();
      await user.keyboard('{Home}');
      expect(day('Monday 8 March 2027')).toHaveFocus();
    });

    it('changes the month when an arrow runs off the edge, and keeps focus on the day', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp(<ScheduleScreen />);
      await screen.findByText(/No consultations this month/);

      day('Sunday 28 March 2027').focus();
      await user.keyboard('{ArrowDown}');

      expect(await screen.findByRole('heading', { level: 3, name: 'April 2027' })).toBeVisible();
      expect(day('Sunday 4 April 2027')).toHaveFocus();
    });

    it('pages with Page Up and Page Down', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp(<ScheduleScreen />);
      await screen.findByText(/No consultations this month/);

      day('Wednesday 10 March 2027').focus();
      await user.keyboard('{PageDown}');
      expect(await screen.findByRole('heading', { level: 3, name: 'April 2027' })).toBeVisible();
      expect(day('Saturday 10 April 2027')).toHaveFocus();
      await user.keyboard('{PageUp}{PageUp}');
      expect(await screen.findByRole('heading', { level: 3, name: 'February 2027' })).toBeVisible();
    });

    it('opens the dialog with Enter on a day', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp(<ScheduleScreen />);
      await screen.findByText(/No consultations this month/);

      day('Friday 12 March 2027').focus();
      await user.keyboard('{Enter}');

      expect(await screen.findByRole('dialog', { name: 'New consultation' })).toBeVisible();
    });

    it('returns focus to the day when the dialog is closed', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp(<ScheduleScreen />);
      await screen.findByText(/No consultations this month/);

      await user.click(day('Friday 12 March 2027'));
      await screen.findByRole('dialog', { name: 'New consultation' });
      await user.keyboard('{Escape}');

      await waitFor(() => expect(day('Friday 12 March 2027')).toHaveFocus());
    });
  });

  describe('states', () => {
    it('shows a loading message, then the empty message', async () => {
      get.mockReturnValue(new Promise(() => undefined));
      const { unmount } = renderApp(<ScheduleScreen />);
      expect(screen.getByRole('status')).toHaveTextContent('Loading your consultations');
      unmount();

      get.mockResolvedValue(empty);
      renderApp(<ScheduleScreen />);
      expect(await screen.findByText(/No consultations this month\. Choose a day/)).toBeVisible();
    });

    it('shows an error with a way to try again', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      get
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue(
          page(makeMeeting({ title: 'Back again', scheduledAt: '2027-03-12T09:00:00Z' })),
        );
      renderApp(<ScheduleScreen />);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'We could not load your consultations',
      );
      await user.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByRole('link', { name: /Back again/ })).toBeVisible();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
