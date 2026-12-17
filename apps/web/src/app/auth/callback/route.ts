import { timingSafeEqual } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';

import { clearAttemptCookie, setSessionCookie } from '@/lib/server/cookies';
import { webEnv } from '@/lib/server/env';
import { exchangeCode, OidcError, verifyIdToken } from '@/lib/server/oidc';
import { OIDC_COOKIE, openAttempt, sealSession } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Where the identity provider sends the browser back. Trades the code for tokens. */
export async function GET(request: NextRequest) {
  const env = webEnv();
  const fail = (reason: 'denied' | 'failed' | 'unavailable') => {
    const response = NextResponse.redirect(
      new URL(`/auth/error?reason=${reason}`, env.APP_BASE_URL),
    );
    clearAttemptCookie(response);
    return response;
  };

  const params = request.nextUrl.searchParams;
  if (params.get('error')) {
    return fail(params.get('error') === 'access_denied' ? 'denied' : 'failed');
  }
  const code = params.get('code');
  const state = params.get('state');
  const attempt = await openAttempt(request.cookies.get(OIDC_COOKIE)?.value);
  // The state in the URL must match the one sealed in this browser's cookie, or the response
  // answers a sign-in this browser never started.
  if (!code || !state || !attempt || !sameSecret(state, attempt.state)) {
    return fail('failed');
  }

  try {
    const tokens = await exchangeCode(code, attempt.verifier, `${env.APP_BASE_URL}/auth/callback`);
    if (!tokens.id_token) return fail('failed');
    await verifyIdToken(tokens.id_token, attempt.nonce);

    const response = NextResponse.redirect(new URL(attempt.returnTo, env.APP_BASE_URL));
    clearAttemptCookie(response);
    setSessionCookie(
      response,
      await sealSession({ refreshToken: tokens.refresh_token, idToken: tokens.id_token }),
    );
    return response;
  } catch (error) {
    // Nothing the provider or the token said is shown or logged: it may carry personal data.
    return fail(
      error instanceof OidcError && error.code === 'unavailable' ? 'unavailable' : 'failed',
    );
  }
}
