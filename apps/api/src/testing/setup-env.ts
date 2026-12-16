import { inject } from 'vitest';

// Runs in every integration test worker before the app is created. Values set
// here win over any .env file, so a developer's local .env cannot leak in.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.APP_BASE_URL = 'http://localhost:3000';
process.env.DATABASE_URL = inject('testDatabaseUrl');
process.env.REDIS_URL = inject('testRedisUrl');
