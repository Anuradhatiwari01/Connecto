import type { Participant, TrackPublication } from 'livekit-client';

type Listener = (...args: unknown[]) => void;

/** The small part of a LiveKit participant the call screen reads, with working on/off/emit. */
export class FakeParticipant {
  private readonly listeners = new Map<string, Set<Listener>>();
  isMicrophoneEnabled: boolean;

  constructor(
    readonly identity: string,
    readonly name: string,
    readonly isLocal = false,
    mic = false,
  ) {
    this.isMicrophoneEnabled = mic;
  }

  on(event: string, listener: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
    return this;
  }

  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  emit(event: string) {
    this.listeners.get(event)?.forEach((listener) => listener());
  }

  listenerCount() {
    return [...this.listeners.values()].reduce((total, set) => total + set.size, 0);
  }

  asParticipant() {
    return this as unknown as Participant;
  }
}

/**
 * A camera track reference as useTracks returns it. Without `cameraOn` it is a placeholder: the
 * person is in the room but has no camera track.
 */
export function cameraRef(
  participant: FakeParticipant,
  options: { cameraOn?: boolean; muted?: boolean } = {},
) {
  const base = { participant, source: 'camera' };
  if (!options.cameraOn) return base;
  return {
    ...base,
    publication: { isMuted: options.muted ?? false } as unknown as TrackPublication,
  };
}
