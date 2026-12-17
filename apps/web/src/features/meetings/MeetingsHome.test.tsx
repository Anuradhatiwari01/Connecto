import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { host, makeMeeting, renderApp } from '@/testing/app-render';
import { messageForCreateMeetingError } from './CreateMeetingDialog';
import { MeetingsHome } from './MeetingsHome';
import { UPCOMING_KEY } from './use-meetings';

const { get, post, push } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, post } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const empty = { items: [], nextCursor: null };

/** A datetime-local value 30 days from now, in the test's own time zone. */
function inThirtyDays(): { local: string; iso: string } {
  const date = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  date.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return { local, iso: date.toISOString() };
}

describe('MeetingsHome', () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue(empty);
    post.mockReset();
    push.mockReset();
  });

  it('links to the past consultations', async () => {
    renderApp(<MeetingsHome />);

    expect(screen.getByRole('link', { name: 'Past consultations' })).toHaveAttribute(
      'href',
      '/history',
    );
    await screen.findByText(/No upcoming consultations/);
  });

  it('shows the join form, the list and the start buttons to a host', async () => {
    renderApp(<MeetingsHome />);

    expect(screen.getByLabelText('Join with a code or link')).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Upcoming consultations' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Start now' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Schedule' })).toBeVisible();
    await screen.findByText(/No upcoming consultations/);
  });

  it('hides the create buttons from a participant, who can still join', async () => {
    renderApp(<MeetingsHome />, { user: { ...host, role: 'participant' } });

    await screen.findByText(/When someone invites you/);
    expect(screen.queryByRole('button', { name: 'Start now' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Schedule' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Join with a code or link')).toBeVisible();
  });

  it('starts an instant consultation with a title from the name, then offers the link and Join now', async () => {
    const created = makeMeeting({ title: "Alice's Video Consultation", scheduledAt: null });
    post.mockResolvedValue(created);
    const user = userEvent.setup();
    const { client } = renderApp(<MeetingsHome />);
    await screen.findByText(/No upcoming/);
    const invalidate = vi.spyOn(client, 'invalidateQueries');

    await user.click(screen.getByRole('button', { name: 'Start now' }));
    const dialog = await screen.findByRole('dialog', { name: 'New consultation' });
    expect(within(dialog).getByLabelText('Title')).toHaveValue("Alice's Video Consultation");
    expect(within(dialog).getByRole('radio', { name: 'Start now' })).toBeChecked();
    expect(within(dialog).queryByLabelText('Date and time')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Start consultation' }));

    expect(post).toHaveBeenCalledWith('/meetings', { title: "Alice's Video Consultation" });
    const ready = await screen.findByRole('dialog', { name: 'Your consultation is ready' });
    expect(within(ready).getByText(created.joinUrl)).toBeVisible();
    expect(within(ready).getByRole('link', { name: 'Join now' })).toHaveAttribute(
      'href',
      `/join/${created.joinCode}`,
    );
    expect(within(ready).getByRole('button', { name: /Copy join link/ })).toBeVisible();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['meetings'] });
    expect(UPCOMING_KEY.slice(0, 1)).toEqual(['meetings']);
  });

  it('schedules for later with a time and invitees, and confirms the time', async () => {
    const when = inThirtyDays();
    const created = makeMeeting({ title: 'Check-in', scheduledAt: '2999-04-12T12:00:00.000Z' });
    post.mockResolvedValue(created);
    const user = userEvent.setup();
    renderApp(<MeetingsHome />);
    await screen.findByText(/No upcoming/);

    await user.click(screen.getByRole('button', { name: 'Schedule' }));
    const dialog = await screen.findByRole('dialog', { name: 'New consultation' });
    expect(within(dialog).getByRole('radio', { name: 'Schedule for later' })).toBeChecked();

    const title = within(dialog).getByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Check-in');
    await user.type(within(dialog).getByLabelText('Date and time'), when.local);
    await user.type(
      within(dialog).getByLabelText(/Invitees/),
      'Steve@Example.com, maria@example.com',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Schedule consultation' }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const [path, body] = post.mock.calls[0]!;
    expect(path).toBe('/meetings');
    expect(body).toEqual({
      title: 'Check-in',
      scheduledAt: when.iso,
      invitees: ['steve@example.com', 'maria@example.com'],
    });

    const done = await screen.findByRole('dialog', { name: 'Consultation scheduled' });
    expect(done).toHaveTextContent(/Check-in on 12 April 2999/);
    expect(within(done).queryByRole('link', { name: 'Join now' })).not.toBeInTheDocument();
    await user.click(within(done).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('explains a bad form without calling the API', async () => {
    const user = userEvent.setup();
    renderApp(<MeetingsHome />);
    await screen.findByText(/No upcoming/);

    await user.click(screen.getByRole('button', { name: 'Schedule' }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Title'));
    await user.type(within(dialog).getByLabelText(/Invitees/), 'not-an-email');
    await user.click(within(dialog).getByRole('button', { name: 'Schedule consultation' }));

    expect(await within(dialog).findByText('Enter a title.')).toBeVisible();
    expect(within(dialog).getByText('Choose a date and time.')).toBeVisible();
    expect(within(dialog).getByText('not-an-email is not a valid email address.')).toBeVisible();
    expect(within(dialog).getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
    expect(post).not.toHaveBeenCalled();
  });

  it('asks for a waiting room only when the host switches it on', async () => {
    post.mockResolvedValue(makeMeeting({ waitingRoomEnabled: true }));
    const user = userEvent.setup();
    renderApp(<MeetingsHome />);
    await screen.findByText(/No upcoming/);

    await user.click(screen.getByRole('button', { name: 'Start now' }));
    const dialog = await screen.findByRole('dialog', { name: 'New consultation' });
    const toggle = within(dialog).getByRole('checkbox', { name: /Use a waiting room/ });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    await user.click(within(dialog).getByRole('button', { name: 'Start consultation' }));

    expect(post).toHaveBeenCalledWith('/meetings', {
      title: "Alice's Video Consultation",
      waitingRoomEnabled: true,
    });
  });

  it('shows what the API says is wrong and keeps the form filled in', async () => {
    post.mockRejectedValue(new ApiError(403, 'raw'));
    const user = userEvent.setup();
    renderApp(<MeetingsHome />);
    await screen.findByText(/No upcoming/);

    await user.click(screen.getByRole('button', { name: 'Start now' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Start consultation' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(/Only hosts can start/);
    expect(alert).not.toHaveTextContent('raw');
    expect(within(dialog).getByLabelText('Title')).toHaveValue("Alice's Video Consultation");
    expect(within(dialog).getByRole('button', { name: 'Start consultation' })).toBeEnabled();
  });

  it('disables the button while the request is in flight', async () => {
    post.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderApp(<MeetingsHome />);
    await screen.findByText(/No upcoming/);

    await user.click(screen.getByRole('button', { name: 'Start now' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Start consultation' }));

    expect(await within(dialog).findByRole('button', { name: 'Creating...' })).toBeDisabled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape and returns focus to the button that opened it, with a fresh form next time', async () => {
    const user = userEvent.setup();
    renderApp(<MeetingsHome />);
    await screen.findByText(/No upcoming/);
    const open = screen.getByRole('button', { name: 'Start now' });

    await user.click(open);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Invitees/), 'typed@example.com');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Radix hands focus back on a timer.
    await waitFor(() => expect(open).toHaveFocus());

    await user.click(open);
    expect(within(await screen.findByRole('dialog')).getByLabelText(/Invitees/)).toHaveValue('');
  });

  it('returns focus to "Start now" when the empty-state button that opened the dialog is gone', async () => {
    const created = makeMeeting({ title: 'First one', scheduledAt: null });
    post.mockResolvedValue(created);
    const user = userEvent.setup();
    renderApp(<MeetingsHome />);

    await user.click(await screen.findByRole('button', { name: 'Start a consultation' }));
    const dialog = await screen.findByRole('dialog');
    // After creating, the list refetches and now has a meeting, so the empty state goes away.
    get.mockResolvedValue({ items: [created], nextCursor: null });
    await user.click(within(dialog).getByRole('button', { name: 'Start consultation' }));
    const done = await screen.findByRole('dialog', { name: 'Your consultation is ready' });
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Start a consultation' }),
      ).not.toBeInTheDocument(),
    );
    await user.click(within(done).getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Start now' })).toHaveFocus());
  });
});

describe('messageForCreateMeetingError', () => {
  it('passes on connection and validation messages and hides the rest', () => {
    expect(messageForCreateMeetingError(new ApiError(0, 'Could not reach the server.'))).toBe(
      'Could not reach the server.',
    );
    expect(
      messageForCreateMeetingError(new ApiError(400, 'scheduledAt cannot be in the past')),
    ).toBe('scheduledAt cannot be in the past');
    expect(messageForCreateMeetingError(new ApiError(429, 'Too Many Requests'))).toMatch(
      /wait a minute/i,
    );
    expect(messageForCreateMeetingError(new ApiError(500, 'stack'))).toBe(
      'Something went wrong. Try again.',
    );
    expect(messageForCreateMeetingError(new Error('x'))).toBe('Something went wrong. Try again.');
  });
});
