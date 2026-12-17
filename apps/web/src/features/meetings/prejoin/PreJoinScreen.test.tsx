import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCallSession } from '@/features/call';
import { ApiError } from '@/lib/api/errors';
import { domError, installFakeMedia } from '@/testing/fake-media';
import { host, makeMeeting, renderApp } from '@/testing/app-render';
import { PreJoinScreen } from './PreJoinScreen';

const { get, post, push } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, post } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const CODE = 'k3mq-x7dp-2wzn-hb4a';
const onWaiting = vi.fn();
const joined = {
  token: 'room-token',
  url: 'wss://media.example.com',
  roomName: 'meeting-m1',
  expiresAt: '2026-12-17T12:05:00.000Z',
  meetingId: 'm1',
  role: 'participant' as const,
  status: 'admitted' as const,
};

let media: ReturnType<typeof installFakeMedia>;

async function renderReady() {
  const user = userEvent.setup();
  const view = renderApp(<PreJoinScreen code={CODE} meetingId="m1" onWaiting={onWaiting} />);
  await waitFor(() => expect(screen.getByRole('button', { name: /Microphone/ })).toBeEnabled());
  await screen.findByLabelText('Camera');
  return { user, ...view };
}

describe('PreJoinScreen', () => {
  beforeEach(() => {
    media = installFakeMedia();
    get.mockReset().mockResolvedValue(makeMeeting({ id: 'm1', title: 'Morning check-in' }));
    post.mockReset();
    push.mockReset();
    useCallSession.getState().clear();
  });
  afterEach(() => media.uninstall());

  it('shows your preview with your name, both devices on, and the meeting title', async () => {
    await renderReady();

    expect(screen.getByRole('heading', { name: 'Ready to join?' })).toBeVisible();
    expect(await screen.findByText('Morning check-in')).toBeVisible();
    expect(screen.getByLabelText('Your camera preview')).toBeInTheDocument();
    expect(screen.getByText('Alice Example')).toBeVisible();
    expect(screen.getByRole('button', { name: /Microphone/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /Camera/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(
      'You will join with your microphone on and your camera on.',
    );
  });

  it('does not mind that the meeting title cannot be loaded', async () => {
    get.mockRejectedValue(new ApiError(500, 'boom'));
    await renderReady();

    expect(screen.getByRole('heading', { name: 'Ready to join?' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('lists the devices and switches camera and microphone', async () => {
    const { user } = await renderReady();
    const camera = screen.getByLabelText('Camera');
    const mic = screen.getByLabelText('Microphone');
    expect(
      within(camera)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Front camera', 'USB camera']);
    expect(camera).toHaveValue('cam1');
    expect(mic).toHaveValue('mic1');

    await user.selectOptions(camera, 'cam2');
    await user.selectOptions(mic, 'mic2');

    await waitFor(() => expect(camera).toHaveValue('cam2'));
    await waitFor(() => expect(mic).toHaveValue('mic2'));
    expect(media.getUserMedia).toHaveBeenCalledWith({ video: { deviceId: { exact: 'cam2' } } });
    expect(media.getUserMedia).toHaveBeenCalledWith({ audio: { deviceId: { exact: 'mic2' } } });
  });

  it('mutes: the toggle shows it, the tile shows a muted tag, the meter says it is off', async () => {
    const { user } = await renderReady();
    expect(screen.getByRole('meter', { name: 'Microphone level' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Microphone/ }));

    expect(screen.getByRole('button', { name: /Microphone/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByText(', microphone off')).toBeInTheDocument();
    expect(screen.getByText('Your microphone is off.')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('microphone off and your camera on');
  });

  it('turns the camera off: the tile falls back to the purple placeholder, and the camera is released', async () => {
    const { user } = await renderReady();
    const videoTrack = media.allTracks().find((t) => t.kind === 'video')!;

    await user.click(screen.getByRole('button', { name: /Camera/ }));

    expect(screen.getByRole('button', { name: /Camera/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Your camera is off')).toBeInTheDocument();
    expect(videoTrack.stop).toHaveBeenCalled();
  });

  it('does not start the call when the host has not let them in yet: it hands over to the waiting screen', async () => {
    post.mockResolvedValue({ status: 'waiting', meetingId: 'm1' });
    const { user } = await renderReady();

    await user.click(screen.getByRole('button', { name: 'Join now' }));

    await waitFor(() => expect(onWaiting).toHaveBeenCalledTimes(1));
    expect(push).not.toHaveBeenCalled();
    expect(useCallSession.getState().session).toBeNull();
  });

  it('joins: asks the API for a fresh token, hands it and the choices to the call, releases the devices, and goes to the call', async () => {
    post.mockResolvedValue(joined);
    const { user } = await renderReady();
    await user.click(screen.getByRole('button', { name: /Camera/ })); // join with the camera off
    const tracks = media.allTracks();

    await user.click(screen.getByRole('button', { name: 'Join now' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/call/${CODE}`));
    expect(post).toHaveBeenCalledWith(`/meetings/${CODE}/join`, {});
    expect(useCallSession.getState().session).toEqual({
      meetingId: 'm1',
      code: CODE,
      role: 'participant',
      token: 'room-token',
      url: 'wss://media.example.com',
      roomName: 'meeting-m1',
      title: 'Morning check-in',
      expiresAt: '2026-12-17T12:05:00.000Z',
      micEnabled: true,
      cameraEnabled: false,
      audioDeviceId: 'mic1',
      videoDeviceId: 'cam1',
    });
    expect(tracks.every((t) => t.stop.mock.calls.length > 0)).toBe(true);
  });

  it('joins muted when the microphone was turned off', async () => {
    post.mockResolvedValue(joined);
    const { user } = await renderReady();
    await user.click(screen.getByRole('button', { name: /Microphone/ }));

    await user.click(screen.getByRole('button', { name: 'Join now' }));

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(useCallSession.getState().session).toMatchObject({
      micEnabled: false,
      cameraEnabled: true,
    });
  });

  it('disables Join while the request is in flight, so it cannot be sent twice', async () => {
    post.mockReturnValue(new Promise(() => {}));
    const { user } = await renderReady();

    await user.click(screen.getByRole('button', { name: 'Join now' }));

    expect(await screen.findByRole('button', { name: 'Joining...' })).toBeDisabled();
    expect(post).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('explains a refused join, stays on the screen and keeps the devices', async () => {
    post.mockRejectedValue(new ApiError(410, 'This meeting has ended'));
    const { user } = await renderReady();

    await user.click(screen.getByRole('button', { name: 'Join now' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This consultation has ended');
    expect(push).not.toHaveBeenCalled();
    expect(useCallSession.getState().session).toBeNull();
    expect(screen.getByRole('button', { name: 'Join now' })).toBeEnabled();
    expect(media.allTracks().every((t) => t.readyState === 'live')).toBe(true);
  });

  it('says a blocked camera is blocked, how to fix it, and lets the person join anyway', async () => {
    media.failWith.video = domError('NotAllowedError');
    post.mockResolvedValue(joined);
    const user = userEvent.setup();
    renderApp(<PreJoinScreen code={CODE} meetingId="m1" onWaiting={onWaiting} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Camera access is blocked.*address bar or settings/);
    expect(screen.getByRole('button', { name: /Camera/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Microphone/ })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('camera off');
    expect(screen.getByRole('status')).toHaveTextContent('You can still join');

    await user.click(screen.getByRole('button', { name: 'Join now' }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(useCallSession.getState().session).toMatchObject({
      micEnabled: true,
      cameraEnabled: false,
    });
  });

  it('recovers from a missing camera with Try camera again', async () => {
    media.failWith.video = domError('NotFoundError');
    const user = userEvent.setup();
    renderApp(<PreJoinScreen code={CODE} meetingId="m1" onWaiting={onWaiting} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Camera not found/);
    delete media.failWith.video;

    await user.click(screen.getByRole('button', { name: 'Try camera again' }));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Camera/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('works with no camera and no microphone at all, and says so without a retry that cannot help', async () => {
    media.uninstall();
    renderApp(<PreJoinScreen code={CODE} meetingId="m1" onWaiting={onWaiting} />);

    const alerts = await screen.findAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toHaveTextContent(/https/);
    expect(screen.queryByRole('button', { name: /again/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join now' })).toBeEnabled();
  });

  it('offers a way out', async () => {
    await renderReady();

    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/');
  });

  it('uses the signed-in name on the tile', async () => {
    renderApp(<PreJoinScreen code={CODE} meetingId="m1" onWaiting={onWaiting} />, {
      user: { ...host, name: 'Steve Rogers' },
    });

    expect(await screen.findByText('Steve Rogers')).toBeVisible();
  });
});
