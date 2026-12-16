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
