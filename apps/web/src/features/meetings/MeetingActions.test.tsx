import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { makeMeeting, renderApp } from '@/testing/app-render';
import { MeetingActions } from './MeetingActions';
import { meetingDetailKey } from './use-meetings';

const { patch, post } = vi.hoisted(() => ({ patch: vi.fn(), post: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get: vi.fn(), post, patch } }));

const guests = [
  {
    id: 'p0',
    email: 'alice@example.com',
    role: 'host' as const,
    name: 'Alice',
    joinedAt: null,
    leftAt: null,
  },
  {
    id: 'p1',
    email: 'ben@example.com',
    role: 'participant' as const,
    name: null,
    joinedAt: null,
    leftAt: null,
  },
];

describe('MeetingActions', () => {
  beforeEach(() => {
    patch.mockReset();
    post.mockReset();
  });

  describe('who sees the buttons', () => {
    it('shows Edit and Cancel to the host of a scheduled meeting', () => {
      const meeting = makeMeeting({ title: 'Check-in' });
      renderApp(<MeetingActions meeting={meeting} />);

      expect(screen.getByRole('button', { name: 'Edit Check-in' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'Cancel Check-in' })).toBeVisible();
    });

    it.each([
      ['an invitee', { isHost: false }],
      ['a live meeting', { status: 'live' as const }],
      ['an ended meeting', { status: 'ended' as const }],
      ['a cancelled meeting', { status: 'cancelled' as const }],
    ])('shows nothing for %s', (_label, overrides) => {
      renderApp(<MeetingActions meeting={makeMeeting(overrides)} />);

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('edit', () => {
    it('opens the form filled in with the meeting, without the host as an invitee', async () => {
      const user = userEvent.setup();
      renderApp(
        <MeetingActions meeting={makeMeeting({ title: 'Check-in', participants: guests })} />,
      );

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));

      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      expect(within(dialog).getByLabelText('Title')).toHaveValue('Check-in');
      expect(within(dialog).getByLabelText('Invitees (optional)')).toHaveValue('ben@example.com');
      // 2999-04-12T12:00Z, shown in the test's own time zone.
      expect((within(dialog).getByLabelText('Date and time') as HTMLInputElement).value).toMatch(
        /^2999-04-1[123]T\d{2}:\d{2}$/,
      );
    });

    it('shows the waiting room switch as the meeting has it, and sends a change to it alone', async () => {
      patch.mockResolvedValue(makeMeeting({ title: 'Check-in', waitingRoomEnabled: true }));
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Check-in', participants: guests })} />);
      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });

      const toggle = within(dialog).getByRole('checkbox', { name: /Use a waiting room/ });
      expect(toggle).not.toBeChecked();
      await user.click(toggle);
      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      expect(patch).toHaveBeenCalledWith(
        expect.stringMatching(/^\/meetings\//),
        { waitingRoomEnabled: true },
      );
    });

    it('sends only what changed, puts the answer in the detail cache, then closes', async () => {
      const meeting = makeMeeting({ title: 'Check-in', participants: guests });
      const saved = { ...meeting, title: 'Renamed' };
      patch.mockResolvedValue(saved);
      const user = userEvent.setup();
      const { client } = renderApp(<MeetingActions meeting={meeting} />);
      const invalidate = vi.spyOn(client, 'invalidateQueries');

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      await user.clear(within(dialog).getByLabelText('Title'));
      await user.type(within(dialog).getByLabelText('Title'), 'Renamed');
      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      expect(patch).toHaveBeenCalledExactlyOnceWith(`/meetings/${meeting.id}`, {
        title: 'Renamed',
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(client.getQueryData(meetingDetailKey(meeting.id))).toEqual(saved);
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['meetings'] });
      // Focus goes back to the button that opened it.
      expect(screen.getByRole('button', { name: 'Edit Check-in' })).toHaveFocus();
    });

    it('sends the full invitee list when it changes', async () => {
      const meeting = makeMeeting({ title: 'Check-in', participants: guests });
      patch.mockResolvedValue(meeting);
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={meeting} />);

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      await user.type(within(dialog).getByLabelText('Invitees (optional)'), ', Cara@example.com');
      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      expect(patch).toHaveBeenCalledExactlyOnceWith(`/meetings/${meeting.id}`, {
        invitees: ['ben@example.com', 'cara@example.com'],
      });
    });

    it('closes without a request when nothing changed', async () => {
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Check-in' })} />);

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(patch).not.toHaveBeenCalled();
    });

    it('lets the host save a title change on a meeting whose time has just passed', async () => {
      const started = new Date(Date.now() - 5 * 60_000).toISOString();
      const meeting = makeMeeting({ title: 'Check-in', scheduledAt: started });
      patch.mockResolvedValue(meeting);
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={meeting} />);

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      await user.type(within(dialog).getByLabelText('Title'), ' two');
      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      expect(patch).toHaveBeenCalledExactlyOnceWith(`/meetings/${meeting.id}`, {
        title: 'Check-in two',
      });
    });

    it('does not let a new time in the past through', async () => {
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Check-in' })} />);

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      await user.clear(within(dialog).getByLabelText('Date and time'));
      await user.type(within(dialog).getByLabelText('Date and time'), '2020-01-01T10:00');
      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      expect(await within(dialog).findByText('Choose a time in the future.')).toBeVisible();
      expect(patch).not.toHaveBeenCalled();
    });

    it('hides the time for an instant meeting, which cannot be given one', async () => {
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Now', scheduledAt: null })} />);

      await user.click(screen.getByRole('button', { name: 'Edit Now' }));

      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      expect(within(dialog).queryByLabelText('Date and time')).not.toBeInTheDocument();
    });

    it('says why when the meeting has started, and keeps the dialog open', async () => {
      patch.mockRejectedValue(new ApiError(409, 'The meeting is in progress'));
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Check-in' })} />);

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      await user.type(within(dialog).getByLabelText('Title'), ' two');
      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'The meeting is in progress. Your changes were not saved.',
      );
      expect(dialog).toBeVisible();
    });

    it('explains an invitee who cannot be removed', async () => {
      patch.mockRejectedValue(new ApiError(409, 'An invitee who is in the room cannot be removed'));
      const user = userEvent.setup();
      renderApp(
        <MeetingActions meeting={makeMeeting({ title: 'Check-in', participants: guests })} />,
      );

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      await user.clear(within(dialog).getByLabelText('Invitees (optional)'));
      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'An invitee who is in the room cannot be removed.',
      );
    });

    it('discards changes on request, without a request', async () => {
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Check-in' })} />);

      await user.click(screen.getByRole('button', { name: 'Edit Check-in' }));
      const dialog = await screen.findByRole('dialog', { name: 'Edit consultation' });
      await user.type(within(dialog).getByLabelText('Title'), ' two');
      await user.click(within(dialog).getByRole('button', { name: 'Discard changes' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(patch).not.toHaveBeenCalled();
    });
  });

  describe('cancel', () => {
    it('asks first, with focus on the safe choice, and sends nothing until confirmed', async () => {
      const user = userEvent.setup();
      renderApp(
        <MeetingActions
          meeting={makeMeeting({ title: 'Check-in', scheduledAt: '2999-04-12T12:00:00.000Z' })}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Cancel Check-in' }));

      const dialog = await screen.findByRole('alertdialog', { name: 'Cancel this consultation?' });
      expect(dialog).toHaveTextContent('Check-in on 12 April 2999');
      expect(within(dialog).getByRole('button', { name: 'Keep consultation' })).toHaveFocus();
      expect(post).not.toHaveBeenCalled();
    });

    it('keeps the meeting when asked to', async () => {
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Check-in' })} />);

      await user.click(screen.getByRole('button', { name: 'Cancel Check-in' }));
      await user.click(await screen.findByRole('button', { name: 'Keep consultation' }));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(post).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Cancel Check-in' })).toHaveFocus();
    });

    it('cancels once confirmed, refreshes the lists and closes', async () => {
      const meeting = makeMeeting({ title: 'Check-in' });
      const cancelled = { ...meeting, status: 'cancelled' as const };
      post.mockResolvedValue(cancelled);
      const user = userEvent.setup();
      const { client } = renderApp(<MeetingActions meeting={meeting} />);
      const invalidate = vi.spyOn(client, 'invalidateQueries');

      await user.click(screen.getByRole('button', { name: 'Cancel Check-in' }));
      await user.click(await screen.findByRole('button', { name: 'Cancel consultation' }));

      expect(post).toHaveBeenCalledExactlyOnceWith(`/meetings/${meeting.id}/cancel`);
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(client.getQueryData(meetingDetailKey(meeting.id))).toEqual(cancelled);
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['meetings'] });
    });

    it('says why when the meeting is already live, and keeps the dialog open', async () => {
      post.mockRejectedValue(new ApiError(409, 'The meeting is in progress'));
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Check-in' })} />);

      await user.click(screen.getByRole('button', { name: 'Cancel Check-in' }));
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel consultation' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'The meeting is in progress. It can no longer be cancelled. End it from the call instead.',
      );
      expect(dialog).toBeVisible();
    });

    it('says when the connection failed', async () => {
      post.mockRejectedValue(
        new ApiError(0, 'Could not reach the server. Check your connection and try again.'),
      );
      const user = userEvent.setup();
      renderApp(<MeetingActions meeting={makeMeeting({ title: 'Check-in' })} />);

      await user.click(screen.getByRole('button', { name: 'Cancel Check-in' }));
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel consultation' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Could not reach the server',
      );
    });
  });
});
