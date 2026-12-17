// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetWebEnv } from './env';
import { openAttempt, openSession, sealAttempt, sealSession } from './session';

// Random per run, so no secret-shaped literal is committed.
const newSecret = () => randomBytes(32).toString('base64url');
const secret = newSecret();

beforeEach(() => {
  process.env.AUTH_ISSUER = 'http://localhost:8080/realms/connecto';
  process.env.APP_BASE_URL = 'http://localhost:3000';
  process.env.WEB_SESSION_SECRET = secret;
  resetWebEnv();
});

describe('session cookie', () => {
  it('round trips and is not readable without the secret', async () => {
    const value = await sealSession({ refreshToken: 'refresh-abc', idToken: 'id-xyz' });

    expect(value).not.toContain('refresh-abc');
    expect(Buffer.from(value.split('.')[1] ?? '', 'base64url').toString()).not.toContain('refresh');
    expect(await openSession(value)).toEqual({ refreshToken: 'refresh-abc', idToken: 'id-xyz' });
  });

  it('is refused when tampered with', async () => {
    const value = await sealSession({ refreshToken: 'r' });
    const parts = value.split('.');
    // The first character always carries data. The last ones can end in unused bits, or already be "AA".
    const ciphertext = parts[3] ?? '';
    parts[3] = `${ciphertext.startsWith('A') ? 'B' : 'A'}${ciphertext.slice(1)}`;

    expect(await openSession(parts.join('.'))).toBeNull();
  });

  it('is refused under another secret', async () => {
    const value = await sealSession({ refreshToken: 'r' });
    process.env.WEB_SESSION_SECRET = newSecret();
    resetWebEnv();

    expect(await openSession(value)).toBeNull();
  });

  it.each([undefined, '', 'garbage', 'a.b.c.d.e'])('treats %j as no session', async (value) => {
    expect(await openSession(value)).toBeNull();
  });

  it('keeps the cookie under the browser limit by dropping the id token when needed', async () => {
    const huge = 'x'.repeat(5000);
    const value = await sealSession({ refreshToken: 'refresh-abc', idToken: huge });

    expect(value.length).toBeLessThan(3800);
    expect(await openSession(value)).toEqual({ refreshToken: 'refresh-abc' });
  });

  it('cannot be opened as a sign in attempt, or the reverse', async () => {
    const session = await sealSession({ refreshToken: 'r' });
    const attempt = await sealAttempt({ state: 's', nonce: 'n', verifier: 'v', returnTo: '/' });

    expect(await openAttempt(session)).toBeNull();
    expect(await openSession(attempt)).toBeNull();
    expect(await openAttempt(attempt)).toEqual({
      state: 's',
      nonce: 'n',
      verifier: 'v',
      returnTo: '/',
    });
  });
});
