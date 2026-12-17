import { SessionExpiredError } from '@/lib/api/errors';

/**
 * The access token lives here, in memory, and nowhere else: not in localStorage, not in
 * sessionStorage, not in a cookie the page can read. A reload starts empty and asks the server
 * for a fresh one with the session cookie, which scripts cannot read.
 */
interface Cached {
  token: string;
  expiresAt: number;
}

/** Refresh this long before the token really expires, so a request never carries a dying one. */
const SKEW_MS = 30_000;

let cached: Cached | null = null;
let inflight: Promise<string> | null = null;

export function clearAccessToken(): void {
  cached = null;
}

async function fetchToken(): Promise<string> {
  let response: Response;
  try {
    response = await fetch('/auth/token', { cache: 'no-store', credentials: 'same-origin' });
  } catch {
    throw new Error('Could not reach the server to refresh your session');
  }
  if (response.status === 401) throw new SessionExpiredError();
  if (!response.ok) throw new Error('Could not refresh your session right now');

  const body = (await response.json()) as { accessToken?: unknown; expiresAt?: unknown };
  if (typeof body.accessToken !== 'string' || typeof body.expiresAt !== 'number') {
    throw new Error('Unexpected response while refreshing your session');
  }
  cached = { token: body.accessToken, expiresAt: body.expiresAt };
  return body.accessToken;
}

/** A valid access token. Calls made at the same time share one request. */
export function getAccessToken({
  forceRefresh = false,
}: { forceRefresh?: boolean } = {}): Promise<string> {
  if (!forceRefresh && cached && cached.expiresAt - SKEW_MS > Date.now()) {
    return Promise.resolve(cached.token);
  }
  inflight ??= fetchToken().finally(() => {
    inflight = null;
  });
  return inflight;
}
