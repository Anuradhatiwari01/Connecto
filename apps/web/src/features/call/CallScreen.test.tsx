import { HOST_CAMERA_OFF_REQUEST_TOPIC } from '@connecto/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  MediaDeviceFailure,
  ParticipantEvent,
  RoomEvent,
} from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { renderApp } from '@/testing/app-render';
import { cameraRef, FakeParticipant, FakeRoom } from '@/testing/fake-livekit';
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

const { fake } = await vi.hoisted(async () => {
  const { createFakeSocket } = await import('@/testing/fake-socket');
  return { fake: createFakeSocket() };
});
const { lk, get, post, push, replace, router } = vi.hoisted(() => {
  const push = vi.fn();
  const replace = vi.fn();
  return {
    push,
    replace,
    router: { push, replace },
    get: vi.fn(),
    post: vi.fn(),
    lk: {
      roomProps: {} as unknown as RoomProps,
      state: 'connected' as string,
      room: undefined as unknown,
      participants: [] as unknown[],
      tracks: [] as unknown[],
      shares: [] as unknown[],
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
vi.mock('@/features/auth/api', () => ({ api: { get, post } }));
vi.mock('@/features/auth/token', () => ({ getAccessToken: vi.fn() }));
// A host listens for the waiting room over a socket. Here the test plays the server.
vi.mock('socket.io-client', () => ({ io: () => fake }));
// The chat has its own tests. Here only the panel's place in the call matters, and the real one
// would open a socket and call the API.
vi.mock('@/features/notes', () => ({
  NotePad: ({ meetingId }: { meetingId: string }) => <p>Notes for {meetingId}</p>,
}));
vi.mock('@/features/chat', () => ({
  ChatPanel: ({ meetingId }: { meetingId: string }) => <p>Chat for {meetingId}</p>,
}));
vi.mock('@livekit/components-react', () => ({
  LiveKitRoom: (props: RoomProps & { children: React.ReactNode }) => {
    lk.roomProps = props;
    return <div data-testid="room">{props.children}</div>;
  },
  RoomAudioRenderer: () => null,
  StartAudio: () => null,
  useConnectionState: () => lk.state,
  useRoomContext: () => lk.room,
  useParticipants: () => lk.participants,
  // Called once for cameras (with placeholders) and once for screen shares (real tracks only).
  useTracks: (sources: unknown[]) => (sources[0] === 'screen_share' ? lk.shares : lk.tracks),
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
  VideoTrack: ({ className }: { className?: string }) => (
    <video data-testid="video" className={className} />
  ),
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
    get.mockReset().mockResolvedValue({ items: [] });
    fake.reset();
    lk.state = ConnectionState.Connected;
    lk.room = new FakeRoom(me);
    lk.enabled = {};
    lk.toggles = {};
    lk.speaking = new Set();
    lk.shares = [];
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

    it('says screen sharing is not available, instead of a button that does nothing', async () => {
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Share your screen' }));

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Screen sharing is not available in this browser',
      );
      expect(lk.toggles['screen_share']?.toggle).not.toHaveBeenCalled();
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

    it('says so when the screen share picker is closed or the browser blocks it', async () => {
      vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getDisplayMedia: vi.fn() } });
      const { user } = renderCall();
      await user.click(screen.getByRole('button', { name: 'Share your screen' }));

      act(() =>
        lk.toggles['screen_share']!.fail!(
          Object.assign(new Error('x'), { name: 'NotAllowedError' }),
        ),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(/Screen sharing did not start/);
    });

    it('clears an old problem when you try again, so it does not outlive a success', async () => {
      vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getDisplayMedia: vi.fn() } });
      const { user } = renderCall();
      await user.click(screen.getByRole('button', { name: 'Share your screen' }));
      act(() =>
        lk.toggles['screen_share']!.fail!(
          Object.assign(new Error('x'), { name: 'NotAllowedError' }),
        ),
      );
      expect(await screen.findByRole('alert')).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Share your screen' }));

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(lk.toggles['screen_share']!.toggle).toHaveBeenCalledTimes(2);
    });

    it('lets you stop sharing even where starting is not possible', async () => {
      lk.enabled = { screen_share: true };
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Stop sharing your screen' }));

      expect(lk.toggles['screen_share']!.toggle).toHaveBeenCalledTimes(1);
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
      const panel = screen.getByRole('dialog', { name: 'Participants' });
      expect(within(panel).getByRole('heading', { name: /Participants/ })).toHaveTextContent('(2)');
      expect(within(panel).getByText('Alice Example (You)')).toBeInTheDocument();
      expect(within(panel).getByText('Bob Jones')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Participants' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('chat toggles a panel, and switching between the two panels replaces one with the other', async () => {
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Chat' }));
      expect(screen.getByRole('dialog', { name: 'Chat' })).toBeVisible();
      expect(screen.getByText(/^Chat for /)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Participants' }));
      expect(screen.queryByRole('dialog', { name: 'Chat' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Participants' })).toBeVisible();
    });
  });

  describe('the side sheet', () => {
    it('opens over the video without changing its layout', async () => {
      inCall(me, bob);
      const { user } = renderCall();
      const grid = screen.getByRole('list', { name: 'Participants' });
      // The classes of the grid and of everything around it: a layout change shows up here.
      const layout = () => {
        const classes: string[] = [];
        for (let node: Element | null = grid; node; node = node.parentElement) {
          classes.push(node.className);
        }
        return classes;
      };
      const before = layout();

      await user.click(screen.getByRole('button', { name: 'Chat' }));

      const sheet = screen.getByRole('dialog', { name: 'Chat' });
      expect(sheet.className).toContain('absolute');
      expect(sheet).not.toContainElement(grid);
      expect(screen.getByRole('list', { name: 'Participants' })).toBe(grid);
      expect(layout()).toEqual(before);
    });

    it('moves focus in, and Escape closes it and puts focus back on the button that opened it', async () => {
      const { user } = renderCall();
      const opener = screen.getByRole('button', { name: 'Chat' });

      await user.click(opener);
      const sheet = screen.getByRole('dialog', { name: 'Chat' });
      expect(sheet).toContainElement(document.activeElement as HTMLElement);

      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(opener).toHaveFocus());
    });

    it('has a close button, and leaves the call controls working while it is open', async () => {
      const { user } = renderCall();
      const opener = screen.getByRole('button', { name: 'Participants' });
      await user.click(opener);

      await user.click(screen.getByRole('button', { name: 'Unmute microphone' }));
      expect(lk.toggles['microphone']!.toggle).toHaveBeenCalledOnce();
      expect(screen.getByRole('dialog', { name: 'Participants' })).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Close panel' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(opener).toHaveFocus());
    });
  });

  describe('the quick tools row', () => {
    it('shows the five tools, and the ones that are not built yet say so', () => {
      renderCall();
      const row = screen.getByRole('region', { name: 'Quick tools' });

      expect(
        within(row)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual([
        'Note pad',
        'Share screen',
        'Transcriptions Coming soon',
        'Goal tracker Coming soon',
        'Tools Coming soon',
      ]);
      const goals = within(row).getByRole('button', { name: 'Goal tracker Coming soon' });
      expect(goals).toHaveAttribute('aria-disabled', 'true');
    });

    it('opens the note pad in the side sheet, one panel at a time, and closes it again', async () => {
      const { user } = renderCall();
      const tile = screen.getByRole('button', { name: 'Note pad' });

      await user.click(tile);
      expect(screen.getByRole('dialog', { name: 'Note pad' })).toBeVisible();
      expect(screen.getByText(/^Notes for /)).toBeInTheDocument();
      expect(tile).toHaveAttribute('aria-pressed', 'true');

      await user.click(screen.getByRole('button', { name: 'Chat' }));
      expect(screen.queryByRole('dialog', { name: 'Note pad' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Chat' })).toBeVisible();

      await user.click(tile);
      await user.click(tile);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('shares the screen like the control bar button does', async () => {
      vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getDisplayMedia: vi.fn() } });
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Share screen' }));

      expect(lk.toggles['screen_share']!.toggle).toHaveBeenCalledOnce();
    });

    it('says when the screen is being shared, and stops it', async () => {
      lk.enabled = { screen_share: true };
      vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getDisplayMedia: vi.fn() } });
      const { user } = renderCall();

      const tile = screen.getByRole('button', { name: 'Stop sharing' });
      expect(tile).toHaveAttribute('aria-pressed', 'true');
      await user.click(tile);

      expect(lk.toggles['screen_share']!.toggle).toHaveBeenCalledOnce();
    });

    it('tells the person when the browser cannot share, from the tile too', async () => {
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Share screen' }));

      expect(screen.getByRole('alert')).toHaveTextContent('Screen sharing is not available');
    });

    it('does nothing when an unavailable tool is pressed', async () => {
      const { user } = renderCall();

      await user.click(screen.getByRole('button', { name: 'Goal tracker Coming soon' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('screen sharing', () => {
    const shareOf = (p: FakeParticipant) => ({
      participant: p,
      source: 'screen_share',
      publication: { isMuted: false },
    });

    it('keeps the grid when nobody shares', () => {
      inCall(me, bob);
      renderCall();

      expect(screen.queryByRole('group', { name: /screen/ })).not.toBeInTheDocument();
      expect(screen.getByRole('list', { name: 'Participants' }).className).toContain('grid-cols-2');
    });

    it("makes someone else's screen the main view, with everyone in the side strip", () => {
      inCall(me, bob);
      lk.shares = [shareOf(bob)];
      renderCall();

      const stage = screen.getByRole('group', { name: "Bob Jones's screen" });
      expect(within(stage).getByTestId('video').className).toContain('object-contain');
      // Everyone, including the sharer and you, is still visible beside it.
      expect(tileNames()).toEqual(['Alice Example (You)', 'Bob Jones']);
      expect(screen.getByRole('list', { name: 'Participants' }).className).toContain(
        'overflow-x-auto',
      );
    });

    it('uses small tiles in the strip, and an opaque name tag over the shared screen', () => {
      inCall(me, bob);
      lk.shares = [shareOf(bob)];
      const { container } = renderCall();

      expect(container.querySelector('.size-16')).toBeNull();
      expect(container.querySelectorAll('.size-10').length).toBe(2);
      const stage = screen.getByRole('group', { name: "Bob Jones's screen" });
      expect(stage.querySelector('.bg-purple-900.text-white')).not.toBeNull();
    });

    it('lays the strip out as a row on small screens and a column from the lg breakpoint', () => {
      lk.shares = [shareOf(bob)];
      inCall(me, bob);
      renderCall();

      const strip = screen.getByRole('list', { name: 'Participants' });
      expect(strip.className).toContain('flex');
      expect(strip.className).toContain('lg:flex-col');
      expect(strip.className).toContain('lg:overflow-y-auto');
      expect(strip.parentElement!.parentElement!.className).toContain(
        'lg:grid-cols-[minmax(0,1fr)_14rem]',
      );
    });

    it('lets keyboard users scroll the strip', () => {
      lk.shares = [shareOf(bob)];
      inCall(me, bob);
      renderCall();

      expect(screen.getByRole('list', { name: 'Participants' })).toHaveAttribute('tabindex', '0');
    });

    it('does not play your own screen back to you: it says you are sharing, and can stop', async () => {
      lk.enabled = { screen_share: true };
      lk.shares = [shareOf(me)];
      const { user } = renderCall();

      const stage = screen.getByRole('group', { name: 'Your screen' });
      expect(within(stage).getByText('You are sharing your screen')).toBeVisible();
      expect(within(stage).queryByTestId('video')).not.toBeInTheDocument();

      await user.click(within(stage).getByRole('button', { name: 'Stop sharing' }));
      expect(lk.toggles['screen_share']!.toggle).toHaveBeenCalledTimes(1);
    });

    it('announces the change to screen reader users', () => {
      inCall(me, bob);
      lk.shares = [shareOf(bob)];
      const { container } = renderCall();

      expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent(
        'Bob Jones is sharing their screen',
      );
    });

    it('with two shares, shows the first and lets you switch', async () => {
      inCall(me, bob);
      lk.shares = [shareOf(bob), shareOf(me)];
      const { user } = renderCall();

      expect(screen.getByRole('group', { name: "Bob Jones's screen" })).toBeVisible();
      const chooser = screen.getByRole('group', { name: 'Shared screens' });
      expect(within(chooser).getByRole('button', { name: "Bob Jones's screen" })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      await user.click(within(chooser).getByRole('button', { name: 'Your screen' }));

      expect(screen.getByRole('group', { name: 'Your screen' })).toBeVisible();
    });

    it('has no chooser for a single share', () => {
      inCall(me, bob);
      lk.shares = [shareOf(bob)];
      renderCall();

      expect(screen.queryByRole('group', { name: 'Shared screens' })).not.toBeInTheDocument();
    });

    it('returns to the grid when the share stops', async () => {
      inCall(me, bob);
      lk.shares = [shareOf(bob)];
      const { user } = renderCall();
      expect(screen.getByRole('group', { name: "Bob Jones's screen" })).toBeVisible();

      // LiveKit re-renders the screen when the share ends. A panel toggle stands in for that here.
      lk.shares = [];
      await user.click(screen.getByRole('button', { name: 'Participants' }));

      expect(screen.queryByRole('group', { name: /screen/ })).not.toBeInTheDocument();
    });

    it('dims the whole view while reconnecting', () => {
      lk.state = ConnectionState.Reconnecting;
      inCall(me, bob);
      lk.shares = [shareOf(bob)];
      renderCall();

      expect(
        screen.getByRole('group', { name: "Bob Jones's screen" }).parentElement!.parentElement!
          .className,
      ).toContain('opacity-70');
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

    it('tells someone the host removed, with no way to rejoin', async () => {
      renderCall();

      act(() => lk.roomProps.onDisconnected(DisconnectReason.PARTICIPANT_REMOVED));

      expect(
        await screen.findByRole('heading', { name: 'You were removed from the consultation' }),
      ).toBeVisible();
      expect(screen.queryByRole('link', { name: 'Rejoin' })).not.toBeInTheDocument();
    });

    it('ignores the disconnect that pressing Leave itself causes', async () => {
      renderCall();

      act(() => lk.roomProps.onDisconnected(DisconnectReason.CLIENT_INITIATED));

      expect(screen.getByTestId('room')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /disconnected|ended/ })).not.toBeInTheDocument();
    });
  });

  describe('the waiting room, for the host', () => {
    const priya = {
      participantId: 'p1',
      name: 'Priya Rao',
      guest: true,
      waitingSince: new Date().toISOString(),
    };

    it('shows the host who is waiting, on the button, to screen readers, and in the panel', async () => {
      get.mockResolvedValue({ items: [priya] });
      const { user } = renderCall({ role: 'host' });

      expect(get).toHaveBeenCalledWith('/meetings/m1/waiting', expect.anything());
      expect(await screen.findByText('Priya Rao is waiting to be admitted.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Participants, 1 waiting' }));

      const panel = screen.getByRole('dialog', { name: 'Participants' });
      expect(within(panel).getByRole('heading', { name: /Waiting to join/ })).toBeVisible();
      expect(within(panel).getByText('Priya Rao')).toBeVisible();
    });

    it('admits a person with one press, and the list follows', async () => {
      get.mockResolvedValue({ items: [priya] });
      post.mockResolvedValue(undefined);
      const { user } = renderCall({ role: 'host' });
      await user.click(await screen.findByRole('button', { name: 'Participants, 1 waiting' }));

      await user.click(screen.getByRole('button', { name: 'Admit Priya Rao' }));

      expect(post).toHaveBeenCalledWith('/meetings/m1/waiting/p1/admit');
      act(() =>
        fake.receive('waiting.left', { meetingId: 'm1', participantId: 'p1', outcome: 'admitted' }),
      );
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Participants' })).toBeVisible(),
      );
    });

    it('hears about someone who starts waiting while the panel is closed', async () => {
      const { user } = renderCall({ role: 'host' });
      await waitFor(() => expect(get).toHaveBeenCalled());
      act(() => fake.receive('connect'));
      act(() => fake.receive('waiting.joined', { meetingId: 'm1', ...priya }));

      expect(await screen.findByText('Priya Rao is waiting to be admitted.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Participants, 1 waiting' })).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'Participants, 1 waiting' }));
    });

    it('is not offered to someone who is not the host, and asks nothing for them', () => {
      renderCall({ role: 'participant' });

      expect(get).not.toHaveBeenCalled();
      expect(fake.handlers.size).toBe(0);
    });
  });

  describe('host controls', () => {
    const room = () => lk.room as FakeRoom;
    beforeEach(() => inCall(me, bob));

    it('lets the host act on another person, through the API', async () => {
      post.mockResolvedValue(undefined);
      const { user } = renderCall({ role: 'host' });
      await user.click(screen.getByRole('button', { name: 'Participants' }));

      await user.click(screen.getByRole('button', { name: 'Actions for Bob Jones' }));
      await user.click(screen.getByRole('menuitem', { name: 'Mute' }));
      await user.click(screen.getByRole('button', { name: 'Actions for Bob Jones' }));
      await user.click(screen.getByRole('menuitem', { name: 'Ask to turn camera off' }));
      await user.click(screen.getByRole('button', { name: 'Actions for Bob Jones' }));
      await user.click(screen.getByRole('menuitem', { name: 'Remove from call' }));
      expect(post).not.toHaveBeenCalledWith('/meetings/m1/participants/bob/remove');
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }),
      );

      expect(post.mock.calls.map(([path]) => path)).toEqual([
        '/meetings/m1/participants/bob/mute',
        '/meetings/m1/participants/bob/request-camera-off',
        '/meetings/m1/participants/bob/remove',
      ]);
    });

    it('says so when the server did not do it', async () => {
      post.mockRejectedValue(new ApiError(503, 'The media server could not be reached.'));
      const { user } = renderCall({ role: 'host' });
      await user.click(screen.getByRole('button', { name: 'Participants' }));

      await user.click(screen.getByRole('button', { name: 'Actions for Bob Jones' }));
      await user.click(screen.getByRole('menuitem', { name: 'Mute' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('That did not go through');
    });

    it('never shows the menu to someone who is not the host', async () => {
      const { user } = renderCall({ role: 'participant' });

      await user.click(screen.getByRole('button', { name: 'Participants' }));

      expect(screen.getByRole('dialog', { name: 'Participants' })).toHaveTextContent('Bob Jones');
      expect(screen.queryByRole('button', { name: /Actions for/ })).not.toBeInTheDocument();
    });

    it('tells a participant the host muted them, and lets them unmute', async () => {
      const { user } = renderCall({ role: 'participant' });

      act(() =>
        room().localParticipant.emit(ParticipantEvent.TrackMuted, { source: 'microphone' }),
      );

      expect(screen.getByRole('status')).toHaveTextContent('The host turned off your microphone');
      await user.click(screen.getByRole('button', { name: 'Turn on microphone' }));
      expect(lk.toggles['microphone']!.toggle).toHaveBeenCalledOnce();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('does not take their own mute button for the host', async () => {
      lk.enabled = { microphone: true };
      let finish = () => {};
      lk.toggles['microphone'] = {
        toggle: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
      };
      const { user } = renderCall({ role: 'participant' });

      // LiveKit reports the mute while the toggle is still working.
      await user.click(screen.getByRole('button', { name: 'Mute microphone' }));
      act(() =>
        room().localParticipant.emit(ParticipantEvent.TrackMuted, { source: 'microphone' }),
      );
      await act(async () => finish());

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('tells a participant the host asked them to turn their camera off', async () => {
      lk.enabled = { camera: true };
      const { user } = renderCall({ role: 'participant' });

      act(() =>
        room().emit(
          RoomEvent.DataReceived,
          new Uint8Array(),
          undefined,
          undefined,
          HOST_CAMERA_OFF_REQUEST_TOPIC,
        ),
      );

      const notice = screen.getByRole('status');
      expect(notice).toHaveTextContent('asked you to turn your camera off');
      await user.click(within(notice).getByRole('button', { name: 'Turn off camera' }));
      expect(lk.toggles['camera']!.toggle).toHaveBeenCalledOnce();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });
});
