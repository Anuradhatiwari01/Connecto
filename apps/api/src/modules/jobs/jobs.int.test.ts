import { randomBytes } from 'node:crypto';

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Queue } from 'bullmq';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppConfigModule } from '../../config';
import { defineQueue } from './job-queue';
import { JobsModule } from './jobs.module';
import { JobsService } from './jobs.service';
import { JobsUnavailableError, type JobContext } from './jobs.types';

/** Each test uses its own queue, so jobs left by one never reach another. */
function freshQueue<T>() {
  return defineQueue<T>(`test-${randomBytes(5).toString('hex')}`);
}

async function waitFor(condition: () => boolean, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for the condition');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe('JobsService (integration)', () => {
  let service: JobsService;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, JobsModule],
    }).compile();
    await moduleRef.init();
    service = moduleRef.get(JobsService);
    close = () => moduleRef.close();
  });

  afterAll(async () => {
    await close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers a ping while Redis is up', async () => {
    await expect(service.ping()).resolves.toBeUndefined();
  });

  it('runs a queued job with its data and a context', async () => {
    const queue = freshQueue<{ greeting: string }>();
    const seen: Array<{ data: { greeting: string }; context: JobContext }> = [];
    service.process(queue, (data, context) => {
      seen.push({ data, context });
      return Promise.resolve();
    });

    await expect(service.enqueue(queue, { greeting: 'hello' }, { jobId: 'first' })).resolves.toBe(
      'queued',
    );
    await waitFor(() => seen.length === 1);

    expect(seen[0]?.data).toEqual({ greeting: 'hello' });
    expect(seen[0]?.context).toMatchObject({
      jobId: 'first',
      queue: queue.name,
      attempt: 1,
      maxAttempts: 5,
      isFinalAttempt: false,
    });
  });

  it('ignores a second enqueue of the same job id and runs the work once', async () => {
    const queue = freshQueue<{ n: number }>();
    const runs: number[] = [];
    service.process(queue, (data) => {
      runs.push(data.n);
      return Promise.resolve();
    });

    await expect(service.enqueue(queue, { n: 1 }, { jobId: 'same' })).resolves.toBe('queued');
    await waitFor(() => runs.length === 1);
    // The first one has finished by now. A repeat inside the retention window is still a duplicate.
    await expect(service.enqueue(queue, { n: 2 }, { jobId: 'same' })).resolves.toBe('duplicate');
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(runs).toEqual([1]);
  });

  it('retries a failing job with backoff until it succeeds', async () => {
    const queue = freshQueue<Record<string, never>>();
    const attempts: number[] = [];
    service.process(queue, (_data, context) => {
      attempts.push(context.attempt);
      return context.attempt < 3 ? Promise.reject(new Error('not yet')) : Promise.resolve();
    });

    await service.enqueue(queue, {}, { jobId: 'flaky', attempts: 4, backoffMs: 20 });
    await waitFor(() => attempts.length === 3);

    expect(attempts).toEqual([1, 2, 3]);
  });

  it('keeps a job that ran out of retries in the failed set, and never logs its data', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const queue = freshQueue<{ note: string }>();
    const secret = 'private consultation note';
    let runs = 0;
    service.process(queue, () => {
      runs += 1;
      return Promise.reject(new Error(`could not send: ${secret}`));
    });

    await service.enqueue(queue, { note: secret }, { jobId: 'doomed', attempts: 2, backoffMs: 20 });
    await waitFor(() => runs === 2);

    const inspector = new Queue(queue.name, {
      connection: { url: process.env.REDIS_URL },
      prefix: 'connecto:jobs',
    });
    try {
      await waitFor(() => error.mock.calls.length > 0);
      expect(await inspector.getFailedCount()).toBe(1);
    } finally {
      await inspector.close();
    }

    const logged = JSON.stringify([...warn.mock.calls, ...error.mock.calls]);
    expect(logged).toContain('doomed');
    expect(logged).not.toContain(secret);
  });

  it('waits for the delay before running a job', async () => {
    const queue = freshQueue<Record<string, never>>();
    let ranAt = 0;
    service.process(queue, () => {
      ranAt = Date.now();
      return Promise.resolve();
    });

    const queuedAt = Date.now();
    await service.enqueue(queue, {}, { delayMs: 400 });
    await waitFor(() => ranAt > 0);

    expect(ranAt - queuedAt).toBeGreaterThanOrEqual(350);
  });

  it('removes a job that has not started, once', async () => {
    const queue = freshQueue<Record<string, never>>();
    let ran = false;
    service.process(queue, () => {
      ran = true;
      return Promise.resolve();
    });

    await service.enqueue(queue, {}, { jobId: 'later', delayMs: 60_000 });
    await expect(service.remove(queue, 'later')).resolves.toBe(true);
    await expect(service.remove(queue, 'later')).resolves.toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(ran).toBe(false);
  });

  it('repeats a scheduled job until it is unscheduled, and a schedule with the same key replaces the old one', async () => {
    const queue = freshQueue<{ tag: string }>();
    const tags: string[] = [];
    service.process(queue, (data) => {
      tags.push(data.tag);
      return Promise.resolve();
    });

    await service.schedule(queue, 'tick', { tag: 'old' }, { everyMs: 100 });
    await waitFor(() => tags.length >= 1);
    await service.schedule(queue, 'tick', { tag: 'new' }, { everyMs: 100 });
    const replacedAt = tags.length;
    await waitFor(() => tags.length >= replacedAt + 3);

    // A run that was already queued when the schedule was replaced may still carry the old data.
    expect(tags.slice(replacedAt + 1).every((tag) => tag === 'new')).toBe(true);

    await expect(service.unschedule(queue, 'tick')).resolves.toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const settled = tags.length;
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(tags.length).toBe(settled);
  });

  it('refuses a second processor for the same queue', () => {
    const queue = freshQueue<Record<string, never>>();
    service.process(queue, () => Promise.resolve());

    expect(() => service.process(queue, () => Promise.resolve())).toThrow(
      /already has a processor/,
    );
  });

  it('rejects a job id BullMQ cannot store', async () => {
    const queue = freshQueue<Record<string, never>>();

    await expect(service.enqueue(queue, {}, { jobId: 'a:b' })).rejects.toThrow(/Invalid job id/);
  });
});

describe('JobsService when Redis is unreachable (integration)', () => {
  let service: JobsService;

  beforeAll(() => {
    // Nothing listens on port 1.
    service = new JobsService({ get: () => 'redis://127.0.0.1:1' } as unknown as ConfigService<
      never,
      true
    >);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterAll(async () => {
    await service.onModuleDestroy();
    vi.restoreAllMocks();
  });

  it('fails an enqueue with a typed error instead of hanging', async () => {
    const queue = freshQueue<Record<string, never>>();

    await expect(service.enqueue(queue, {})).rejects.toBeInstanceOf(JobsUnavailableError);
  });

  it('lets an optional caller carry on: enqueueSafely reports failed', async () => {
    const queue = freshQueue<Record<string, never>>();

    await expect(service.enqueueSafely(queue, {})).resolves.toBe('failed');
  });

  it('fails a ping', async () => {
    await expect(service.ping()).rejects.toThrow();
  });
});
