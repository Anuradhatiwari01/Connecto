import { NextResponse, type NextRequest } from 'next/server';

import { clearSessionCookie, setSessionCookie } from '@/lib/server/cookies';
import { OidcError, refreshTokens } from '@/lib/server/oidc';
import { openSession, SESSION_COOKIE, sealSession } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' };

/**
 * Gives the page a short lived access token. The refresh token never leaves the server: it lives
 * in the encrypted cookie and is used here. The page keeps the access token in memory only.
 */
export async function GET(request: NextRequest) {
  // Only this site's own pages may ask. Browsers that send the header say where a request came from.
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE });
  }

  const session = await openSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    const response = NextResponse.json(
      { error: 'unauthenticated' },
      { status: 401, headers: NO_STORE },
    );
    clearSessionCookie(response);
    return response;
  }

  try {
    const tokens = await refreshTokens(session.refreshToken);
    const response = NextResponse.json(
      { accessToken: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 },
      { headers: NO_STORE },
    );
    // Providers may rotate the refresh token. Keep the newest, or the next refresh would fail.
    if (tokens.refresh_token !== session.refreshToken || tokens.id_token) {
      setSessionCookie(
        response,
        await sealSession({
          refreshToken: tokens.refresh_token,
          idToken: tokens.id_token ?? session.idToken,
        }),
      );
    }
    return response;
  } catch (error) {
    if (error instanceof OidcError && error.code === 'invalid_grant') {
      // The provider ended this session (signed out elsewhere, idle too long, revoked).
      const response = NextResponse.json(
        { error: 'unauthenticated' },
        { status: 401, headers: NO_STORE },
      );
      clearSessionCookie(response);
      return response;
    }
    // The provider is down or confused. Keep the session so a retry can succeed.
    return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: NO_STORE });
  }
}
