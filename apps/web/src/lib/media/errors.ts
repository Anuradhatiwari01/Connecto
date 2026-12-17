export type DeviceKind = 'camera' | 'microphone';
export type DeviceProblemKind = 'denied' | 'not-found' | 'in-use' | 'unsupported' | 'unknown';

export interface DeviceProblem {
  kind: DeviceProblemKind;
  /** Says what happened and what to do, in the words DESIGN.md section 9 asks for. */
  message: string;
}

const NOUN: Record<DeviceKind, string> = { camera: 'Camera', microphone: 'Microphone' };

function nameOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name: unknown }).name)
    : '';
}

/** Turns a getUserMedia failure into a message a non-technical person can act on. */
export function describeMediaError(error: unknown, device: DeviceKind): DeviceProblem {
  const noun = NOUN[device];
  const lower = noun.toLowerCase();

  switch (nameOf(error)) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return {
        kind: 'denied',
        message: `${noun} access is blocked. Allow ${lower} access for this site in your browser's address bar or settings, then try again.`,
      };
    // OverconstrainedError: the chosen device is gone, which is the same as not being found.
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return {
        kind: 'not-found',
        message: `${noun} not found. Check that it is connected and allowed in your browser settings.`,
      };
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return {
        kind: 'in-use',
        message: `${noun} is in use by another app. Close that app, then try again.`,
      };
    case 'UnsupportedError':
      return {
        kind: 'unsupported',
        message:
          'This browser cannot use your camera and microphone here. Open Connecto over https in an up-to-date browser.',
      };
    default:
      return { kind: 'unknown', message: `We could not start your ${lower}. Try again.` };
  }
}

/** An error for a browser with no media support, in the same shape getUserMedia failures have. */
export function unsupportedError(): Error {
  const error = new Error('Media devices are not available');
  error.name = 'UnsupportedError';
  return error;
}
