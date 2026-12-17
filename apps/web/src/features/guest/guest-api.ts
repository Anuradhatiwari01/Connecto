import type { ApiErrorBody } from '@connecto/shared';

import { ApiError } from '@/lib/api/errors';

/** Mirrors the API's GuestJoinResponseDto. */
export interface GuestJoinResponse {
  /** LiveKit access token for this one room, valid for a few minutes. */
  token: string;
  url: string;
  roomName: string;
  expiresAt: string;
  meetingId: string;
  role: 'participant';
  /** Opens this meeting's chat and nothing else. */
  guestToken: string;
  guestTokenExpiresAt: string;
  /** The guest's identity in the room, and in chat as `guest:<id>`. */
  participantId: string;
}

function asBody(value: unknown): ApiErrorBody | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { statusCode, message } = value as Partial<ApiErrorBody>;
  return typeof statusCode === 'number' && typeof message === 'string'
    ? (value as ApiErrorBody)
    : undefined;
}

/**
 * Joins with an invite token. This route is public: there is no session to attach, and the token
 * and the name go in the body, never the address or the logs of this app.
 */
export async function joinAsGuest(
  inviteToken: string,
  name: string,
  signal?: AbortSignal,
): Promise<GuestJoinResponse> {
  let response: Response;
  try {
    response = await fetch('/api/meetings/join/guest', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ token: inviteToken, name }),
      cache: 'no-store',
      credentials: 'omit',
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  }
  // 202 means the host has not admitted the guest yet and there is no media token. Until the
  // waiting-room screens exist, it reads like the members' "waiting" answer.
  if (response.status === 202) {
    throw new ApiError(403, 'Waiting for the host to admit you');
  }
  if (response.ok) return (await response.json()) as GuestJoinResponse;
  const body = asBody(await response.json().catch(() => null));
  throw new ApiError(response.status, body?.message ?? 'Something went wrong. Try again.', body);
}
