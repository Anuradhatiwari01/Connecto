import type { NextResponse } from 'next/server';

import { isSecure, webEnv } from './env';
import { OIDC_COOKIE, SESSION_COOKIE } from './session';

/** HttpOnly keeps the value away from page scripts. Lax still lets the sign-in redirect arrive. */
function base() {
  return { httpOnly: true, sameSite: 'lax' as const, secure: isSecure(webEnv()) };
}

export function setSessionCookie(response: NextResponse, value: string): void {
  // No Max-Age: a session cookie that ends with the browser. The sealed value expires on its own too.
  response.cookies.set(SESSION_COOKIE, value, { ...base(), path: '/' });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, '', { ...base(), path: '/', maxAge: 0 });
}

export function setAttemptCookie(response: NextResponse, value: string): void {
  response.cookies.set(OIDC_COOKIE, value, { ...base(), path: '/auth', maxAge: 600 });
}

export function clearAttemptCookie(response: NextResponse): void {
  response.cookies.set(OIDC_COOKIE, '', { ...base(), path: '/auth', maxAge: 0 });
}
