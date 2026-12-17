import { describe, expect, it } from 'vitest';

import { isSecure, parseWebEnv } from './env';

const valid = {
  AUTH_ISSUER: 'http://localhost:8080/realms/connecto/',
  WEB_SESSION_SECRET: 'x'.repeat(32),
  APP_BASE_URL: 'http://localhost:3000/',
};

describe('parseWebEnv', () => {
  it('accepts a full configuration, defaults the client id and trims trailing slashes', () => {
    expect(parseWebEnv(valid)).toEqual({
      AUTH_ISSUER: 'http://localhost:8080/realms/connecto',
      AUTH_WEB_CLIENT_ID: 'connecto-web',
      WEB_SESSION_SECRET: 'x'.repeat(32),
      APP_BASE_URL: 'http://localhost:3000',
    });
  });

  it.each(['AUTH_ISSUER', 'WEB_SESSION_SECRET', 'APP_BASE_URL'])(
    'names %s when it is missing',
    (key) => {
      expect(() => parseWebEnv({ ...valid, [key]: undefined })).toThrow(key);
    },
  );

  it('refuses a short session secret', () => {
    expect(() => parseWebEnv({ ...valid, WEB_SESSION_SECRET: 'short' })).toThrow(/at least 32/);
  });

  it('never repeats the secret in the error', () => {
    expect(() => parseWebEnv({ ...valid, WEB_SESSION_SECRET: 'short-secret-value' })).not.toThrow(
      /short-secret-value/,
    );
  });

  it('marks cookies Secure only over https', () => {
    expect(isSecure(parseWebEnv(valid))).toBe(false);
    expect(isSecure(parseWebEnv({ ...valid, APP_BASE_URL: 'https://app.example.com' }))).toBe(true);
  });
});
