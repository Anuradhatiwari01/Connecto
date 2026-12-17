import { NextResponse, type NextRequest } from 'next/server';

import { clearSessionCookie } from '@/lib/server/cookies';
import { webEnv } from '@/lib/server/env';
import { discover } from '@/lib/server/oidc';
import { openSession, SESSION_COOKIE } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/**
 * Signs out: forgets the session here, then ends the identity provider's session too, so
 * the next sign-in asks for a password again. POST only, so another site cannot sign someone
 * out with a link or an image.
 */
export async function POST(request: NextRequest) {
  const env = webEnv();
  if (request.headers.get('origin') !== new URL(env.APP_BASE_URL).origin) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const session = await openSession(request.cookies.get(SESSION_COOKIE)?.value);
  const signedOut = new URL('/signed-out', env.APP_BASE_URL);

  let destination = signedOut;
  try {
    const { end_session_endpoint } = await discover();
    if (end_session_endpoint) {
      destination = new URL(end_session_endpoint);
      destination.searchParams.set('client_id', env.AUTH_WEB_CLIENT_ID);
      destination.searchParams.set('post_logout_redirect_uri', signedOut.toString());
      if (session?.idToken) destination.searchParams.set('id_token_hint', session.idToken);
    }
  } catch {
    // If the provider is unreachable we still sign out here and land on the signed-out page.
  }

  // 303 turns the POST into a GET on the destination.
  const response = NextResponse.redirect(destination, 303);
  clearSessionCookie(response);
  return response;
}
