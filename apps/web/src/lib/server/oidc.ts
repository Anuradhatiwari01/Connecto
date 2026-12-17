import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';

import { webEnv } from './env';

const discoverySchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  jwks_uri: z.url(),
  end_session_endpoint: z.url().optional(),
});
export type Endpoints = z.infer<typeof discoverySchema>;

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  id_token: z.string().optional(),
  expires_in: z.number().positive(),
});
export type Tokens = z.infer<typeof tokenSchema>;

/** The provider refused or could not answer. `code` is the OAuth error when it gave one. */
export class OidcError extends Error {
  constructor(
    message: string,
    readonly code: 'invalid_grant' | 'unavailable' | 'invalid_response',
  ) {
    super(message);
  }
}

const REQUEST_TIMEOUT_MS = 5000;
const DISCOVERY_TTL_MS = 60 * 60 * 1000;

let discovery: { at: number; value: Promise<Endpoints> } | undefined;
let jwks: { uri: string; keys: JWTVerifyGetKey } | undefined;

export function resetOidcCache(): void {
  discovery = undefined;
  jwks = undefined;
}

async function fetchJson(
  url: string,
  init?: RequestInit,
): Promise<{ status: number; body: unknown }> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new OidcError('The identity provider could not be reached', 'unavailable');
  }
  const body: unknown = await response.json().catch(() => null);
  return { status: response.status, body };
}

/** The provider's endpoints, from its discovery document. Cached for an hour; failures are not. */
export function discover(): Promise<Endpoints> {
  const now = Date.now();
  if (discovery && now - discovery.at < DISCOVERY_TTL_MS) return discovery.value;

  const issuer = webEnv().AUTH_ISSUER;
  const value = fetchJson(`${issuer}/.well-known/openid-configuration`).then(({ status, body }) => {
    const parsed = discoverySchema.safeParse(body);
    if (status !== 200 || !parsed.success || parsed.data.issuer.replace(/\/+$/, '') !== issuer) {
      throw new OidcError(
        'The identity provider returned an unusable configuration',
        'invalid_response',
      );
    }
    return parsed.data;
  });
  discovery = { at: now, value };
  value.catch(() => {
    if (discovery?.value === value) discovery = undefined;
  });
  return value;
}

export function randomToken(bytes = 32): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');
}

/** PKCE: the verifier stays in the encrypted cookie; only its hash goes to the provider. */
export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomToken(32);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: Buffer.from(hash).toString('base64url') };
}

async function tokenRequest(params: Record<string, string>): Promise<Tokens> {
  const { token_endpoint } = await discover();
  const { status, body } = await fetchJson(token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ client_id: webEnv().AUTH_WEB_CLIENT_ID, ...params }),
  });
  if (status === 400 || status === 401) {
    const error = z.object({ error: z.string() }).safeParse(body);
    // invalid_grant covers an expired, revoked or already used code or refresh token.
    throw new OidcError(
      'The provider refused the grant',
      error.success && error.data.error === 'invalid_grant' ? 'invalid_grant' : 'invalid_response',
    );
  }
  const parsed = tokenSchema.safeParse(body);
  if (status !== 200 || !parsed.success) {
    throw new OidcError(
      'The identity provider returned an unusable token response',
      status >= 500 ? 'unavailable' : 'invalid_response',
    );
  }
  return parsed.data;
}

export function exchangeCode(code: string, verifier: string, redirectUri: string): Promise<Tokens> {
  return tokenRequest({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  });
}

export function refreshTokens(refreshToken: string): Promise<Tokens> {
  return tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
}

/** Checks the id token's signature, issuer, audience and that it answers this sign-in (nonce). */
export async function verifyIdToken(idToken: string, nonce: string): Promise<void> {
  const { jwks_uri } = await discover();
  if (jwks?.uri !== jwks_uri) {
    jwks = {
      uri: jwks_uri,
      keys: createRemoteJWKSet(new URL(jwks_uri), { timeoutDuration: REQUEST_TIMEOUT_MS }),
    };
  }
  const env = webEnv();
  const { payload } = await jwtVerify(idToken, jwks.keys, {
    issuer: env.AUTH_ISSUER,
    audience: env.AUTH_WEB_CLIENT_ID,
    // Asymmetric algorithms only, so a token cannot be "signed" with a public key as a secret.
    algorithms: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512', 'PS256', 'PS384', 'PS512'],
  });
  if (payload.nonce !== nonce) {
    throw new OidcError('The id token does not belong to this sign-in', 'invalid_response');
  }
}
