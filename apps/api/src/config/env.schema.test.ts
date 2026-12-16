import { describe, expect, it } from 'vitest';

import { EnvValidationError, validateEnv } from './env.schema';

const valid = {
  APP_BASE_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://user:pw@localhost:5432/connecto',
  REDIS_URL: 'redis://localhost:6379',
  AUTH_ISSUER: 'https://idp.example.com/',
  AUTH_AUDIENCE: 'connecto-api',
  AUTH_JWKS_URL: 'https://idp.example.com/.well-known/jwks.json',
  LIVEKIT_URL: 'wss://media.example.com',
  LIVEKIT_API_KEY: 'api-key-id',
  LIVEKIT_API_SECRET: 'a'.repeat(32),
};

function problemsFor(raw: Record<string, unknown>): string[] {
  try {
    validateEnv(raw);
  } catch (error) {
    if (error instanceof EnvValidationError) {
      return error.problems;
    }
    throw error;
  }
  return [];
}

describe('validateEnv', () => {
  it('returns typed config with defaults for optional values', () => {
    expect(validateEnv(valid)).toMatchObject({
      NODE_ENV: 'development',
      API_HOST: '127.0.0.1',
      API_PORT: 4000,
      LOG_LEVEL: 'info',
      DATABASE_URL: valid.DATABASE_URL,
    });
  });

  it('coerces the port from a string', () => {
    expect(validateEnv({ ...valid, API_PORT: '8080' }).API_PORT).toBe(8080);
  });

  it.each([
    'APP_BASE_URL',
    'DATABASE_URL',
    'REDIS_URL',
    'AUTH_ISSUER',
    'AUTH_AUDIENCE',
    'AUTH_JWKS_URL',
    'LIVEKIT_URL',
    'LIVEKIT_API_KEY',
    'LIVEKIT_API_SECRET',
  ])('fails fast and names %s when it is missing', (name) => {
    const rest = Object.entries(valid).filter(([key]) => key !== name);
    expect(problemsFor(Object.fromEntries(rest))).toEqual([`${name}: is required`]);
  });

  it('defaults the organization and role claim names', () => {
    expect(validateEnv(valid)).toMatchObject({ AUTH_ORG_CLAIM: 'org_id', AUTH_ROLE_CLAIM: 'role' });
  });

  it('requires an https key set URL in production only', () => {
    const insecure = { ...valid, AUTH_JWKS_URL: 'http://idp.internal/jwks' };

    expect(problemsFor(insecure)).toEqual([]);
    expect(problemsFor({ ...insecure, NODE_ENV: 'production' })).toEqual([
      'AUTH_JWKS_URL: must use https in production',
    ]);
  });

  it('defaults the media token lifetime to five minutes and bounds it', () => {
    expect(validateEnv(valid).LIVEKIT_TOKEN_TTL_SECONDS).toBe(300);
    expect(
      validateEnv({ ...valid, LIVEKIT_TOKEN_TTL_SECONDS: '600' }).LIVEKIT_TOKEN_TTL_SECONDS,
    ).toBe(600);
    expect(problemsFor({ ...valid, LIVEKIT_TOKEN_TTL_SECONDS: '5' })).toHaveLength(1);
    expect(problemsFor({ ...valid, LIVEKIT_TOKEN_TTL_SECONDS: '86400' })).toHaveLength(1);
  });

  it('keeps unfinished features off unless they are switched on', () => {
    expect(validateEnv(valid)).toMatchObject({
      FEATURE_MEETING_PASSCODE: false,
      FEATURE_WAITING_ROOM: false,
    });
    expect(
      validateEnv({ ...valid, FEATURE_MEETING_PASSCODE: 'true', FEATURE_WAITING_ROOM: 'false' }),
    ).toMatchObject({ FEATURE_MEETING_PASSCODE: true, FEATURE_WAITING_ROOM: false });
    expect(problemsFor({ ...valid, FEATURE_WAITING_ROOM: 'maybe' })).toHaveLength(1);
  });

  it('refuses a LiveKit secret shorter than 32 characters, without echoing it', () => {
    const short = 'short-secret-value';
    const problems = problemsFor({ ...valid, LIVEKIT_API_SECRET: short });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('LIVEKIT_API_SECRET');
    expect(problems.join()).not.toContain(short);
  });

  it('requires a secure LiveKit URL in production only', () => {
    const insecure = { ...valid, LIVEKIT_URL: 'ws://localhost:7880' };

    expect(problemsFor(insecure)).toEqual([]);
    expect(problemsFor({ ...insecure, NODE_ENV: 'production' })).toEqual([
      'LIVEKIT_URL: must use wss or https in production',
    ]);
  });

  it('treats a blank value like a missing one', () => {
    expect(problemsFor({ ...valid, DATABASE_URL: '' })).toEqual(['DATABASE_URL: is required']);
  });

  it('reports every missing variable at once', () => {
    expect(problemsFor({})).toHaveLength(9);
  });

  it('rejects the wrong URL scheme', () => {
    expect(problemsFor({ ...valid, DATABASE_URL: 'mysql://u:p@localhost/db' })).toHaveLength(1);
  });

  it('rejects an invalid port and log level', () => {
    expect(problemsFor({ ...valid, API_PORT: '70000', LOG_LEVEL: 'loud' })).toHaveLength(2);
  });

  it('never repeats a configured value in the error message', () => {
    const secret = 'hunter2-super-secret';
    const raw = { ...valid, DATABASE_URL: `mysql://admin:${secret}@db/prod` };
    let message = '';
    try {
      validateEnv(raw);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain(secret);
  });
});
