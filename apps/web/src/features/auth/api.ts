import { createApiClient } from '@/lib/api/client';
import { clearAccessToken, getAccessToken } from './token';

/** Sends the browser to sign in, then back to the page it was on. */
function redirectToSignIn(): void {
  const here = `${window.location.pathname}${window.location.search}`;
  // A full page load is intended: /auth/login is a route handler that redirects off site, not a page.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/auth/login?returnTo=${encodeURIComponent(here)}`);
}

/** The API client the app uses: it attaches the token and handles a 401 for every feature. */
export const api = createApiClient({
  getToken: getAccessToken,
  clearToken: clearAccessToken,
  onSessionExpired: redirectToSignIn,
});
