import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  MediaDeviceFailure,
} from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { renderApp } from '@/testing/app-render';
import { cameraRef, FakeParticipant } from '@/testing/fake-livekit';
import { CallScreen } from './CallScreen';
import { useCallSession, type CallSession } from './session-store';

type RoomProps = {
  serverUrl: string;
  token: string;
  connect: boolean;
  audio: unknown;
  video: unknown;
  onDisconnected: (reason?: DisconnectReason) => void;
  onError: (error: Error) => void;
  onMediaDeviceFailure: (failure?: MediaDeviceFailure, kind?: MediaDeviceKind) => void;
};

const { lk, post, push, replace, router } = vi.hoisted(() => {
  const push = vi.fn();
  const replace = vi.fn();
  return {
    push,
    replace,
    router: { push, replace },
    post: vi.fn(),
    lk: {
      roomProps: {} as unknown as RoomProps,
      state: 'connected' as string,
      participants: [] as unknown[],
      tracks: [] as unknown[],
      enabled: {} as Record<string, boolean>,
      toggles: {} as Record<
        string,
        { toggle: ReturnType<typeof vi.fn>; fail?: (e: Error) => void }
      >,
      speaking: new Set<string>(),
      quality: {} as Record<string, string>,
    },
  };
});

vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/features/auth/api', () => ({ api: { get: vi.fn(), post } }));
vi.mock('@livekit/components-react', () => ({
  LiveKitRoom: (props: RoomProps & { children: React.ReactNode }) => {
    lk.roomProps = props;
    return <div data-testid="room">{props.children}</div>;
  },
  RoomAudioRenderer: () => null,
  StartAudio: () => null,
  useConnectionState: () => lk.state,
  useParticipants: () => lk.participants,
  useTracks: () => lk.tracks,
  useTrackToggle: ({
    source,
    onDeviceError,
  }: {
    source: string;
    onDeviceError?: (e: Error) => void;
  }) => {
    const toggle = (lk.toggles[source] ??= { toggle: vi.fn() });
    toggle.fail = onDeviceError;
    return { toggle: toggle.toggle, enabled: lk.enabled[source] ?? false };
  },
  isTrackReference: (ref: { publication?: unknown }) => !!ref.publication,
  useIsSpeaking: (p: { identity: string }) => lk.speaking.has(p.identity),
  useConnectionQualityIndicator: ({ participant }: { participant: { identity: string } }) => ({
    quality: lk.quality[participant.identity] ?? 'good',
  }),
  VideoTrack: () => <video data-testid="video" />,
}));

const CODE = 'k3mq-x7dp-2wzn-hb4a';
const session: CallSession = {
  meetingId: 'm1',
  code: CODE,
  role: 'participant',
  token: 'room-token-secret',
  url: 'wss://media.example.com',
  roomName: 'meeting-m1',
  title: 'Morning check-in',
  expiresAt: '2026-12-17T12:05:00.000Z',
  micEnabled: true,
  cameraEnabled: false,
  audioDeviceId: 'mic1',
};

const me = new FakeParticipant('me', 'Alice Example', true);
const bob = new FakeParticipant('bob', 'Bob Jones');

function inCall(...people: FakeParticipant[]) {
  lk.participants = people.map((p) => p.asParticipant());
  lk.tracks = people.map((p) => cameraRef(p));
}

function renderCall(overrides: Partial<CallSession> = {}, code = CODE) {
  useCallSession.getState().start({ ...session, ...overrides });
  return { user: userEvent.setup(), ...renderApp(<CallScreen code={code} />) };
}

const tileNames = () =>
  within(screen.getByRole('list', { name: 'Participants' }))
    .getAllByRole('listitem')
    .map((li) => li.querySelector('.truncate')?.textContent);

describe('CallScreen', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    post.mockReset();
    lk.state = ConnectionState.Connected;
    lk.enabled = {};
    lk.toggles = {};
    lk.speaking = new Set();
    lk.quality = {};
    me.isMicrophoneEnabled = false;
    bob.isMicrophoneEnabled = false;
    inCall(me);
    useCallSession.getState().clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  describe('getting in', () => {
    it('sends a reloaded page back to pre-join for a fresh token, without connecting', async () => {
      renderApp(<CallScreen code={CODE} />);

      expect(screen.getByRole('status')).toHaveTextContent('Taking you back');
      await waitFor(() => expect(replace).toHaveBeenCalledWith(`/join/${CODE}`));
      expect(screen.queryByTestId('room')).not.toBeInTheDocument();
    });

    it('does not use a token issued for a different meeting', async () => {
      renderCall({ code: 'aaaa-bbbb-cccc-dddd' });

      await waitFor(() => expect(replace).toHaveBeenCalledWith(`/join/${CODE}`));
      expect(screen.queryByTestId('room')).not.toBeInTheDocument();
    });

    it('connects to the server in the token, with the devices chosen on pre-join', () => {
      renderCall({
        micEnabled: true,
        audioDeviceId: 'mic1',
        cameraEnabled: true,
        videoDeviceId: undefined,
      });

      expect(lk.roomProps).toMatchObject({
        serverUrl: 'wss://media.example.com',
        token: 'room-token-secret',
        connect: true,
        audio: { deviceId: 'mic1' },
        video: true,
      });
    });

    it('joins with microphone and camera off when pre-join left them off', () => {
      renderCall({ micEnabled: false, cameraEnabled: false });

      expect(lk.roomProps).toMatchObject({ audio: false, video: false });
    });

    it('never shows the token', () => {
      const { container } = renderCall();

      expect(container).not.toHaveTextContent('room-token-secret');
    });

    it('titles the call, and counts people', () => {
      inCall(me, bob);
      renderCall();

      expect(screen.getByRole('heading', { name: 'Morning check-in' })).toBeVisible();
      expect(screen.getByText('2 people in the call')).toBeVisible();
    });

    it('falls back to a plain title, and says "1 person"', () => {
      renderCall({ title: undefined });

      expect(screen.getByRole('heading', { name: 'Consultation' })).toBeVisible();
      expect(screen.getByText('1 person in the call')).toBeVisible();
    });
  });

  describe('tiles', () => {
    it('puts you first, then the others, each named', () => {
      lk.participants = [bob, me].map((p) => p.asParticipant());
      lk.tracks = [cameraRef(bob), cameraRef(me)];
      renderCall();

      expect(tileNames()).toEqual(['Alice Example (You)', 'Bob Jones']);
    });

    it('camera off is the placeholder, camera on is the video, muted camera is the placeholder', () => {
      lk.participants = [me, bob].map((p) => p.asParticipant());
      lk.tracks = [
        cameraRef(me, { cameraOn: true }),
        cameraRef(bob, { cameraOn: true, muted: true }),
      ];
      renderCall();

      expect(screen.getAllByTestId('video')).toHaveLength(1);
      expect(screen.getAllByText('Camera off')).toHaveLength(1);
    });

    it('marks the active speaker', () => {
      inCall(me, bob);
      bob.isMicrophoneEnabled = true;
      lk.speaking = new Set(['bob']);
      renderCall();

      const tiles = within(screen.getByRole('list', { name: 'Participants' })).getAllByRole(
        'listitem',
      );
      expect(tiles[0]!.firstElementChild).toHaveAttribute('data-speaking', 'false');
      expect(tiles[1]!.firstElementChild).toHaveAttribute('data-speaking', 'true');
    });

    it('does not highlight someone who is muted, even if LiveKit hears noise', () => {
      inCall(me, bob);
      lk.speaking = new Set(['bob']);
      renderCall();

      const tiles = within(screen.getByRole('list', { name: 'Participants' })).getAllByRole(
        'listitem',
      );
      expect(tiles[1]!.firstElementChild).toHaveAttribute('data-speaking', 'false');
      expect(within(tiles[1]!).getByText(', microphone off')).toBeInTheDocument();
    });

    it('shows a signal warning only for a poor connection', () => {
      inCall(me, bob);
      lk.quality = { bob: ConnectionQuality.Poor, me: ConnectionQuality.Excellent };
      renderCall();

      expect(screen.getAllByRole('img', { name: 'Poor connection' })).toHaveLength(1);
    });
  });

  describe('connection state', () => {
    it('shows nothing while connected', () => {
      renderCall();

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('says Connecting... at first', () => {
      lk.state = ConnectionState.Connecting;
      renderCall();

      expect(screen.getByRole('status')).toHaveTextContent('Connecting...');
    });

    it.each([ConnectionState.Reconnecting, ConnectionState.SignalReconnecting])(
      'says Reconnecting... and dims the tiles when %s',
      (state) => {
        lk.state = state;
        inCall(me, bob);
        renderCall();

        expect(screen.getByRole('status')).toHaveTextContent('Reconnecting...');
        expect(screen.getByRole('list', { name: 'Participants' }).className).toContain(
          'opacity-70',
        );
        expect(screen.getAllByText('Reconnecting...').length).toBeGreaterThan(1);
      },
    );
  });

  describe('controls', () => {
    it('toggles the microphone, camera and screen share through LiveKit', async () => {
      vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getDisplayMedia: vi.fn() } });
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Unmute microphone' }));
      await user.click(screen.getByRole('button', { name: 'Turn on camera' }));
      await user.click(screen.getByRole('button', { name: 'Share your screen' }));

      expect(lk.toggles['microphone']!.toggle).toHaveBeenCalledTimes(1);
      expect(lk.toggles['camera']!.toggle).toHaveBeenCalledTimes(1);
      expect(lk.toggles['screen_share']!.toggle).toHaveBeenCalledTimes(1);
    });

    it('labels the buttons from the real state', () => {
      lk.enabled = { microphone: true, camera: true, screen_share: true };
      vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getDisplayMedia: vi.fn() } });
      renderCall();

      expect(screen.getByRole('button', { name: 'Mute microphone' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Turn off camera' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Stop sharing your screen' })).toBeInTheDocument();
    });

    it('hides screen sharing in a browser that cannot do it', () => {
      renderCall();

      expect(screen.queryByRole('button', { name: /screen/ })).not.toBeInTheDocument();
    });

    it('explains a microphone that would not start, and lets you dismiss it', async () => {
      const { user } = renderCall();

      act(() =>
        lk.toggles['microphone']?.fail?.(
          Object.assign(new Error('x'), { name: 'NotAllowedError' }),
        ),
      );
      await user.click(screen.getByRole('button', { name: 'Unmute microphone' }));
      act(() =>
        lk.toggles['microphone']!.fail!(Object.assign(new Error('x'), { name: 'NotAllowedError' })),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(/Microphone access is blocked/);
      await user.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('says nothing when someone closes the screen share picker', async () => {
      vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getDisplayMedia: vi.fn() } });
      const { user } = renderCall();
      await user.click(screen.getByRole('button', { name: 'Share your screen' }));

      act(() =>
        lk.toggles['screen_share']!.fail!(
          Object.assign(new Error('x'), { name: 'NotAllowedError' }),
        ),
      );

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('explains a camera or microphone that failed as the call started', () => {
      renderCall();

      act(() => lk.roomProps.onMediaDeviceFailure(MediaDeviceFailure.NotFound, 'videoinput'));

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Camera not found. Check that it is connected and allowed in your browser settings.',
      );
    });

    it('opens and closes the participants list', async () => {
      inCall(me, bob);
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Participants' }));
      const panel = screen.getByRole('complementary', { name: 'Participants' });
      expect(within(panel).getByRole('heading', { name: /Participants/ })).toHaveTextContent('(2)');
      expect(within(panel).getByText('Alice Example (You)')).toBeInTheDocument();
      expect(within(panel).getByText('Bob Jones')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Participants' }));
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    });

    it('chat toggles a panel, and switching between the two panels replaces one with the other', async () => {
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Chat' }));
      expect(screen.getByRole('complementary', { name: 'Chat' })).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Participants' }));
      expect(screen.queryByRole('complementary', { name: 'Chat' })).not.toBeInTheDocument();
      expect(screen.getByRole('complementary', { name: 'Participants' })).toBeVisible();
    });
  });

  describe('leaving', () => {
    it('a participant confirms, then goes home with the token dropped', async () => {
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Leave the call' }));
      expect(screen.queryByRole('button', { name: 'End for everyone' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Leave' }));

      await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
      expect(useCallSession.getState().session).toBeNull();
      expect(screen.queryByTestId('room')).not.toBeInTheDocument();
      // Dropping the token must not bounce the person to pre-join on the way out.
      expect(replace).not.toHaveBeenCalled();
      expect(post).not.toHaveBeenCalled();
    });

    it('Stay keeps you in the call', async () => {
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Leave the call' }));
      await user.click(screen.getByRole('button', { name: 'Stay' }));

      expect(screen.getByTestId('room')).toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
      expect(useCallSession.getState().session).not.toBeNull();
    });

    it('a host who leaves does not end it for everyone', async () => {
      const { user } = renderCall({ role: 'host' });

      await user.click(screen.getByRole('button', { name: 'Leave the call' }));
      await user.click(screen.getByRole('button', { name: 'Leave' }));

      await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
      expect(post).not.toHaveBeenCalled();
    });

    it('a host can end it for everyone: asks the API, then goes home', async () => {
      post.mockResolvedValue({});
      const { user } = renderCall({ role: 'host' });

      await user.click(screen.getByRole('button', { name: 'Leave the call' }));
      await user.click(screen.getByRole('button', { name: 'End for everyone' }));

      expect(post).toHaveBeenCalledWith('/meetings/m1/end', {});
      await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
      expect(useCallSession.getState().session).toBeNull();
    });

    it('does not tell the host "the host ended it" when ending closes their own room', async () => {
      let finish!: (value: unknown) => void;
      post.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const { user } = renderCall({ role: 'host' });
      await user.click(screen.getByRole('button', { name: 'Leave the call' }));
      await user.click(screen.getByRole('button', { name: 'End for everyone' }));

      // The server closes the room before it answers, so the disconnect arrives first.
      act(() => lk.roomProps.onDisconnected(DisconnectReason.ROOM_DELETED));
      await act(async () => finish({}));

      await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
      expect(screen.queryByText('This consultation has ended')).not.toBeInTheDocument();
    });

    it('if ending fails, says so, stays in the call and can try again', async () => {
      post.mockRejectedValueOnce(
        new ApiError(503, 'Could not end the meeting right now. Try again.'),
      );
      post.mockResolvedValueOnce({});
      const { user } = renderCall({ role: 'host' });
      await user.click(screen.getByRole('button', { name: 'Leave the call' }));

      await user.click(screen.getByRole('button', { name: 'End for everyone' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Could not end the consultation. Try again.',
      );
      expect(push).not.toHaveBeenCalled();
      expect(screen.getByTestId('room')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'End for everyone' }));
      await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    });

    it('after a failed end, a later disconnect is shown as the real news it is', async () => {
      post.mockRejectedValue(new ApiError(503, 'down'));
      const { user } = renderCall({ role: 'host' });
      await user.click(screen.getByRole('button', { name: 'Leave the call' }));
      await user.click(screen.getByRole('button', { name: 'End for everyone' }));
      await screen.findByRole('alert');

      act(() => lk.roomProps.onDisconnected(DisconnectReason.ROOM_DELETED));

      expect(
        await screen.findByRole('heading', { name: 'This consultation has ended' }),
      ).toBeVisible();
    });
  });

  describe('being disconnected', () => {
    it('says the consultation ended, with no way to rejoin, and drops the token', async () => {
      renderCall();

      act(() => lk.roomProps.onDisconnected(DisconnectReason.ROOM_DELETED));

      expect(
        await screen.findByRole('heading', { name: 'This consultation has ended' }),
      ).toBeVisible();
      expect(screen.queryByRole('link', { name: 'Rejoin' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
      expect(useCallSession.getState().session).toBeNull();
      expect(replace).not.toHaveBeenCalled();
    });

    it('offers to rejoin after a dropped connection, through pre-join for a fresh token', async () => {
      renderCall();

      act(() => lk.roomProps.onDisconnected(DisconnectReason.UNKNOWN_REASON));

      expect(await screen.findByRole('heading', { name: 'You were disconnected' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'Rejoin' })).toHaveAttribute('href', `/join/${CODE}`);
    });

    it('explains a second sign in', async () => {
      renderCall();

      act(() => lk.roomProps.onDisconnected(DisconnectReason.DUPLICATE_IDENTITY));

      expect(
        await screen.findByRole('heading', { name: 'You joined from somewhere else' }),
      ).toBeVisible();
    });

    it('treats a connection that never started the same way', async () => {
      renderCall();

      act(() => lk.roomProps.onError(new Error('could not establish signal connection')));

      expect(await screen.findByRole('heading', { name: 'You were disconnected' })).toBeVisible();
    });

    it('ignores the disconnect that pressing Leave itself causes', async () => {
      renderCall();

      act(() => lk.roomProps.onDisconnected(DisconnectReason.CLIENT_INITIATED));

      expect(screen.getByTestId('room')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /disconnected|ended/ })).not.toBeInTheDocument();
    });
  });
});
