import type { ApiErrorBody } from '@connecto/shared';

/** A failed API call. `status` is 0 when there was no response at all (offline, server down). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: ApiErrorBody,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** The token was missing or no longer valid, even after a refresh. */
  get isUnauthenticated(): boolean {
    return this.status === 401;
  }

  /** Signed in, but not allowed: for example, no organization yet. */
  get isForbidden(): boolean {
    return this.status === 403;
  }

  /** Request id from the server, for quoting to support. */
  get requestId(): string | undefined {
    return this.body?.requestId;
  }
}

/** The session is over: the identity provider no longer accepts the refresh token. */
export class SessionExpiredError extends Error {
  constructor() {
    super('Your session has ended');
    this.name = 'SessionExpiredError';
  }
}
