import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { makeMeeting, renderApp } from '@/testing/app-render';
import { installFakeMedia } from '@/testing/fake-media';
import { JoinScreen } from './JoinScreen';

const { get, post, push } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, post } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const { fake } = await vi.hoisted(async () => {
  const { createFakeSocket } = await import('@/testing/fake-socket');
  return { fake: createFakeSocket() };
});
vi.mock('@/features/auth/token', () => ({ getAccessToken: vi.fn() }));
vi.mock('socket.io-client', () => ({
  io: (_url: string, options: Record<string, unknown>) => {
    fake.options = options;
    return fake;
  },
}));

const CODE = 'k3mq-x7dp-2wzn-hb4a';

describe('JoinScreen', () => {
  let media: ReturnType<typeof installFakeMedia>;

  beforeEach(() => {
    media = installFakeMedia();
    get.mockReset().mockResolvedValue(makeMeeting({ id: 'm1' }));
    post.mockReset();
    push.mockReset();
    fake.reset();
  });
  afterEach(() => media.uninstall());

  it('checks the invitation with the code in its canonical form, and shows it while waiting', async () => {
    post.mockReturnValue(new Promise(() => {}));
    renderApp(<JoinScreen code="K3MQ-X7DP-2WZN-HB4A" />);

    expect(screen.getByRole('status')).toHaveTextContent('Checking your invitation...');
    expect(post).toHaveBeenCalledWith(
      `/meetings/${CODE}/join`,
      {},
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('shows the pre-join screen once the check passes, and does not show the room token', async () => {
    post.mockResolvedValue({
      token: 'secret-room-token',
      url: 'wss://x',
      meetingId: 'm1',
      role: 'host',
      roomName: 'meeting-m1',
      expiresAt: '2026-12-17T12:05:00.000Z',
    });
    const { container } = renderApp(<JoinScreen code={CODE} />);

    expect(await screen.findByRole('heading', { name: 'Ready to join?' })).toBeVisible();
    expect(container).not.toHaveTextContent('secret-room-token');
    expect(screen.getByRole('button', { name: 'Join now' })).toBeVisible();
  });

  it('gets a fresh token only when Join is pressed, because room tokens last just minutes', async () => {
    post.mockResolvedValue({
      token: 't',
      url: 'wss://x',
      meetingId: 'm1',
      role: 'participant',
      roomName: 'r',
      expiresAt: '2026-12-17T12:05:00.000Z',
    });
    const user = userEvent.setup();
    renderApp(<JoinScreen code={CODE} />);
    await screen.findByRole('heading', { name: 'Ready to join?' });
    expect(post).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Join now' }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith(`/call/${CODE}`));
    expect(post).toHaveBeenCalledTimes(2);
  });

  it.each([
    [404, 'Meeting not found', 'We cannot find this consultation', /ask the host to invite/i],
    [410, 'This meeting was cancelled', 'This consultation was cancelled', /new link/i],
    [410, 'This meeting has ended', 'This consultation has ended', /cannot be joined again/i],
    [
      409,
      'The meeting opens at 2999-04-12T12:00:00.000Z',
      'This consultation has not opened yet',
      /You can join from 12 April 2999/,
    ],
    [403, 'Waiting for the host to admit you', 'You cannot enter yet', /host has to let you in/i],
  ])('explains a %i "%s"', async (status, message, title, body) => {
    post.mockRejectedValue(new ApiError(status, message));
    renderApp(<JoinScreen code={CODE} />);

    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(body);
    expect(screen.getByRole('link', { name: 'Back to home' })).toBeVisible();
  });

  describe('the waiting room', () => {
    const waiting = { status: 'waiting', meetingId: 'm1', participantId: 'p1' };

    it('shows a waiting screen, not an error, and no room token is asked for', async () => {
      post.mockResolvedValue(waiting);
      renderApp(<JoinScreen code={CODE} />);

      expect(await screen.findByRole('heading', { name: 'Waiting for the host' })).toBeVisible();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Ready to join?' })).not.toBeInTheDocument();
      act(() => fake.receive('connect'));
      expect(fake.last('waiting.enter')?.payload).toEqual({ meetingId: 'm1' });
    });

    it('moves on to the pre-join screen the moment the host admits', async () => {
      post.mockResolvedValue(waiting);
      renderApp(<JoinScreen code={CODE} />);
      await screen.findByRole('heading', { name: 'Waiting for the host' });

      act(() => fake.receive('waiting.admitted', { meetingId: 'm1' }));

      expect(await screen.findByRole('heading', { name: 'Ready to join?' })).toBeVisible();
    });

    it('explains a refusal, with no way to try again', async () => {
      post.mockResolvedValue(waiting);
      renderApp(<JoinScreen code={CODE} />);
      await screen.findByRole('heading', { name: 'Waiting for the host' });

      act(() => fake.receive('waiting.denied', { meetingId: 'm1' }));

      expect(await screen.findByRole('heading', { name: 'The host did not let you in' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Back to home' })).toBeVisible();
    });

    it('goes home when the person leaves the waiting room', async () => {
      post.mockResolvedValue(waiting);
      const user = userEvent.setup();
      renderApp(<JoinScreen code={CODE} />);

      await user.click(await screen.findByRole('button', { name: 'Leave the waiting room' }));

      expect(fake.last('waiting.leave')?.payload).toEqual({ meetingId: 'm1' });
      expect(push).toHaveBeenCalledWith('/');
    });
  });

  it('offers Try again only when trying again can help, and recovers', async () => {
    post.mockRejectedValueOnce(new ApiError(409, 'The meeting opens at 2999-04-12T12:00:00.000Z'));
    post.mockResolvedValueOnce({ meetingId: 'm1', role: 'participant' });
    const user = userEvent.setup();
    renderApp(<JoinScreen code={CODE} />);

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Ready to join?' })).toBeVisible();
  });

  it('does not offer Try again for a cancelled meeting', async () => {
    post.mockRejectedValue(new ApiError(410, 'This meeting was cancelled'));
    renderApp(<JoinScreen code={CODE} />);

    await screen.findByRole('heading', { name: 'This consultation was cancelled' });
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('answers a code that cannot exist without calling the API', () => {
    renderApp(<JoinScreen code="not-a-code" />);

    expect(screen.getByRole('heading', { name: 'We cannot find this consultation' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('keeps a network failure retryable', async () => {
    post.mockRejectedValue(
      new ApiError(0, 'Could not reach the server. Check your connection and try again.'),
    );
    renderApp(<JoinScreen code={CODE} />);

    expect(await screen.findByRole('heading', { name: 'No connection' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });
});
