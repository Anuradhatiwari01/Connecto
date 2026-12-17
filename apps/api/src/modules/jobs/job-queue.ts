declare const dataType: unique symbol;

/**
 * A named queue and the type of the data its jobs carry. A feature module defines its queue once
 * and shares the constant with whoever enqueues, so producer and processor cannot disagree about
 * the data.
 */
export interface JobQueue<TData> {
  readonly name: string;
  /** Type only. Never set at runtime. */
  readonly [dataType]?: TData;
}

const QUEUE_NAME = /^[a-z][a-z0-9-]{0,62}$/;

export function defineQueue<TData>(name: string): JobQueue<TData> {
  if (!QUEUE_NAME.test(name)) {
    throw new Error(`Invalid queue name "${name}": use lowercase letters, digits and hyphens`);
  }
  return { name };
}

export type JobDataOf<Q> = Q extends JobQueue<infer TData> ? TData : never;
