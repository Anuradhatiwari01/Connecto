import { ApiError } from '@/lib/api/errors';

/** The API's own words, as a sentence. Its conflict messages say plainly why (in progress, ended...). */
function sentence(message: string): string {
  const text = message.trim();
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * What to tell the host when changing or cancelling a meeting is refused. Messages say what to
 * do, not what failed inside.
 */
export function messageForChangeMeetingError(error: unknown, action: 'save' | 'cancel'): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Try again.';
  switch (error.status) {
    case 0:
    case 400:
      return error.message;
    case 403:
      return 'Only the host can change this consultation.';
    case 404:
      return 'This consultation was not found. It may have been removed.';
    case 409:
      return action === 'cancel'
        ? `${sentence(error.message)} It can no longer be cancelled. End it from the call instead.`
        : `${sentence(error.message)} Your changes were not saved.`;
    case 429:
      return 'That was too many requests. Wait a minute and try again.';
    default:
      return 'Something went wrong. Try again.';
  }
}
