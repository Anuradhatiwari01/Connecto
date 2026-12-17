import { randomBytes } from 'node:crypto';

import { inject } from 'vitest';

import { TEST_AUDIENCE, TEST_ISSUER } from './auth-fixtures';

// Runs in every integration test worker before the app is created. Values set
// here win over any .env file, so a developer's local .env cannot leak in.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.APP_BASE_URL = 'http://localhost:3000';
process.env.DATABASE_URL = inject('testDatabaseUrl');
process.env.REDIS_URL = inject('testRedisUrl');
process.env.AUTH_ISSUER = TEST_ISSUER;
process.env.AUTH_AUDIENCE = TEST_AUDIENCE;
// Never fetched: tests replace the key lookup with a local key set.
process.env.AUTH_JWKS_URL = 'http://127.0.0.1:9/jwks';
// Fresh random credentials per run, so no key or secret lives in the repository.
process.env.LIVEKIT_URL = 'ws://127.0.0.1:9';
process.env.LIVEKIT_API_KEY = `API${randomBytes(6).toString('hex')}`;
process.env.LIVEKIT_API_SECRET = randomBytes(32).toString('hex');
process.env.GUEST_TOKEN_SECRET = randomBytes(32).toString('hex');
