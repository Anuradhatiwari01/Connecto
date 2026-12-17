import { ApiError } from '@/lib/api/errors';
import { formatMeetingTime } from './format';

export type JoinProblemKind =
  | 'not-found'
  | 'too-early'
  | 'cancelled'
  | 'ended'
  | 'not-admitted'
  | 'denied'
  | 'offline'
  | 'unavailable';

export interface JoinProblem {
  kind: JoinProblemKind;
  title: string;
  /** Says what happened and what to do next. */
  message: string;
  /** Worth offering "Try again": the same request may work later. */
  canRetry: boolean;
}

const OPENS_AT = /opens at (\S+)/i;
/** The API's words when the host refused someone from the waiting room. */
const DENIED = /did not admit/i;

/** The refusal the API gives, for the places that learn of a denial over the socket instead. */
export const DENIED_MESSAGE = 'The host did not admit you to this meeting';

/**
 * Turns a failed join into words a person can act on. The API answers an unknown code and a
 * meeting you were not invited to with the same 404, so the message covers both.
 */
export function describeJoinProblem(error: unknown): JoinProblem {
  if (!(error instanceof ApiError)) return unavailable();

  switch (error.status) {
    case 0:
      return {
        kind: 'offline',
        title: 'No connection',
        message: error.message,
        canRetry: true,
      };
    case 404:
      return {
        kind: 'not-found',
        title: 'We cannot find this consultation',
        message:
          'Check the code or link. If it is right, ask the host to invite the email address you signed in with.',
        canRetry: false,
      };
    case 409: {
      const opensAt = OPENS_AT.exec(error.message)?.[1];
      const when = opensAt ? formatMeetingTime(opensAt) : '';
      return {
        kind: 'too-early',
        title: 'This consultation has not opened yet',
        message: when
          ? `You can join from ${when}. Come back then.`
          : 'Come back closer to the start time.',
        canRetry: true,
      };
    }
    case 410:
      return /cancel/i.test(error.message)
        ? {
            kind: 'cancelled',
            title: 'This consultation was cancelled',
            message: 'Ask the host to send you a new link.',
            canRetry: false,
          }
        : {
            kind: 'ended',
            title: 'This consultation has ended',
            message: 'It cannot be joined again. Ask the host if you need a new one.',
            canRetry: false,
          };
    case 403:
      if (DENIED.test(error.message)) {
        return {
          kind: 'denied',
          title: 'The host did not let you in',
          message: 'Ask the host if you should be in this consultation.',
          canRetry: false,
        };
      }
      return {
        kind: 'not-admitted',
        title: 'You cannot enter yet',
        message: /passcode/i.test(error.message)
          ? 'This consultation needs a passcode, which this page cannot take yet. Ask the host for help.'
          : 'The host has to let you in first. Try again in a moment.',
        canRetry: true,
      };
    default:
      return unavailable();
  }
}

function unavailable(): JoinProblem {
  return {
    kind: 'unavailable',
    title: 'Something went wrong',
    message: 'We could not check this consultation. Try again.',
    canRetry: true,
  };
}
