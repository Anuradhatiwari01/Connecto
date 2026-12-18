import { describe, expect, it, vi } from 'vitest';

import { createApiClient } from './client';
import { ApiError, SessionExpiredError } from './errors';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function setup(
  responses: Array<Response | Error | DOMException>,
  tokens: Array<string | Error> = ['t1', 't2'],
) {
  const queue = [...responses];
  const fetchMock = vi.fn(async () => {
    const next = queue.shift();
    if (!next) throw new Error('unexpected extra request');
    if (!(next instanceof Response)) throw next;
    return next;
  });
  const tokenQueue = [...tokens];
  const getToken = vi.fn(async () => {
    const next = tokenQueue.shift() ?? 'last';
    if (next instanceof Error) throw next;
    return next;
  });
  const clearToken = vi.fn();
  const onSessionExpired = vi.fn();
  const client = createApiClient({
    fetch: fetchMock as unknown as typeof fetch,
    getToken,
    clearToken,
    onSessionExpired,
  });
  return { client, fetchMock, getToken, clearToken, onSessionExpired };
}

function headersOf(fetchMock: ReturnType<typeof vi.fn>, call: number): Record<string, string> {
  return (fetchMock.mock.calls[call] as unknown as [string, RequestInit])[1].headers as Record<
    string,
    string
  >;
}

describe('createApiClient', () => {
  it('sends the bearer token to the same-origin /api prefix and returns the JSON body', async () => {
    const { client, fetchMock } = setup([json({ ok: true })]);

    await expect(client.get('/me')).resolves.toEqual({ ok: true });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/me');
    expect(init.method).toBe('GET');
    expect(headersOf(fetchMock, 0).authorization).toBe('Bearer t1');
  });

  it('sends a JSON body with a content type, and none on a bodyless call', async () => {
    const { client, fetchMock } = setup([json({}), json({})]);

    await client.post('/organizations', { name: 'Riverside' });
    await client.get('/me');

    const first = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(first[1].body).toBe('{"name":"Riverside"}');
    expect(headersOf(fetchMock, 0)['content-type']).toBe('application/json');
    const second = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(second[1].body).toBeUndefined();
    expect(headersOf(fetchMock, 1)['content-type']).toBeUndefined();
  });

  it('sends a PUT with a JSON body', async () => {
    const { client, fetchMock } = setup([json({ saved: true })]);

    await expect(client.put('/meetings/m1/notes', { text: 'hi' })).resolves.toEqual({
      saved: true,
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/meetings/m1/notes');
    expect(init.method).toBe('PUT');
    expect(init.body).toBe('{"text":"hi"}');
  });

  it('returns undefined for 204', async () => {
    const { client } = setup([new Response(null, { status: 204 })]);
    await expect(client.delete('/things/1')).resolves.toBeUndefined();
  });

  it('retries once on a 401 with a force-refreshed token', async () => {
    const { client, fetchMock, getToken, clearToken, onSessionExpired } = setup([
      json({ statusCode: 401, error: 'Unauthorized', message: 'expired' }, 401),
      json({ id: 1 }),
    ]);

    await expect(client.get('/me')).resolves.toEqual({ id: 1 });

    expect(clearToken).toHaveBeenCalledTimes(1);
    expect(getToken.mock.calls).toEqual([[{ forceRefresh: false }], [{ forceRefresh: true }]]);
    expect(headersOf(fetchMock, 0).authorization).toBe('Bearer t1');
    expect(headersOf(fetchMock, 1).authorization).toBe('Bearer t2');
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('ends the session after a second 401, and reports it only once', async () => {
    const unauthorized = () => json({ statusCode: 401, error: 'Unauthorized', message: 'no' }, 401);
    const { client, fetchMock, onSessionExpired } = setup([
      unauthorized(),
      unauthorized(),
      unauthorized(),
      unauthorized(),
    ]);

    const first = await client.get('/me').catch((e: unknown) => e);
    const second = await client.get('/me').catch((e: unknown) => e);

    expect(first).toBeInstanceOf(ApiError);
    expect((first as ApiError).isUnauthenticated).toBe(true);
    expect(second).toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('ends the session when the identity provider refuses the refresh', async () => {
    const { client, fetchMock, onSessionExpired } = setup(
      [json({ statusCode: 401, error: 'Unauthorized', message: 'expired' }, 401)],
      ['t1', new SessionExpiredError()],
    );

    const error = await client.get('/me').catch((e: unknown) => e);

    expect((error as ApiError).status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('ends the session when there is no token to begin with', async () => {
    const { client, fetchMock, onSessionExpired } = setup([], [new SessionExpiredError()]);

    await expect(client.get('/me')).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('does not treat a token endpoint outage as the end of the session', async () => {
    const outage = new Error('Could not refresh your session right now');
    const { client, onSessionExpired } = setup([], [outage]);

    await expect(client.get('/me')).rejects.toBe(outage);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('does not retry a 403, and keeps the server message and request id', async () => {
    const body = {
      statusCode: 403,
      error: 'Forbidden',
      message: 'Create an organization first',
      requestId: 'req-9',
    };
    const { client, fetchMock, getToken, onSessionExpired } = setup([json(body, 403)]);

    const error = (await client.get('/meetings').catch((e: unknown) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.isForbidden).toBe(true);
    expect(error.message).toBe('Create an organization first');
    expect(error.requestId).toBe('req-9');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('uses a generic message when the error body is not the API shape', async () => {
    const { client } = setup([new Response('<html>bad gateway</html>', { status: 502 })]);

    const error = (await client.get('/me').catch((e: unknown) => e)) as ApiError;

    expect(error.status).toBe(502);
    expect(error.message).toBe('Something went wrong. Try again.');
    expect(error.body).toBeUndefined();
  });

  it('turns a network failure into status 0', async () => {
    const { client } = setup([new TypeError('Failed to fetch')]);

    const error = (await client.get('/me').catch((e: unknown) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.message).toMatch(/could not reach the server/i);
  });

  it('lets an abort through unchanged so callers can tell it from a failure', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    const { client } = setup([abort]);

    await expect(client.get('/me')).rejects.toBe(abort);
  });
});
