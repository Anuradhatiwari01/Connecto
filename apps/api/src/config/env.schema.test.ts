import { describe, expect, it } from 'vitest';

import { EnvValidationError, validateEnv } from './env.schema';

const valid = {
  APP_BASE_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://user:pw@localhost:5432/connecto',
  REDIS_URL: 'redis://localhost:6379',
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

  it.each(['APP_BASE_URL', 'DATABASE_URL', 'REDIS_URL'])(
    'fails fast and names %s when it is missing',
    (name) => {
      const rest = Object.entries(valid).filter(([key]) => key !== name);
      expect(problemsFor(Object.fromEntries(rest))).toEqual([`${name}: is required`]);
    },
  );

  it('treats a blank value like a missing one', () => {
    expect(problemsFor({ ...valid, DATABASE_URL: '' })).toEqual(['DATABASE_URL: is required']);
  });

  it('reports every missing variable at once', () => {
    expect(problemsFor({})).toHaveLength(3);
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
