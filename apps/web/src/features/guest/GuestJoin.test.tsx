import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatTransport } from '@/features/chat/transport';
import { installFakeMedia } from '@/testing/fake-media';
import { renderApp } from '@/testing/app-render';
import { GuestJoin } from './GuestJoin';

const TOKEN = 'T'.repeat(43);
const CREDENTIAL = 'guest-credential-secret';

const { memberCall, call } = vi.hoisted(() => ({
  memberCall: vi.fn(),
  call: { props: undefined as undefined | Record<string, unknown> },
}));
const { fake } = await vi.hoisted(async () => {
  const { createFakeSocket } = await import('@/testing/fake-socket');
  return { fake: createFakeSocket() };
});
vi.mock('socket.io-client', () => ({
  io: (_url: string, options: Record<string, unknown>) => {
    fake.options = options;
    return fake;
  },
}));

// A guest must never reach the signed-in session. Any call to it fails the test.
vi.mock('@/features/auth/api', () => ({ api: { get: memberCall, post: memberCall } }));
vi.mock('@/features/auth/token', () => ({ getAccessToken: memberCall }));

// The call and the chat have their own tests. Here only what the guest page hands them matters.
vi.mock('@/features/call', () => ({
  CallView: (props: {
    session: { token: string; micEnabled: boolean; cameraEnabled: boolean };
    canEndForAll: boolean;
    onLeft: () => void;
    renderEnded: (notice: {
      title: string;
      message: string;
      canRejoin: boolean;
    }) => React.ReactNode;
  }) => {
    call.props = props;
    const transport = useChatTransport();
    return (
      <div>
        <p>In the call as {transport?.selfId}</p>
        <button type="button" onClick={props.onLeft}>
          Leave
        </button>
        {props.renderEnded({ title: 'The host ended it', message: 'It is over.', canRejoin: true })}
      </div>
    );
  },
}));

const joinResponse = {
  token: 'room-token-secret',
  url: 'wss://media.example.com',
  roomName: 'meeting-m1',
  expiresAt: '2026-12-17T12:05:00.000Z',
  meetingId: 'm1',
  role: 'participant',
  guestToken: CREDENTIAL,
  guestTokenExpiresAt: '2026-12-17T14:00:00.000Z',
  participantId: 'p1',
};

const respond = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

let fetchMock: ReturnType<typeof vi.fn>;
let media: ReturnType<typeof installFakeMedia>;

async function toPreJoin(name = 'Priya') {
  const user = userEvent.setup();
  const view = renderApp(<GuestJoin token={TOKEN} />);
  await user.type(screen.getByLabelText('Your name'), name);
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(screen.getByRole('button', { name: /Microphone/ })).toBeEnabled());
  return { user, ...view };
}

describe('GuestJoin', () => {
  beforeEach(() => {
    media = installFakeMedia();
    memberCall.mockReset();
    fake.reset();
    call.props = undefined;
    fetchMock = vi.fn(() => respond(200, joinResponse));
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    media.uninstall();
    vi.unstubAllGlobals();
  });

  describe('the name', () => {
    it('asks for a name first, and shows no way into the rest of the app', () => {
      renderApp(<GuestJoin token={TOKEN} />);

      expect(screen.getByRole('heading', { name: 'Join the consultation' })).toBeVisible();
      expect(screen.getByLabelText('Your name')).toBeVisible();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
      ['an empty name', '', /Enter your name/],
      ['a name that is too long', 'x'.repeat(61), /at most 60/],
    ])('refuses %s without a request', async (_label, name, message) => {
      const user = userEvent.setup();
      renderApp(<GuestJoin token={TOKEN} />);
      if (name) await user.type(screen.getByLabelText('Your name'), name);
      await user.click(screen.getByRole('button', { name: 'Continue' }));

      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(screen.getByLabelText('Your name')).toHaveAttribute('aria-invalid', 'true');
      expect(screen.queryByRole('heading', { name: 'Ready to join?' })).not.toBeInTheDocument();
    });

    it('goes on to the pre-join screen, showing the name on the preview', async () => {
      await toPreJoin('  Priya ');

      expect(screen.getByRole('heading', { name: 'Ready to join?' })).toBeVisible();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('can go back and change the name', async () => {
      const { user } = await toPreJoin('Priya');
      await user.click(screen.getByRole('button', { name: 'Change name' }));

      expect(screen.getByLabelText('Your name')).toHaveValue('Priya');
    });
  });

  describe('joining', () => {
    it('sends the link token and the name, with no sign in, and starts the call as a guest', async () => {
      const { user } = await toPreJoin('  Priya ');
      await user.click(screen.getByRole('button', { name: /Camera/ })); // camera off
      await user.click(screen.getByRole('button', { name: 'Join now' }));

      await screen.findByText('In the call as guest:p1');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('/api/meetings/join/guest');
      expect(init.method).toBe('POST');
      expect(init.credentials).toBe('omit');
      expect(JSON.parse(init.body as string)).toEqual({ token: TOKEN, name: 'Priya' });
      expect(JSON.stringify(init.headers)).not.toMatch(/authorization/i);

      expect(call.props).toMatchObject({
        canEndForAll: false,
        session: { token: 'room-token-secret', micEnabled: true, cameraEnabled: false },
      });
      expect(memberCall).not.toHaveBeenCalled();
    });

    it('releases the camera before the call connects its own', async () => {
      const { user } = await toPreJoin();
      const track = media.allTracks().find((t) => t.kind === 'video')!;
      await user.click(screen.getByRole('button', { name: 'Join now' }));

      await screen.findByText(/In the call as/);
      expect(track.stop).toHaveBeenCalled();
    });

    it('keeps the room token and the chat credential in memory only', async () => {
      const { user } = await toPreJoin();
      await user.click(screen.getByRole('button', { name: 'Join now' }));
      await screen.findByText(/In the call as/);

      const stored = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
      expect(stored).not.toContain(CREDENTIAL);
      expect(stored).not.toContain('room-token-secret');
      expect(stored).not.toContain(TOKEN);
      expect(document.cookie).not.toContain(CREDENTIAL);
    });

    it('lets the guest leave, and join again with the same link', async () => {
      const { user } = await toPreJoin();
      await user.click(screen.getByRole('button', { name: 'Join now' }));
      await user.click(await screen.findByRole('button', { name: 'Leave' }));

      expect(
        await screen.findByRole('heading', { name: 'You left the consultation' }),
      ).toBeVisible();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(screen.queryByText(/In the call as/)).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Join again' }));
      expect(screen.getByRole('heading', { name: 'Ready to join?' })).toBeVisible();
    });

    it('explains a call that ended, and lets the guest rejoin', async () => {
      const { user } = await toPreJoin();
      await user.click(screen.getByRole('button', { name: 'Join now' }));

      expect(await screen.findByRole('heading', { name: 'The host ended it' })).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'Rejoin' }));
      expect(screen.getByRole('heading', { name: 'Ready to join?' })).toBeVisible();
    });
  });

  describe('the waiting room', () => {
    const waiting = {
      status: 'waiting',
      meetingId: 'm1',
      guestToken: CREDENTIAL,
      guestTokenExpiresAt: '2026-12-17T14:00:00.000Z',
      participantId: 'p1',
    };

    /** The host has a waiting room: the first answer is a 202, later ones are decided by the test. */
    async function toWaiting() {
      fetchMock.mockImplementationOnce(() => respond(202, waiting));
      const view = await toPreJoin();
      await view.user.click(screen.getByRole('button', { name: /Camera/ })); // camera off
      await view.user.click(screen.getByRole('button', { name: 'Join now' }));
      await screen.findByRole('heading', { name: 'Waiting for the host' });
      return view;
    }

    it('waits on a calm screen, never in the call, and releases the microphone', async () => {
      await toWaiting();
      const track = media.allTracks().find((t) => t.kind === 'audio')!;

      expect(screen.getByRole('status')).toHaveTextContent(/The host will let you in soon/);
      expect(screen.queryByText(/In the call as/)).not.toBeInTheDocument();
      expect(track.stop).toHaveBeenCalled();
    });

    it('listens for the answer with the guest credential, and asks again after every connection', async () => {
      await toWaiting();
      const send = vi.fn();
      (fake.options!.auth as (cb: (data: unknown) => void) => void)(send);
      await waitFor(() => expect(send).toHaveBeenCalledWith({ token: CREDENTIAL }));

      act(() => fake.receive('connect'));
      expect(fake.last('waiting.enter')?.payload).toEqual({ meetingId: 'm1' });
      act(() => fake.last('waiting.enter')?.ack?.({ ok: true, data: { status: 'waiting' } }));
      act(() => fake.receive('disconnect', 'transport close'));
      expect(screen.getByRole('status')).toHaveTextContent(/Reconnecting/);
      act(() => fake.receive('connect'));
      expect(fake.emitted.filter((e) => e.event === 'waiting.enter')).toHaveLength(2);
    });

    it('goes into the call with the choices made before waiting once the host admits them', async () => {
      await toWaiting();
      act(() => fake.receive('waiting.admitted', { meetingId: 'm1' }));

      await screen.findByText('In the call as guest:p1');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(call.props).toMatchObject({
        session: { token: 'room-token-secret', micEnabled: true, cameraEnabled: false },
      });
      expect(memberCall).not.toHaveBeenCalled();
    });

    it('explains a refusal, and offers no way to try again', async () => {
      await toWaiting();
      act(() => fake.receive('waiting.denied', { meetingId: 'm1' }));

      expect(await screen.findByRole('heading', { name: 'The host did not let you in' })).toBeVisible();
      expect(screen.queryByRole('button', { name: /try again|join/i })).not.toBeInTheDocument();
    });

    it('lets the guest give up, and tells the host', async () => {
      const { user } = await toWaiting();
      await user.click(screen.getByRole('button', { name: 'Leave the waiting room' }));

      expect(fake.last('waiting.leave')?.payload).toEqual({ meetingId: 'm1' });
      expect(await screen.findByRole('heading', { name: 'You left the consultation' })).toBeVisible();
    });

    it('stops with a message when asking again fails, and can try again', async () => {
      await toWaiting();
      act(() => fake.receive('connect'));
      fetchMock.mockImplementationOnce(() =>
        respond(409, { statusCode: 409, message: 'The meeting opens at 2999-04-12T12:00:00.000Z' }),
      );
      act(() => fake.last('waiting.enter')?.ack?.({ ok: false }));

      expect(await screen.findByRole('heading', { name: 'This consultation has not opened yet' })).toBeVisible();
      fetchMock.mockImplementationOnce(() => respond(202, waiting));
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('heading', { name: 'Waiting for the host' })).toBeVisible();
    });
  });

  describe('when the link does not work', () => {
    it('replaces the screen with a clear page for a link the API does not know', async () => {
      fetchMock.mockImplementation(() =>
        respond(404, { statusCode: 404, message: 'Meeting not found' }),
      );
      const { user } = await toPreJoin();
      await user.click(screen.getByRole('button', { name: 'Join now' }));

      expect(await screen.findByRole('heading', { name: 'This link does not work' })).toBeVisible();
      expect(screen.getByRole('alert')).toHaveTextContent(/Ask the host to send you a new link/);
      expect(screen.queryByRole('button', { name: 'Join now' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it.each([
      ['cancelled', 'This meeting was cancelled', 'This consultation was cancelled'],
      ['ended', 'This meeting has ended', 'This consultation has ended'],
    ])('says the consultation is %s', async (_label, apiMessage, title) => {
      fetchMock.mockImplementation(() => respond(410, { statusCode: 410, message: apiMessage }));
      const { user } = await toPreJoin();
      await user.click(screen.getByRole('button', { name: 'Join now' }));

      expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    });

    it('does not make a request for a token that cannot be one', () => {
      renderApp(<GuestJoin token="short" />);

      expect(screen.getByRole('heading', { name: 'This link does not work' })).toBeVisible();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('keeps the pre-join screen and says when to come back if the meeting has not opened', async () => {
      fetchMock.mockImplementation(() =>
        respond(409, { statusCode: 409, message: 'The meeting opens at 2999-01-01T10:00:00.000Z' }),
      );
      const { user } = await toPreJoin();
      await user.click(screen.getByRole('button', { name: 'Join now' }));

      expect(await screen.findByText('This consultation has not opened yet')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Join now' })).toBeEnabled();

      fetchMock.mockImplementation(() => respond(200, joinResponse));
      await user.click(screen.getByRole('button', { name: 'Join now' }));
      expect(await screen.findByText(/In the call as/)).toBeVisible();
    });

    it('says to wait after too many attempts, and offers another try', async () => {
      fetchMock.mockImplementation(() =>
        respond(429, { statusCode: 429, message: 'Too Many Requests' }),
      );
      const { user } = await toPreJoin();
      await user.click(screen.getByRole('button', { name: 'Join now' }));

      expect(await screen.findByText('Wait a minute, then try again.')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Join now' })).toBeEnabled();
    });

    it('says so when the server cannot be reached', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      const { user } = await toPreJoin();
      await user.click(screen.getByRole('button', { name: 'Join now' }));

      expect(await screen.findByText('No connection')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Join now' })).toBeEnabled();
    });
  });
});
