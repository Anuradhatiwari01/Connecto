export interface EnqueueOptions {
  /**
   * Makes the enqueue idempotent: while a job with this id is queued, running, or was finished
   * within the retention window, enqueueing it again does nothing.
   */
  jobId?: string;
  /** Run no earlier than this many milliseconds from now. */
  delayMs?: number;
  /** Total tries including the first. Default 5. */
  attempts?: number;
  /** First retry delay in milliseconds, doubling on each retry. Default 5000. */
  backoffMs?: number;
}

/** `duplicate`: a job with the same id already exists, so nothing was added. */
export type EnqueueResult = 'queued' | 'duplicate';

export interface JobContext {
  jobId: string;
  queue: string;
  /** 1 on the first try. */
  attempt: number;
  maxAttempts: number;
  isFinalAttempt: boolean;
}

/**
 * Runs one job. Throw to retry. A handler may run more than once for the same job (a retry, or a
 * worker that stopped mid-way), so it must be safe to repeat.
 */
export type JobHandler<TData> = (data: TData, context: JobContext) => Promise<void>;

export interface ProcessOptions {
  /** Jobs this process runs at once from the queue. Default 5. */
  concurrency?: number;
}

export type ScheduleOptions = { everyMs: number; cron?: never } | { cron: string; everyMs?: never };

export class JobsUnavailableError extends Error {
  constructor(operation: string, cause: unknown) {
    super(`Job queue unavailable while trying to ${operation}`, { cause });
    this.name = 'JobsUnavailableError';
  }
}
