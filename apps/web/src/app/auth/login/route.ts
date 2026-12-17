import { NextResponse, type NextRequest } from 'next/server';

import { setAttemptCookie } from '@/lib/server/cookies';
import { webEnv } from '@/lib/server/env';
import { discover, OidcError, pkcePair, randomToken } from '@/lib/server/oidc';
import { safeReturnTo } from '@/lib/server/return-to';
import { sealAttempt } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/** Starts the authorization code flow with PKCE and sends the browser to the identity provider. */
export async function GET(request: NextRequest) {
  const env = webEnv();
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get('returnTo'));

  let authorizationEndpoint: string;
  try {
    authorizationEndpoint = (await discover()).authorization_endpoint;
  } catch (error) {
    if (error instanceof OidcError) {
      return NextResponse.redirect(new URL('/auth/error?reason=unavailable', env.APP_BASE_URL));
    }
    throw error;
  }

  const { verifier, challenge } = await pkcePair();
  const state = randomToken();
  const nonce = randomToken();

  const url = new URL(authorizationEndpoint);
  url.search = new URLSearchParams({
    client_id: env.AUTH_WEB_CLIENT_ID,
    redirect_uri: `${env.APP_BASE_URL}/auth/callback`,
    response_type: 'code',
    scope: 'openid profile email',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString();

  const response = NextResponse.redirect(url);
  setAttemptCookie(response, await sealAttempt({ state, nonce, verifier, returnTo }));
  return response;
}
