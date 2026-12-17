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

/**
 * A failed toggle from the control bar. Returns null when the person just closed the screen share
 * picker, which is a choice and not a problem.
 */
export function describeToggleError(error: Error, device: DeviceKind | 'screen'): string | null {
  if (device === 'screen') {
    return error.name === 'NotAllowedError'
      ? null
      : 'We could not start screen sharing. Try again.';
  }
  return describeMediaError(error, device).message;
}
