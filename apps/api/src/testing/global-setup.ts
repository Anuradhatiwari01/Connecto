import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';

declare module 'vitest' {
  export interface ProvidedContext {
    testDatabaseUrl: string;
    testRedisUrl: string;
  }
}

/** The part of Vitest's TestProject that global setup uses. */
interface SetupProject {
  provide(key: 'testDatabaseUrl' | 'testRedisUrl', value: string): void;
}

const API_ROOT = join(__dirname, '..', '..');

/**
 * Starts one PostgreSQL and one Redis container for the whole integration run,
 * applies the real migrations, and hands the connection URLs to the tests.
 * Tests never touch the developer database.
 */
export default async function setup(project: SetupProject): Promise<() => Promise<void>> {
  const [postgres, redis] = await Promise.all([
    new PostgreSqlContainer('postgres:17-alpine').start(),
    new RedisContainer('redis:7.4-alpine').start(),
  ]);

  const databaseUrl = postgres.getConnectionUri();
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });

  project.provide('testDatabaseUrl', databaseUrl);
  project.provide('testRedisUrl', redis.getConnectionUrl());

  return async () => {
    await Promise.all([postgres.stop(), redis.stop()]);
  };
}
