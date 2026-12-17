import { act, renderHook } from '@testing-library/react';
import { ParticipantEvent } from 'livekit-client';
import { describe, expect, it } from 'vitest';

import { FakeParticipant } from '@/testing/fake-livekit';
import { useMicMuted } from './use-mic-muted';

describe('useMicMuted', () => {
  it('is true for someone who never turned a microphone on', () => {
    const person = new FakeParticipant('a', 'Alice');

    const { result } = renderHook(() => useMicMuted(person.asParticipant()));

    expect(result.current).toBe(true);
  });

  it('is false while the microphone is on', () => {
    const person = new FakeParticipant('a', 'Alice', false, true);

    const { result } = renderHook(() => useMicMuted(person.asParticipant()));

    expect(result.current).toBe(false);
  });

  it.each([
    ParticipantEvent.TrackMuted,
    ParticipantEvent.TrackUnmuted,
    ParticipantEvent.TrackPublished,
    ParticipantEvent.TrackUnpublished,
    ParticipantEvent.LocalTrackPublished,
    ParticipantEvent.LocalTrackUnpublished,
  ])('follows the microphone when LiveKit emits %s', (event) => {
    const person = new FakeParticipant('a', 'Alice', false, true);
    const { result } = renderHook(() => useMicMuted(person.asParticipant()));

    person.isMicrophoneEnabled = false;
    act(() => person.emit(event));
    expect(result.current).toBe(true);

    person.isMicrophoneEnabled = true;
    act(() => person.emit(event));
    expect(result.current).toBe(false);
  });

  it('stops listening when the tile goes away', () => {
    const person = new FakeParticipant('a', 'Alice');
    const { unmount } = renderHook(() => useMicMuted(person.asParticipant()));
    expect(person.listenerCount()).toBeGreaterThan(0);

    unmount();

    expect(person.listenerCount()).toBe(0);
  });
});
