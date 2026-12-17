import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeStream, FakeTrack, installFakeAudio } from '@/testing/fake-media';
import { useAudioLevel } from './use-audio-level';

const stream = (...kinds: Array<'audio' | 'video'>) =>
  new FakeStream(kinds.map((k) => new FakeTrack(k, 'd'))) as unknown as MediaStream;

describe('useAudioLevel', () => {
  let audio: ReturnType<typeof installFakeAudio>;

  beforeEach(() => {
    audio = installFakeAudio();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is 0 with no stream, or a stream with no audio, and opens no audio context', () => {
    const none = renderHook(() => useAudioLevel(null));
    const videoOnly = renderHook(() => useAudioLevel(stream('video')));

    expect(none.result.current).toBe(0);
    expect(videoOnly.result.current).toBe(0);
    expect(audio.created).toBe(0);
  });

  it('follows the loudness of the microphone, from silence to full', async () => {
    const mic = stream('audio');
    const { result } = renderHook(() => useAudioLevel(mic));

    await waitFor(() => expect(result.current).toBe(0));
    audio.level = 0.1;
    await waitFor(() => expect(result.current).toBeGreaterThan(0.3));
    audio.level = 1;
    await waitFor(() => expect(result.current).toBe(1));
    audio.level = 0;
    await waitFor(() => expect(result.current).toBe(0));
  });

  it('shares one audio context per stream and closes it afterwards', async () => {
    const mic = stream('audio');
    const { rerender, unmount } = renderHook(() => useAudioLevel(mic));
    rerender();
    rerender();

    expect(audio.created).toBe(1);
    unmount();
    expect(audio.closed).toBe(1);
  });

  it('closes the context and reads 0 when the microphone goes away', async () => {
    let current: MediaStream | null = stream('audio');
    audio.level = 1;
    const { result, rerender } = renderHook(() => useAudioLevel(current));
    await waitFor(() => expect(result.current).toBe(1));

    current = null;
    rerender();

    expect(result.current).toBe(0);
    expect(audio.closed).toBe(1);
  });

  it('does nothing in a browser with no audio API', () => {
    vi.stubGlobal('AudioContext', undefined);
    const { result } = renderHook(() => useAudioLevel(stream('audio')));

    expect(result.current).toBe(0);
  });
});
