import { MediaDeviceFailure } from 'livekit-client';

import { describeMediaError, type DeviceKind } from '@/lib/media/errors';

const KIND: Record<string, DeviceKind> = { audioinput: 'microphone', videoinput: 'camera' };

/** LiveKit reports a failed camera or microphone as a code. Say it in the same words as pre-join. */
export function describeDeviceFailure(
  failure: MediaDeviceFailure | undefined,
  deviceKind: MediaDeviceKind | undefined,
): string {
  const device = (deviceKind && KIND[deviceKind]) || 'camera';
  const name =
    failure === MediaDeviceFailure.PermissionDenied
      ? 'NotAllowedError'
      : failure === MediaDeviceFailure.NotFound
        ? 'NotFoundError'
        : failure === MediaDeviceFailure.DeviceInUse
          ? 'NotReadableError'
          : '';
  return describeMediaError({ name }, device).message;
}

export const SCREEN_SHARE_UNSUPPORTED =
  'Screen sharing is not available in this browser. Open Connecto on a computer to share your screen.';

/**
 * A failed toggle from the control bar. The browser reports "you closed the picker" and "something
 * is blocking screen recording" as the same error, so the screen share message covers both.
 */
export function describeToggleError(error: Error, device: DeviceKind | 'screen'): string {
  if (device === 'screen') {
    return error.name === 'NotAllowedError'
      ? 'Screen sharing did not start. You may have closed the picker, or your browser or computer is blocking screen recording. Allow it in your settings, then try again.'
      : 'We could not start screen sharing. Try again.';
  }
  return describeMediaError(error, device).message;
}
