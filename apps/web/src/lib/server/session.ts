import { EncryptJWT, jwtDecrypt } from 'jose';

import { webEnv } from './env';

export const SESSION_COOKIE = 'connecto_session';
export const OIDC_COOKIE = 'connecto_oidc';

/** What the session cookie holds. The access token is never stored: it is fetched when needed. */
export interface Session {
  refreshToken: string;
  /** Only used to end the identity provider's session on sign out. */
  idToken?: string;
}

/** The short lived record that ties a sign-in attempt to the browser that started it. */
export interface OidcAttempt {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
}

const SESSION_LIFETIME = '12h';
const ATTEMPT_LIFETIME = '10m';
/** Browsers drop cookies over about 4096 bytes. Leave room for the name and attributes. */
const MAX_COOKIE_VALUE = 3800;

/** One key per purpose, so a value sealed for one cookie can never be opened as the other. */
async function keyFor(purpose: string): Promise<Uint8Array> {
  const bytes = new TextEncoder().encode(`${webEnv().WEB_SESSION_SECRET}:${purpose}`);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

async function seal(purpose: string, claims: Record<string, unknown>, lifetime: string) {
  return new EncryptJWT(claims)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setExpirationTime(lifetime)
    .encrypt(await keyFor(purpose));
}

async function open(purpose: string, value: string | undefined) {
  if (!value) return null;
  try {
    const { payload } = await jwtDecrypt(value, await keyFor(purpose), {
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
    });
    return payload;
  } catch {
    // Tampered, expired or sealed with another secret: all mean "no session".
    return null;
  }
}

export async function sealSession(session: Session): Promise<string> {
  const full = await seal(
    'session',
    { rt: session.refreshToken, it: session.idToken },
    SESSION_LIFETIME,
  );
  if (full.length <= MAX_COOKIE_VALUE || !session.idToken) return full;
  // Too big for a cookie: drop the id token. Sign out then asks the provider to confirm.
  return seal('session', { rt: session.refreshToken }, SESSION_LIFETIME);
}

export async function openSession(value: string | undefined): Promise<Session | null> {
  const payload = await open('session', value);
  if (!payload || typeof payload.rt !== 'string') return null;
  return {
    refreshToken: payload.rt,
    ...(typeof payload.it === 'string' ? { idToken: payload.it } : {}),
  };
}

export function sealAttempt(attempt: OidcAttempt): Promise<string> {
  return seal('oidc', { ...attempt }, ATTEMPT_LIFETIME);
}

export async function openAttempt(value: string | undefined): Promise<OidcAttempt | null> {
  const p = await open('oidc', value);
  if (
    !p ||
    typeof p.state !== 'string' ||
    typeof p.nonce !== 'string' ||
    typeof p.verifier !== 'string' ||
    typeof p.returnTo !== 'string'
  ) {
    return null;
  }
  return { state: p.state, nonce: p.nonce, verifier: p.verifier, returnTo: p.returnTo };
}
