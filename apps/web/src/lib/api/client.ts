import type { ApiErrorBody } from '@connecto/shared';

import { ApiError, SessionExpiredError } from './errors';

export interface TokenSource {
  /** An access token. `forceRefresh` skips any cached one. Rejects with SessionExpiredError when signed out. */
  getToken(options?: { forceRefresh?: boolean }): Promise<string>;
  clearToken(): void;
}

export interface ApiClientOptions extends TokenSource {
  /** Called once when the session cannot be recovered, to send the person to sign in. */
  onSessionExpired(): void;
  baseUrl?: string;
  fetch?: typeof fetch;
}

export interface RequestOptions {
  body?: unknown;
  signal?: AbortSignal;
}

function asBody(value: unknown): ApiErrorBody | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { statusCode, message } = value as Partial<ApiErrorBody>;
  return typeof statusCode === 'number' && typeof message === 'string'
    ? (value as ApiErrorBody)
    : undefined;
}

/**
 * Calls the API with the person's token. A 401 gets one retry with a freshly fetched token, since
 * the cached one may just have expired. If that fails too, the session is over and the person is
 * sent to sign in. A 403 is not retried: it means "signed in, but not allowed", and the caller
 * decides what to show.
 */
export function createApiClient(options: ApiClientOptions) {
  const baseUrl = options.baseUrl ?? '/api';
  let expired = false;

  const sessionOver = (): ApiError => {
    if (!expired) {
      expired = true;
      options.onSessionExpired();
    }
    return new ApiError(401, 'Your session has ended. Sign in again.');
  };

  async function send(method: string, path: string, token: string, request: RequestOptions) {
    const headers: Record<string, string> = {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
    };
    if (request.body !== undefined) headers['content-type'] = 'application/json';
    try {
      return await (options.fetch ?? fetch)(`${baseUrl}${path}`, {
        method,
        headers,
        body: request.body === undefined ? undefined : JSON.stringify(request.body),
        signal: request.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
    }
  }

  async function tokenOrExpire(forceRefresh: boolean): Promise<string> {
    try {
      return await options.getToken({ forceRefresh });
    } catch (error) {
      if (error instanceof SessionExpiredError) throw sessionOver();
      throw error;
    }
  }

  async function request<T>(
    method: string,
    path: string,
    request: RequestOptions = {},
  ): Promise<T> {
    let response = await send(method, path, await tokenOrExpire(false), request);

    if (response.status === 401) {
      options.clearToken();
      response = await send(method, path, await tokenOrExpire(true), request);
      if (response.status === 401) throw sessionOver();
    }

    if (response.ok) {
      return (response.status === 204 ? undefined : await response.json()) as T;
    }
    const body = asBody(await response.json().catch(() => null));
    throw new ApiError(response.status, body?.message ?? 'Something went wrong. Try again.', body);
  }

  return {
    get: <T>(path: string, o?: RequestOptions) => request<T>('GET', path, o),
    post: <T>(path: string, body?: unknown, o?: Omit<RequestOptions, 'body'>) =>
      request<T>('POST', path, { ...o, body }),
    put: <T>(path: string, body?: unknown, o?: Omit<RequestOptions, 'body'>) =>
      request<T>('PUT', path, { ...o, body }),
    patch: <T>(path: string, body?: unknown, o?: Omit<RequestOptions, 'body'>) =>
      request<T>('PATCH', path, { ...o, body }),
    delete: <T>(path: string, o?: RequestOptions) => request<T>('DELETE', path, o),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
