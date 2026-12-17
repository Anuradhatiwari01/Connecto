import { NextResponse, type NextRequest } from 'next/server';

import { SESSION_COOKIE } from '@/lib/server/session';

/** Pages and routes anyone may open. Matched exactly, so `/authors` is not public because `/auth` is. */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/auth' ||
    pathname.startsWith('/auth/') ||
    pathname === '/signed-out' ||
    // A guest has no account. The invite link is their way in, and the API checks the token.
    pathname.startsWith('/join/guest/') ||
    // API calls carry a bearer token instead of the cookie; the API checks it.
    pathname === '/api' ||
    pathname.startsWith('/api/')
  );
}

/**
 * Sends people without a session to sign in. This only looks for the cookie, so it is a
 * convenience, not the security: the API checks the token on every request, and a cookie that no
 * longer works sends the person to sign in from the page itself.
 */
export function proxy(request: NextRequest) {
  if (isPublicPath(request.nextUrl.pathname) || request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.next();
  }

  const login = request.nextUrl.clone();
  const returnTo = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  login.pathname = '/auth/login';
  login.search = `?returnTo=${encodeURIComponent(returnTo)}`;
  return NextResponse.redirect(login);
}

export const config = {
  // Skip Next's own static files; everything else goes through the check above.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
