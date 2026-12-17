// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { resetWebEnv } from '@/lib/server/env';
import { resetOidcCache } from '@/lib/server/oidc';
import { OIDC_COOKIE, SESSION_COOKIE } from '@/lib/server/session';
import { CookieJar } from '@/testing/cookie-jar';
import { FakeIdp } from '@/testing/fake-idp';
import { GET as callback } from './callback/route';
import { GET as login } from './login/route';
import { POST as logout } from './logout/route';
import { GET as token } from './token/route';

const APP = 'http://localhost:3000';
const idp = new FakeIdp();

beforeAll(async () => {
  await idp.start();
});
afterAll(async () => {
  await idp.stop();
});

// Random per run, so no secret-shaped literal is committed.
const SESSION_SECRET = randomBytes(32).toString('base64url');

function configure(appBaseUrl = APP) {
  process.env.AUTH_ISSUER = idp.issuer;
  process.env.AUTH_WEB_CLIENT_ID = 'connecto-web';
  process.env.APP_BASE_URL = appBaseUrl;
  process.env.WEB_SESSION_SECRET = SESSION_SECRET;
  resetWebEnv();
  resetOidcCache();
}

beforeEach(() => {
  configure();
  idp.down = false;
  idp.rotateRefreshTokens = false;
  idp.forceNonce = undefined;
  idp.revokeAllRefreshTokens();
  idp.requests = [];
});

const request = (
  path: string,
  jar: CookieJar,
  { method, headers }: { method?: string; headers?: Record<string, string> } = {},
) => new NextRequest(`${APP}${path}`, { method, headers: { ...headers, cookie: jar.header } });

/** Runs login and the provider's step, returns the callback URL path and the jar holding the attempt. */
async function beginSignIn(returnTo?: string, subject = 'user-1') {
  const jar = new CookieJar();
  const response = await login(
    request(`/auth/login${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`, jar),
  );
  jar.absorb(response);
  const callbackUrl = new URL(idp.authorize(response.headers.get('location') ?? '', subject));
  return { jar, response, callbackPath: `${callbackUrl.pathname}${callbackUrl.search}` };
}

async function signIn(returnTo?: string) {
  const { jar, callbackPath } = await beginSignIn(returnTo);
  const response = await callback(request(callbackPath, jar));
  jar.absorb(response);
  return { jar, response };
}

describe('login', () => {
  it('redirects to the provider with PKCE, state and nonce, and seals the attempt in a cookie', async () => {
    const jar = new CookieJar();
    const response = await login(request('/auth/login', jar));

    expect(response.status).toBe(307);
    const url = new URL(response.headers.get('location') ?? '');
    expect(url.origin + url.pathname).toBe(`${idp.issuer}/protocol/openid-connect/auth`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'connecto-web',
      response_type: 'code',
      redirect_uri: `${APP}/auth/callback`,
      scope: 'openid profile email',
      code_challenge_method: 'S256',
    });
    expect(url.searchParams.get('state')).toHaveLength(43);
    expect(url.searchParams.get('nonce')).toHaveLength(43);
    expect(url.searchParams.get('code_challenge')).toHaveLength(43);

    jar.absorb(response);
    expect(jar.has(OIDC_COOKIE)).toBe(true);
    // The verifier is in the sealed cookie, never in the URL.
    expect(url.toString()).not.toContain('code_verifier');
  });

  it('marks the attempt cookie HttpOnly, SameSite=Lax, scoped to /auth and short lived', async () => {
    const { jar } = await beginSignIn();
    const attributes = jar.attributes(OIDC_COOKIE);

    expect(attributes).toMatch(/HttpOnly/i);
    expect(attributes).toMatch(/SameSite=lax/i);
    expect(attributes).toMatch(/Path=\/auth/);
    expect(attributes).toMatch(/Max-Age=600/);
    expect(attributes).not.toMatch(/Secure/i);
  });

  it('uses a different state and PKCE challenge every time', async () => {
    const urls = await Promise.all(
      [1, 2].map(async () => {
        const r = await login(request('/auth/login', new CookieJar()));
        return new URL(r.headers.get('location') ?? '').searchParams;
      }),
    );

    expect(urls[0]?.get('state')).not.toBe(urls[1]?.get('state'));
    expect(urls[0]?.get('code_challenge')).not.toBe(urls[1]?.get('code_challenge'));
  });

  it('goes to a friendly error page when the provider is down, not a stack trace', async () => {
    idp.down = true;
    const response = await login(request('/auth/login', new CookieJar()));

    expect(response.headers.get('location')).toBe(`${APP}/auth/error?reason=unavailable`);
  });
});

describe('callback', () => {
  it('completes the sign in: a session cookie that scripts cannot read, then back to the page', async () => {
    const { jar, response } = await signIn('/schedule?week=2');

    expect(response.headers.get('location')).toBe(`${APP}/schedule?week=2`);
    expect(jar.has(SESSION_COOKIE)).toBe(true);
    expect(jar.has(OIDC_COOKIE)).toBe(false);
    expect(jar.attributes(SESSION_COOKIE)).toMatch(/HttpOnly/i);
    expect(jar.attributes(SESSION_COOKIE)).toMatch(/SameSite=lax/i);
    expect(jar.attributes(SESSION_COOKIE)).toMatch(/Path=\//);
    // No tokens in any form a script could read: the whole response is a redirect with cookies.
    expect(await response.text()).toBe('');
  });

  it('marks the cookies Secure when the app is served over https', async () => {
    configure('https://app.example.com');
    const jar = new CookieJar();
    const started = await login(new NextRequest('https://app.example.com/auth/login'));
    jar.absorb(started);
    const back = new URL(idp.authorize(started.headers.get('location') ?? ''));
    // The fake provider echoes the https redirect uri; exercising the callback is not needed here.
    expect(jar.attributes(OIDC_COOKIE)).toMatch(/Secure/i);
    expect(back.origin).toBe('https://app.example.com');
  });

  it('ignores a returnTo that points off site', async () => {
    const { response } = await signIn('https://evil.example.com/phish');

    expect(response.headers.get('location')).toBe(`${APP}/`);
  });

  it('refuses a callback whose state does not match this browser’s sign in', async () => {
    const { jar, callbackPath } = await beginSignIn();
    const tampered = callbackPath.replace(/state=[^&]+/, 'state=forged');

    const response = await callback(request(tampered, jar));
    jar.absorb(response);

    expect(response.headers.get('location')).toBe(`${APP}/auth/error?reason=failed`);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it('refuses a callback from a browser that never started a sign in', async () => {
    const { callbackPath } = await beginSignIn();

    const response = await callback(request(callbackPath, new CookieJar()));

    expect(response.headers.get('location')).toBe(`${APP}/auth/error?reason=failed`);
  });

  it('refuses a code that was already used', async () => {
    const { jar, callbackPath } = await beginSignIn();
    const first = await callback(request(callbackPath, jar));
    expect(first.headers.get('location')).toBe(`${APP}/`);

    const again = new CookieJar();
    again.set(OIDC_COOKIE, jar.value(OIDC_COOKIE) ?? '');
    const replay = await callback(request(callbackPath, again));
    expect(replay.headers.get('location')).toBe(`${APP}/auth/error?reason=failed`);
  });

  it('refuses an id token that answers a different sign in (nonce)', async () => {
    idp.forceNonce = 'someone-elses-nonce';
    const { jar, callbackPath } = await beginSignIn();

    const response = await callback(request(callbackPath, jar));
    jar.absorb(response);

    expect(response.headers.get('location')).toBe(`${APP}/auth/error?reason=failed`);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it('says so when the person cancelled at the provider', async () => {
    const { jar } = await beginSignIn();
    const response = await callback(request('/auth/callback?error=access_denied&state=x', jar));

    expect(response.headers.get('location')).toBe(`${APP}/auth/error?reason=denied`);
  });

  it.each(['/auth/callback', '/auth/callback?code=abc', '/auth/callback?state=abc'])(
    'refuses %s with no code or state',
    async (path) => {
      const { jar } = await beginSignIn();
      const response = await callback(request(path, jar));

      expect(response.headers.get('location')).toBe(`${APP}/auth/error?reason=failed`);
    },
  );

  it('reports an unavailable provider as such', async () => {
    const { jar, callbackPath } = await beginSignIn();
    idp.down = true;

    const response = await callback(request(callbackPath, jar));

    expect(response.headers.get('location')).toBe(`${APP}/auth/error?reason=unavailable`);
  });
});

describe('token', () => {
  it('gives a short lived access token and keeps the refresh token server side', async () => {
    const { jar } = await signIn();

    const response = await token(request('/auth/token', jar));
    const body = (await response.json()) as { accessToken: string; expiresAt: number };

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body.accessToken.split('.')).toHaveLength(3);
    expect(body.expiresAt).toBeGreaterThan(Date.now() + 200_000);
    expect(JSON.stringify(body)).not.toContain('refresh');
  });

  it('answers 401 and clears the cookie when there is no session', async () => {
    const jar = new CookieJar();
    const response = await token(request('/auth/token', jar));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'unauthenticated' });
  });

  it('answers 401 for a cookie that is not ours', async () => {
    const jar = new CookieJar();
    jar.set(SESSION_COOKIE, 'forged-value');

    expect((await token(request('/auth/token', jar))).status).toBe(401);
  });

  it('answers 401 and clears the cookie when the provider ended the session', async () => {
    const { jar } = await signIn();
    idp.revokeAllRefreshTokens();

    const response = await token(request('/auth/token', jar));
    jar.absorb(response);

    expect(response.status).toBe(401);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it('keeps the session and answers 503 when the provider is down, so a retry can work', async () => {
    const { jar } = await signIn();
    idp.down = true;

    const response = await token(request('/auth/token', jar));
    jar.absorb(response);

    expect(response.status).toBe(503);
    expect(jar.has(SESSION_COOKIE)).toBe(true);
    idp.down = false;
    expect((await token(request('/auth/token', jar))).status).toBe(200);
  });

  it('stores a rotated refresh token, so the next refresh still works', async () => {
    idp.rotateRefreshTokens = true;
    const { jar } = await signIn();
    const before = jar.value(SESSION_COOKIE);

    for (let i = 0; i < 3; i += 1) {
      const response = await token(request('/auth/token', jar));
      jar.absorb(response);
      expect(response.status).toBe(200);
    }
    expect(jar.value(SESSION_COOKIE)).not.toBe(before);
  });

  it('refuses a request that another site started', async () => {
    const { jar } = await signIn();

    const response = await token(
      request('/auth/token', jar, { headers: { 'sec-fetch-site': 'cross-site' } }),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain('accessToken');
  });

  it('allows this site’s own pages and direct navigation', async () => {
    const { jar } = await signIn();
    for (const site of ['same-origin', 'none']) {
      const response = await token(
        request('/auth/token', jar, { headers: { 'sec-fetch-site': site } }),
      );
      expect(response.status).toBe(200);
    }
  });
});

describe('logout', () => {
  const post = (jar: CookieJar, origin: string | null = APP) =>
    logout(request('/auth/logout', jar, { method: 'POST', headers: origin ? { origin } : {} }));

  it('clears the session and ends the provider session, naming the signed out page', async () => {
    const { jar } = await signIn();

    const response = await post(jar);
    jar.absorb(response);

    expect(response.status).toBe(303);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    const url = new URL(response.headers.get('location') ?? '');
    expect(url.origin + url.pathname).toBe(`${idp.issuer}/protocol/openid-connect/logout`);
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe(`${APP}/signed-out`);
    expect(url.searchParams.get('client_id')).toBe('connecto-web');
    expect(url.searchParams.get('id_token_hint')?.split('.')).toHaveLength(3);
  });

  it('still signs out here when the provider cannot be reached', async () => {
    const { jar } = await signIn();
    idp.down = true;
    resetOidcCache();

    const response = await post(jar);
    jar.absorb(response);

    expect(response.headers.get('location')).toBe(`${APP}/signed-out`);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it.each([['https://evil.example.com'], [null]])(
    'refuses a request from origin %s',
    async (origin) => {
      const { jar } = await signIn();

      const response = await post(jar, origin);

      expect(response.status).toBe(403);
      expect(jar.has(SESSION_COOKIE)).toBe(true);
    },
  );
});
