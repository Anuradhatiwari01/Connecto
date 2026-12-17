'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  describeMediaError,
  unsupportedError,
  type DeviceKind,
  type DeviceProblem,
} from '@/lib/media/errors';

export interface DeviceOption {
  deviceId: string;
  label: string;
}

/** idle: not asked yet. off: the person turned it off. problem: it cannot be used, see `problem`. */
export type DeviceStatus = 'idle' | 'requesting' | 'live' | 'off' | 'problem';

export interface DeviceState {
  status: DeviceStatus;
  problem: DeviceProblem | null;
  stream: MediaStream | null;
  /** The person's choice, on or off, kept whether or not the device works right now. */
  wanted: boolean;
  deviceId: string | undefined;
  options: DeviceOption[];
}

function supportsMedia(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/**
 * Where a device starts: waiting for the browser's answer when media is supported, or already
 * known to be unusable when it is not (an old browser, or a page not served over https).
 */
function initial(kind: DeviceKind): DeviceState {
  const unusable = typeof navigator !== 'undefined' && !supportsMedia();
  return {
    status: unusable ? 'problem' : 'idle',
    problem: unusable ? describeMediaError(unsupportedError(), kind) : null,
    stream: null,
    wanted: true,
    deviceId: undefined,
    options: [],
  };
}

const KINDS: DeviceKind[] = ['camera', 'microphone'];

function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

/**
 * Camera and microphone for the pre-join screen. They are managed separately, so a missing
 * camera never stops the microphone from working. Turning a device off stops its tracks, which
 * puts out the browser's recording light; turning it on asks for the device again. Everything is
 * released when the screen goes away.
 */
export function useMediaPreview() {
  const [state, setState] = useState<Record<DeviceKind, DeviceState>>({
    camera: initial('camera'),
    microphone: initial('microphone'),
  });
  // The latest state, for callbacks that run later (toggle, select, retry).
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const streams = useRef<Record<DeviceKind, MediaStream | null>>({
    camera: null,
    microphone: null,
  });
  // Each request gets a number, so a slow answer that arrives after a newer request is dropped.
  const attempts = useRef<Record<DeviceKind, number>>({ camera: 0, microphone: 0 });
  const alive = useRef(false);

  const patch = useCallback((kind: DeviceKind, change: Partial<DeviceState>) => {
    setState((current) => ({ ...current, [kind]: { ...current[kind], ...change } }));
  }, []);

  const refreshDevices = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      if (!alive.current) return;
      // Before permission the browser lists devices with empty ids and labels. Skip those.
      const options = (type: MediaDeviceKind, fallback: string): DeviceOption[] =>
        list
          .filter((device) => device.kind === type && device.deviceId)
          .map((device, index) => ({
            deviceId: device.deviceId,
            label: device.label || `${fallback} ${index + 1}`,
          }));
      patch('camera', { options: options('videoinput', 'Camera') });
      patch('microphone', { options: options('audioinput', 'Microphone') });
    } catch {
      // The lists are a convenience. The default devices still work without them.
    }
  }, [patch]);

  const adopt = useCallback(
    (kind: DeviceKind, stream: MediaStream, attempt: number) => {
      streams.current[kind] = stream;
      const track = stream.getTracks()[0];
      patch(kind, {
        status: 'live',
        problem: null,
        stream,
        deviceId: track?.getSettings().deviceId ?? stateRef.current[kind].deviceId,
      });
      // A device that is unplugged while in use ends its track.
      track?.addEventListener('ended', () => {
        if (streams.current[kind] !== stream || attempts.current[kind] !== attempt) return;
        streams.current[kind] = null;
        patch(kind, {
          status: 'problem',
          stream: null,
          problem: describeMediaError({ name: 'NotFoundError' }, kind),
        });
      });
      void refreshDevices();
    },
    [patch, refreshDevices],
  );

  const acquire = useCallback(
    async (kind: DeviceKind, deviceId?: string) => {
      attempts.current[kind] += 1;
      const attempt = attempts.current[kind];
      stopStream(streams.current[kind]);
      streams.current[kind] = null;
      patch(kind, { status: 'requesting', problem: null, stream: null });
      try {
        const md = navigator.mediaDevices as MediaDevices | undefined;
        if (!md?.getUserMedia) throw unsupportedError();
        const constraint = deviceId ? { deviceId: { exact: deviceId } } : true;
        const stream = await md.getUserMedia(
          kind === 'camera' ? { video: constraint } : { audio: constraint },
        );
        if (!alive.current || attempts.current[kind] !== attempt) {
          stopStream(stream);
          return;
        }
        adopt(kind, stream, attempt);
      } catch (error) {
        if (!alive.current || attempts.current[kind] !== attempt) return;
        patch(kind, { status: 'problem', stream: null, problem: describeMediaError(error, kind) });
      }
    },
    [adopt, patch],
  );

  const release = useCallback((kind: DeviceKind) => {
    attempts.current[kind] += 1;
    stopStream(streams.current[kind]);
    streams.current[kind] = null;
  }, []);

  // First visit: one request for both, so the browser shows one prompt. If it fails, ask for each
  // on its own to find out which one is the problem.
  useEffect(() => {
    alive.current = true;
    const counters = attempts.current;
    const held = streams.current;
    const md = navigator.mediaDevices as MediaDevices | undefined;
    if (md?.getUserMedia) {
      const first = { camera: ++counters.camera, microphone: ++counters.microphone };
      md.getUserMedia({ video: true, audio: true }).then(
        (both) => {
          if (!alive.current || counters.camera !== first.camera) {
            stopStream(both);
            return;
          }
          adopt('camera', new MediaStream(both.getVideoTracks()), first.camera);
          adopt('microphone', new MediaStream(both.getAudioTracks()), first.microphone);
        },
        () => {
          if (!alive.current || counters.camera !== first.camera) return;
          for (const kind of KINDS) void acquire(kind);
        },
      );
      md.addEventListener?.('devicechange', refreshDevices);
    }
    return () => {
      alive.current = false;
      for (const kind of KINDS) {
        counters[kind] += 1;
        stopStream(held[kind]);
        held[kind] = null;
      }
      md?.removeEventListener?.('devicechange', refreshDevices);
    };
  }, [acquire, adopt, refreshDevices]);

  const toggle = useCallback(
    (kind: DeviceKind) => {
      const current = stateRef.current[kind];
      if (current.wanted && current.status !== 'problem') {
        release(kind);
        patch(kind, { wanted: false, status: 'off', stream: null, problem: null });
      } else {
        patch(kind, { wanted: true });
        void acquire(kind, current.problem?.kind === 'not-found' ? undefined : current.deviceId);
      }
    },
    [acquire, patch, release],
  );

  const select = useCallback(
    (kind: DeviceKind, deviceId: string) => {
      patch(kind, { deviceId });
      if (stateRef.current[kind].wanted) void acquire(kind, deviceId);
    },
    [acquire, patch],
  );

  const retry = useCallback(
    (kind: DeviceKind) => {
      const current = stateRef.current[kind];
      patch(kind, { wanted: true });
      // A device that was not found is gone, so fall back to the browser's default.
      void acquire(kind, current.problem?.kind === 'not-found' ? undefined : current.deviceId);
    },
    [acquire, patch],
  );

  /** Releases both devices, for the moment the person joins and the call takes over. */
  const stopAll = useCallback(() => {
    for (const kind of KINDS) {
      release(kind);
      patch(kind, { status: 'off', stream: null });
    }
  }, [patch, release]);

  return { camera: state.camera, microphone: state.microphone, toggle, select, retry, stopAll };
}
