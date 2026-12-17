import { vi } from 'vitest';

/** Just enough of a MediaStreamTrack for the pre-join screen. */
export class FakeTrack {
  enabled = true;
  readyState: 'live' | 'ended' = 'live';
  stop = vi.fn(() => {
    this.readyState = 'ended';
  });
  private readonly listeners = new Set<() => void>();
  addEventListener(type: string, fn: () => void) {
    if (type === 'ended') this.listeners.add(fn);
  }
  removeEventListener(type: string, fn: () => void) {
    if (type === 'ended') this.listeners.delete(fn);
  }
  /** Simulates the device being unplugged. */
  end() {
    this.readyState = 'ended';
    this.listeners.forEach((fn) => fn());
  }
  constructor(
    readonly kind: 'audio' | 'video',
    readonly deviceId: string,
  ) {}
  getSettings() {
    return { deviceId: this.deviceId };
  }
}

export class FakeStream {
  constructor(private readonly tracks: FakeTrack[]) {}
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
}

export interface FakeDevice {
  kind: 'videoinput' | 'audioinput' | 'audiooutput';
  deviceId: string;
  label: string;
}

export function domError(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

/**
 * Installs a fake navigator.mediaDevices. `getUserMedia` records each call and every stream it
 * hands out, so tests can check that tracks are stopped. Set `failWith` to make a kind fail.
 */
export function installFakeMedia(
  initial: FakeDevice[] = [
    { kind: 'videoinput', deviceId: 'cam1', label: 'Front camera' },
    { kind: 'videoinput', deviceId: 'cam2', label: 'USB camera' },
    { kind: 'audioinput', deviceId: 'mic1', label: 'Built-in microphone' },
    { kind: 'audioinput', deviceId: 'mic2', label: 'Headset microphone' },
  ],
) {
  let devices = initial;
  const listeners = new Set<() => void>();
  const streams: FakeStream[] = [];
  const failWith: { video?: Error; audio?: Error } = {};

  const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
    const wantVideo = !!constraints.video;
    const wantAudio = !!constraints.audio;
    if (wantVideo && failWith.video) throw failWith.video;
    if (wantAudio && failWith.audio) throw failWith.audio;
    const pick = (c: MediaStreamConstraints['video' | 'audio'], fallback: string) =>
      typeof c === 'object' && c.deviceId && typeof c.deviceId === 'object' && 'exact' in c.deviceId
        ? String(c.deviceId.exact)
        : fallback;
    const tracks: FakeTrack[] = [];
    if (wantVideo) tracks.push(new FakeTrack('video', pick(constraints.video, 'cam1')));
    if (wantAudio) tracks.push(new FakeTrack('audio', pick(constraints.audio, 'mic1')));
    const stream = new FakeStream(tracks);
    streams.push(stream);
    return stream as unknown as MediaStream;
  });

  const mediaDevices = {
    getUserMedia,
    enumerateDevices: vi.fn(async () => devices),
    addEventListener: (type: string, fn: () => void) => {
      if (type === 'devicechange') listeners.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      if (type === 'devicechange') listeners.delete(fn);
    },
  };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: mediaDevices });
  // jsdom has no MediaStream. The fake takes a list of tracks, like the real constructor.
  vi.stubGlobal('MediaStream', FakeStream);

  return {
    getUserMedia,
    streams,
    failWith,
    /** Every track handed out so far, in order. */
    allTracks: () => streams.flatMap((s) => s.getTracks()),
    setDevices(next: FakeDevice[]) {
      devices = next;
      listeners.forEach((fn) => fn());
    },
    uninstall() {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
      vi.unstubAllGlobals();
    },
  };
}

/** A fake AudioContext whose microphone level is set by the test, 0 to 1. */
export function installFakeAudio() {
  const state = { level: 0, closed: 0, created: 0 };

  class FakeAnalyser {
    fftSize = 256;
    get frequencyBinCount() {
      return this.fftSize / 2;
    }
    getByteTimeDomainData(data: Uint8Array) {
      // Alternating samples around the 128 midpoint, with an amplitude of `level`.
      for (let i = 0; i < data.length; i += 1) {
        data[i] = Math.round(128 + (i % 2 === 0 ? 1 : -1) * state.level * 127);
      }
    }
  }

  class FakeAudioContext {
    state: 'running' | 'suspended' | 'closed' = 'running';
    constructor() {
      state.created += 1;
    }
    createAnalyser() {
      return new FakeAnalyser();
    }
    createMediaStreamSource() {
      return { connect: vi.fn(), disconnect: vi.fn() };
    }
    resume = vi.fn(async () => undefined);
    close = vi.fn(async () => {
      this.state = 'closed';
      state.closed += 1;
    });
  }

  vi.stubGlobal('AudioContext', FakeAudioContext);
  return state;
}
