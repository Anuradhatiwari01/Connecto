import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker, type Job, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';

import { withTimeout } from '../../common/utils/with-timeout';
import type { AppEnv } from '../../config';
import { assertJobId } from './job-id';
import type { JobQueue } from './job-queue';
import {
  JobsUnavailableError,
  type EnqueueOptions,
  type EnqueueResult,
  type JobContext,
  type JobHandler,
  type ProcessOptions,
  type ScheduleOptions,
} from './jobs.types';

const KEY_PREFIX = 'connecto:jobs';
const DEFAULT_ATTEMPTS = 5;
const DEFAULT_BACKOFF_MS = 5_000;
const DEFAULT_CONCURRENCY = 5;
const REDIS_TIMEOUT_MS = 3_000;
const DAY_SECONDS = 24 * 60 * 60;

/**
 * Background work: emails, reminders, post-processing. Work goes through Redis so it never runs in
 * the request path and survives a restart.
 *
 * Logs carry the queue, job id and attempt only. Job data and error messages can hold personal or
 * consultation data, so they are never logged here.
 */
@Injectable()
export class JobsService implements OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  /** For adding and inspecting jobs. Fails a command fast while Redis is down. */
  private readonly producer: Redis;
  /** For workers. BullMQ needs commands to wait for Redis instead of failing. */
  private readonly consumer: Redis;
  private readonly queues = new Map<string, Queue>();
  private readonly workers = new Map<string, Worker>();

  constructor(config: ConfigService<AppEnv, true>) {
    const url = config.get('REDIS_URL', { infer: true });
    this.producer = this.connect(url, {
      commandTimeout: REDIS_TIMEOUT_MS,
      maxRetriesPerRequest: 1,
    });
    this.consumer = this.connect(url, { maxRetriesPerRequest: null });
  }

  /**
   * Adds a job. Throws JobsUnavailableError when Redis cannot be reached: use enqueueSafely where
   * the work is optional and must never fail the caller.
   */
  async enqueue<TData>(
    queue: JobQueue<TData>,
    data: TData,
    options: EnqueueOptions = {},
  ): Promise<EnqueueResult> {
    const jobId = options.jobId === undefined ? undefined : assertJobId(options.jobId);
    try {
      const target = this.queueFor(queue.name);
      // Adding with an existing id is already a no-op in Redis; looking first only lets us say so.
      if (jobId && (await withTimeout(target.getJob(jobId), REDIS_TIMEOUT_MS, 'job lookup'))) {
        return 'duplicate';
      }
      await withTimeout(
        target.add(queue.name, data as never, this.jobOptions(options, jobId)),
        REDIS_TIMEOUT_MS,
        'enqueue',
      );
      return 'queued';
    } catch (error) {
      throw new JobsUnavailableError('enqueue a job', error);
    }
  }

  /** Like enqueue, but a queue problem is logged and reported as `failed` instead of thrown. */
  async enqueueSafely<TData>(
    queue: JobQueue<TData>,
    data: TData,
    options: EnqueueOptions = {},
  ): Promise<EnqueueResult | 'failed'> {
    try {
      return await this.enqueue(queue, data, options);
    } catch (error) {
      this.logger.warn(`Could not enqueue on ${queue.name}: ${(error as Error).name}`);
      return 'failed';
    }
  }

  /** Removes a job that has not started. False when it does not exist or is running. */
  async remove(queue: JobQueue<unknown>, jobId: string): Promise<boolean> {
    assertJobId(jobId);
    try {
      const job = await withTimeout(
        this.queueFor(queue.name).getJob(jobId),
        REDIS_TIMEOUT_MS,
        'job lookup',
      );
      if (!job) {
        return false;
      }
      await job.remove();
      return true;
    } catch (error) {
      // BullMQ refuses to remove a job that a worker holds. That is an answer, not an outage.
      if ((error as Error).message.includes('locked')) {
        return false;
      }
      throw new JobsUnavailableError('remove a job', error);
    }
  }

  /**
   * Repeats a job on an interval or a cron pattern. Calling it again with the same key replaces the
   * schedule; a run that is already queued keeps the data it was queued with.
   */
  async schedule<TData>(
    queue: JobQueue<TData>,
    key: string,
    data: TData,
    schedule: ScheduleOptions,
  ): Promise<void> {
    assertJobId(key);
    try {
      await withTimeout(
        this.queueFor(queue.name).upsertJobScheduler(
          key,
          schedule.everyMs === undefined ? { pattern: schedule.cron } : { every: schedule.everyMs },
          { name: queue.name, data: data as never, opts: this.jobOptions({}, undefined) },
        ),
        REDIS_TIMEOUT_MS,
        'schedule',
      );
    } catch (error) {
      throw new JobsUnavailableError('schedule a job', error);
    }
  }

  async unschedule(queue: JobQueue<unknown>, key: string): Promise<boolean> {
    assertJobId(key);
    try {
      return await withTimeout(
        this.queueFor(queue.name).removeJobScheduler(key),
        REDIS_TIMEOUT_MS,
        'unschedule',
      );
    } catch (error) {
      throw new JobsUnavailableError('remove a schedule', error);
    }
  }

  /**
   * Starts running a queue's jobs in this process. Call once per queue, from the module that owns
   * the work (for example in onModuleInit).
   */
  process<TData>(
    queue: JobQueue<TData>,
    handler: JobHandler<TData>,
    options: ProcessOptions = {},
  ): void {
    if (this.workers.has(queue.name)) {
      throw new Error(`Queue "${queue.name}" already has a processor`);
    }
    const worker = new Worker(
      queue.name,
      (job: Job<TData>) => handler(job.data, this.contextOf(job)),
      {
        connection: this.consumer,
        prefix: KEY_PREFIX,
        concurrency: options.concurrency ?? DEFAULT_CONCURRENCY,
      },
    );
    worker.on('failed', (job, error) => {
      if (!job) {
        return;
      }
      const context = this.contextOf(job);
      const message = `Job ${context.jobId} on ${queue.name} failed, attempt ${context.attempt} of ${context.maxAttempts}: ${error.name}`;
      if (context.isFinalAttempt) {
        this.logger.error(`${message}. Kept in the failed set for inspection`);
      } else {
        this.logger.warn(message);
      }
    });
    // Without a listener an error event would crash the process.
    worker.on('error', (error) => {
      this.logger.warn(`Worker for ${queue.name} had a problem: ${error.name}`);
    });
    this.workers.set(queue.name, worker);
  }

  /** Resolves when Redis answers on the queue connection, rejects when it does not. */
  async ping(): Promise<void> {
    await withTimeout(this.producer.ping(), REDIS_TIMEOUT_MS, 'queue ping');
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([...this.workers.values()].map((worker) => worker.close()));
    await Promise.allSettled([...this.queues.values()].map((queue) => queue.close()));
    await Promise.allSettled([this.producer, this.consumer].map((client) => this.quit(client)));
  }

  private connect(
    url: string,
    options: { commandTimeout?: number; maxRetriesPerRequest: number | null },
  ): Redis {
    const client = new Redis(url, options);
    // Without a listener ioredis prints raw errors. The connection retries by itself.
    client.on('error', (error: Error) => {
      this.logger.warn(`Job queue Redis connection problem: ${error.message}`);
    });
    return client;
  }

  private async quit(client: Redis): Promise<void> {
    await client.quit().catch(() => client.disconnect());
  }

  private queueFor(name: string): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, { connection: this.producer, prefix: KEY_PREFIX });
      queue.on('error', (error) => {
        this.logger.warn(`Queue ${name} had a problem: ${error.name}`);
      });
      this.queues.set(name, queue);
    }
    return queue;
  }

  private jobOptions(options: EnqueueOptions, jobId: string | undefined): JobsOptions {
    return {
      jobId,
      delay: options.delayMs,
      attempts: options.attempts ?? DEFAULT_ATTEMPTS,
      backoff: { type: 'exponential', delay: options.backoffMs ?? DEFAULT_BACKOFF_MS },
      // Finished jobs stay for a day so a repeated enqueue of the same id is still recognised.
      removeOnComplete: { age: DAY_SECONDS },
      // Jobs that ran out of retries are the dead letters: kept a week for inspection.
      removeOnFail: { age: 7 * DAY_SECONDS },
    };
  }

  private contextOf(job: Job): JobContext {
    const maxAttempts = job.opts.attempts ?? 1;
    // Counts the run in progress, and the one that just failed when read from the failed event.
    const attempt = job.attemptsStarted;
    return {
      jobId: job.id ?? '',
      queue: job.queueName,
      attempt,
      maxAttempts,
      isFinalAttempt: attempt >= maxAttempts,
    };
  }
}
