import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { domError, FakeStream, installFakeMedia, type FakeTrack } from '@/testing/fake-media';
import { useMediaPreview } from './use-media-preview';

let media: ReturnType<typeof installFakeMedia>;

beforeEach(() => {
  media = installFakeMedia();
});
afterEach(() => media.uninstall());

async function ready() {
  const hook = renderHook(() => useMediaPreview());
  await waitFor(() => {
    expect(hook.result.current.camera.status).not.toBe('requesting');
    expect(hook.result.current.camera.status).not.toBe('idle');
  });
  return hook;
}

const live = (stream: MediaStream | null) =>
  (stream as unknown as FakeStream).getTracks() as FakeTrack[];

describe('useMediaPreview', () => {
  it('asks once for camera and microphone together, then lists the devices', async () => {
    const { result } = await ready();

    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    expect(media.getUserMedia).toHaveBeenCalledWith({ video: true, audio: true });
    expect(result.current.camera).toMatchObject({ status: 'live', deviceId: 'cam1' });
    expect(result.current.microphone).toMatchObject({ status: 'live', deviceId: 'mic1' });
    expect(result.current.camera.options.map((o) => o.label)).toEqual([
      'Front camera',
      'USB camera',
    ]);
    expect(result.current.microphone.options.map((o) => o.label)).toEqual([
      'Built-in microphone',
      'Headset microphone',
    ]);
    // Video and audio are separate streams, so one can be stopped without the other.
    expect(live(result.current.camera.stream).map((t) => t.kind)).toEqual(['video']);
    expect(live(result.current.microphone.stream).map((t) => t.kind)).toEqual(['audio']);
  });

  it('names devices with no label, and skips ones with no id (before permission)', async () => {
    media.setDevices([
      { kind: 'videoinput', deviceId: '', label: '' },
      { kind: 'videoinput', deviceId: 'c9', label: '' },
      { kind: 'audioinput', deviceId: 'm9', label: '' },
    ]);
    const { result } = await ready();

    expect(result.current.camera.options).toEqual([{ deviceId: 'c9', label: 'Camera 1' }]);
    expect(result.current.microphone.options).toEqual([{ deviceId: 'm9', label: 'Microphone 1' }]);
  });

  it('stops every track when the screen goes away', async () => {
    const { unmount } = await ready();
    const tracks = media.allTracks();

    unmount();

    expect(tracks.length).toBe(2);
    expect(tracks.every((t) => t.stop.mock.calls.length > 0)).toBe(true);
  });

  it('stops a stream that arrives after the screen has gone', async () => {
    let resolve!: (stream: MediaStream) => void;
    media.getUserMedia.mockImplementationOnce(() => new Promise<MediaStream>((r) => (resolve = r)));
    const { unmount } = renderHook(() => useMediaPreview());
    unmount();

    const late = new FakeStream([
      { kind: 'video', stop: vi.fn() } as unknown as FakeTrack,
      { kind: 'audio', stop: vi.fn() } as unknown as FakeTrack,
    ]);
    await act(async () => resolve(late as unknown as MediaStream));

    for (const track of late.getTracks()) expect(track.stop).toHaveBeenCalled();
  });

  it('turning the camera off stops its tracks, and turning it on asks for the same device again', async () => {
    const { result } = await ready();
    const [cameraTrack] = live(result.current.camera.stream);

    act(() => result.current.toggle('camera'));

    expect(cameraTrack!.stop).toHaveBeenCalled();
    expect(result.current.camera).toMatchObject({ status: 'off', stream: null, wanted: false });
    expect(result.current.microphone.status).toBe('live');

    act(() => result.current.toggle('camera'));
    await waitFor(() => expect(result.current.camera.status).toBe('live'));
    expect(media.getUserMedia).toHaveBeenLastCalledWith({ video: { deviceId: { exact: 'cam1' } } });
  });

  it('muting stops the microphone, and unmuting brings it back', async () => {
    const { result } = await ready();
    const [micTrack] = live(result.current.microphone.stream);

    act(() => result.current.toggle('microphone'));
    expect(micTrack!.stop).toHaveBeenCalled();
    expect(result.current.microphone.status).toBe('off');

    act(() => result.current.toggle('microphone'));
    await waitFor(() => expect(result.current.microphone.status).toBe('live'));
    expect(media.getUserMedia).toHaveBeenLastCalledWith({ audio: { deviceId: { exact: 'mic1' } } });
  });

  it('switches camera: asks for the chosen one and lets go of the old one', async () => {
    const { result } = await ready();
    const [oldTrack] = live(result.current.camera.stream);

    act(() => result.current.select('camera', 'cam2'));

    await waitFor(() => expect(result.current.camera.status).toBe('live'));
    expect(result.current.camera.deviceId).toBe('cam2');
    expect(media.getUserMedia).toHaveBeenLastCalledWith({ video: { deviceId: { exact: 'cam2' } } });
    expect(oldTrack!.stop).toHaveBeenCalled();
  });

  it('remembers a device chosen while the camera is off, without turning it on', async () => {
    const { result } = await ready();
    act(() => result.current.toggle('camera'));
    const calls = media.getUserMedia.mock.calls.length;

    act(() => result.current.select('camera', 'cam2'));

    expect(result.current.camera).toMatchObject({ status: 'off', deviceId: 'cam2' });
    expect(media.getUserMedia).toHaveBeenCalledTimes(calls);
  });

  it('reports a blocked camera while the microphone still works', async () => {
    media.failWith.video = domError('NotAllowedError');
    const { result } = await ready();

    expect(result.current.camera.status).toBe('problem');
    expect(result.current.camera.problem?.kind).toBe('denied');
    expect(result.current.microphone.status).toBe('live');
    expect(result.current.microphone.problem).toBeNull();
  });

  it('reports a missing camera as not found, and a microphone in use as in use', async () => {
    media.failWith.video = domError('NotFoundError');
    media.failWith.audio = domError('NotReadableError');
    const { result } = await ready();

    expect(result.current.camera.problem?.kind).toBe('not-found');
    expect(result.current.microphone.problem?.kind).toBe('in-use');
  });

  it('recovers with retry once the problem is fixed', async () => {
    media.failWith.video = domError('NotAllowedError');
    const { result } = await ready();
    delete media.failWith.video;

    act(() => result.current.retry('camera'));

    await waitFor(() => expect(result.current.camera.status).toBe('live'));
    expect(result.current.camera.problem).toBeNull();
  });

  it('retries a camera that was not found with the default device, not the missing one', async () => {
    const { result } = await ready();
    act(() => result.current.select('camera', 'cam2'));
    await waitFor(() => expect(result.current.camera.status).toBe('live'));
    media.failWith.video = domError('OverconstrainedError');
    act(() => result.current.select('camera', 'gone'));
    await waitFor(() => expect(result.current.camera.problem?.kind).toBe('not-found'));
    delete media.failWith.video;

    act(() => result.current.retry('camera'));

    await waitFor(() => expect(result.current.camera.status).toBe('live'));
    expect(media.getUserMedia).toHaveBeenLastCalledWith({ video: true });
  });

  it('notices a camera being unplugged while in use', async () => {
    const { result } = await ready();

    act(() => live(result.current.camera.stream)[0]!.end());

    expect(result.current.camera).toMatchObject({ status: 'problem', stream: null });
    expect(result.current.camera.problem?.kind).toBe('not-found');
    expect(result.current.microphone.status).toBe('live');
  });

  it('refreshes the lists when a device is plugged in', async () => {
    const { result } = await ready();

    act(() =>
      media.setDevices([
        { kind: 'videoinput', deviceId: 'cam1', label: 'Front camera' },
        { kind: 'videoinput', deviceId: 'cam3', label: 'New webcam' },
        { kind: 'audioinput', deviceId: 'mic1', label: 'Built-in microphone' },
      ]),
    );

    await waitFor(() =>
      expect(result.current.camera.options.map((o) => o.label)).toEqual([
        'Front camera',
        'New webcam',
      ]),
    );
    expect(result.current.microphone.options).toHaveLength(1);
  });

  it('explains a browser that has no media support, without asking for anything', () => {
    media.uninstall();
    const { result } = renderHook(() => useMediaPreview());

    expect(result.current.camera.status).toBe('problem');
    expect(result.current.camera.problem?.kind).toBe('unsupported');
    expect(result.current.microphone.problem?.kind).toBe('unsupported');
  });

  it('stopAll lets go of both devices', async () => {
    const { result } = await ready();
    const tracks = media.allTracks();

    act(() => result.current.stopAll());

    expect(tracks.every((t) => t.stop.mock.calls.length > 0)).toBe(true);
    expect(result.current.camera.status).toBe('off');
    expect(result.current.microphone.status).toBe('off');
  });
});
