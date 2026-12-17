import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SessionExpiredError as SessionExpiredErrorClass } from '@/lib/api/errors';
import type * as TokenModule from './token';

function tokenResponse(accessToken: string, expiresAt: number): Response {
  return new Response(JSON.stringify({ accessToken, expiresAt }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('access token store', () => {
  let tokens: typeof TokenModule;
  let SessionExpiredError: typeof SessionExpiredErrorClass;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    // The cache is module state, so each test gets a fresh module.
    vi.resetModules();
    tokens = await import('./token');
    ({ SessionExpiredError } = await import('@/lib/api/errors'));
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('asks the server with the session cookie and never caches in the browser', async () => {
    fetchMock.mockResolvedValue(tokenResponse('abc', Date.now() + 300_000));
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    await expect(tokens.getAccessToken()).resolves.toBe('abc');

    expect(fetchMock).toHaveBeenCalledWith('/auth/token', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
  });

  it('reuses a token that is not about to expire', async () => {
    fetchMock.mockResolvedValue(tokenResponse('abc', Date.now() + 300_000));

    await tokens.getAccessToken();
    vi.advanceTimersByTime(200_000);
    await expect(tokens.getAccessToken()).resolves.toBe('abc');

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refreshes 30 seconds before the token expires', async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse('old', Date.now() + 300_000))
      .mockResolvedValueOnce(tokenResponse('new', Date.now() + 600_000));

    await tokens.getAccessToken();
    vi.advanceTimersByTime(269_000);
    await expect(tokens.getAccessToken()).resolves.toBe('old');
    vi.advanceTimersByTime(2_000);
    await expect(tokens.getAccessToken()).resolves.toBe('new');

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forceRefresh skips a valid cached token', async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse('one', Date.now() + 300_000))
      .mockResolvedValueOnce(tokenResponse('two', Date.now() + 300_000));

    await tokens.getAccessToken();
    await expect(tokens.getAccessToken({ forceRefresh: true })).resolves.toBe('two');
  });

  it('clearAccessToken drops the cached token', async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse('one', Date.now() + 300_000))
      .mockResolvedValueOnce(tokenResponse('two', Date.now() + 300_000));

    await tokens.getAccessToken();
    tokens.clearAccessToken();

    await expect(tokens.getAccessToken()).resolves.toBe('two');
  });

  it('shares one request between calls made at the same time', async () => {
    fetchMock.mockResolvedValue(tokenResponse('shared', Date.now() + 300_000));

    const results = await Promise.all([
      tokens.getAccessToken(),
      tokens.getAccessToken(),
      tokens.getAccessToken({ forceRefresh: true }),
    ]);

    expect(results).toEqual(['shared', 'shared', 'shared']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('turns a 401 into SessionExpiredError and tries again next time', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(tokenResponse('back', Date.now() + 300_000));

    await expect(tokens.getAccessToken()).rejects.toBeInstanceOf(SessionExpiredError);
    await expect(tokens.getAccessToken()).resolves.toBe('back');
  });

  it('reports a server error without calling it a sign out', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));

    const error = await tokens.getAccessToken().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(SessionExpiredError);
  });

  it('reports a network failure without calling it a sign out', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const error = await tokens.getAccessToken().catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(SessionExpiredError);
    expect((error as Error).message).toMatch(/could not reach/i);
  });

  it.each([
    ['no token', { expiresAt: 1 }],
    ['a non-numeric expiry', { accessToken: 'x', expiresAt: 'soon' }],
  ])('rejects a malformed response with %s', async (_name, body) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));

    await expect(tokens.getAccessToken()).rejects.toThrow(/unexpected response/i);
  });
});
