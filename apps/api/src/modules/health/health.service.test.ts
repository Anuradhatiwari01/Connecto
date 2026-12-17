import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../prisma';
import type { RedisService } from '../../redis';
import type { JobsService } from '../jobs';
import { HealthService } from './health.service';

function setup(
  options: { database?: 'up' | 'down' | 'hang'; redis?: 'up' | 'down'; jobs?: 'up' | 'down' } = {},
) {
  const prisma = {
    $queryRaw: vi.fn(() => {
      if (options.database === 'down') return Promise.reject(new Error('db password=hunter2'));
      if (options.database === 'hang') return new Promise(() => undefined);
      return Promise.resolve([{ '?column?': 1 }]);
    }),
  };
  const redis = {
    ping: vi.fn(() =>
      options.redis === 'down' ? Promise.reject(new Error('ECONNREFUSED')) : Promise.resolve(),
    ),
  };
  const jobs = {
    ping: vi.fn(() =>
      options.jobs === 'down' ? Promise.reject(new Error('ECONNREFUSED')) : Promise.resolve(),
    ),
  };
  const service = new HealthService(
    prisma as unknown as PrismaService,
    redis as unknown as RedisService,
    jobs as unknown as JobsService,
  );
  return { service, prisma, redis };
}

describe('HealthService.checkReadiness', () => {
  it('reports ok when both dependencies answer', async () => {
    const { service } = setup();
    await expect(service.checkReadiness()).resolves.toEqual({
      status: 'ok',
      checks: { database: 'up', redis: 'up', jobs: 'up' },
    });
  });

  it('reports unavailable when the database is down, without leaking the error', async () => {
    const { service } = setup({ database: 'down' });
    const report = await service.checkReadiness();

    expect(report).toEqual({
      status: 'unavailable',
      checks: { database: 'down', redis: 'up', jobs: 'up' },
    });
    expect(JSON.stringify(report)).not.toContain('hunter2');
  });

  it('reports unavailable when Redis is down', async () => {
    const { service } = setup({ redis: 'down' });
    await expect(service.checkReadiness()).resolves.toEqual({
      status: 'unavailable',
      checks: { database: 'up', redis: 'down', jobs: 'up' },
    });
  });

  it('reports the job queue as down without making the service unavailable', async () => {
    const { service } = setup({ jobs: 'down' });
    await expect(service.checkReadiness()).resolves.toEqual({
      status: 'ok',
      checks: { database: 'up', redis: 'up', jobs: 'down' },
    });
  });

  it('treats a hung dependency as down instead of hanging the probe', async () => {
    vi.useFakeTimers();
    try {
      const { service } = setup({ database: 'hang' });
      const pending = service.checkReadiness();
      await vi.advanceTimersByTimeAsync(2_500);
      await expect(pending).resolves.toMatchObject({
        status: 'unavailable',
        checks: { database: 'down' },
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
