import { MediaDeviceFailure } from 'livekit-client';
import { describe, expect, it } from 'vitest';

import { describeDeviceFailure, describeToggleError } from './device-problem';

describe('describeDeviceFailure', () => {
  it('says a blocked microphone is blocked, in the same words as pre-join', () => {
    expect(describeDeviceFailure(MediaDeviceFailure.PermissionDenied, 'audioinput')).toMatch(
      /^Microphone access is blocked/,
    );
  });

  it('says a missing camera is not found, in the words DESIGN.md gives', () => {
    expect(describeDeviceFailure(MediaDeviceFailure.NotFound, 'videoinput')).toBe(
      'Camera not found. Check that it is connected and allowed in your browser settings.',
    );
  });

  it('says a device in use by another app is in use', () => {
    expect(describeDeviceFailure(MediaDeviceFailure.DeviceInUse, 'audioinput')).toMatch(
      /^Microphone is in use by another app/,
    );
  });

  it('is generic, and still retryable, for anything else', () => {
    expect(describeDeviceFailure(MediaDeviceFailure.Other, 'videoinput')).toBe(
      'We could not start your camera. Try again.',
    );
    expect(describeDeviceFailure(undefined, undefined)).toBe(
      'We could not start your camera. Try again.',
    );
  });
});

describe('describeToggleError', () => {
  const named = (name: string) => Object.assign(new Error(name), { name });

  it('explains a camera or microphone that would not start', () => {
    expect(describeToggleError(named('NotAllowedError'), 'camera')).toMatch(
      /^Camera access is blocked/,
    );
    expect(describeToggleError(named('NotFoundError'), 'microphone')).toMatch(
      /^Microphone not found/,
    );
  });

  it('says nothing when someone closes the screen share picker, which is a choice', () => {
    expect(describeToggleError(named('NotAllowedError'), 'screen')).toBeNull();
  });

  it('says something for a real screen share failure', () => {
    expect(describeToggleError(named('NotReadableError'), 'screen')).toBe(
      'We could not start screen sharing. Try again.',
    );
  });
});
