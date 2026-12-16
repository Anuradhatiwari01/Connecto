import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

import type { AppEnv } from '../config';

/**
 * Owns the Redis connection. Other modules (queues, presence, rate limits)
 * receive it through RedisModule instead of opening their own.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly client: Redis;

  constructor(config: ConfigService<AppEnv, true>) {
    this.client = new Redis(config.get('REDIS_URL', { infer: true }), {
      // Fail a command quickly while Redis is down instead of queueing it forever.
      commandTimeout: 2_000,
      maxRetriesPerRequest: 1,
    });
    // Without a listener ioredis prints raw errors. The connection retries by itself.
    this.client.on('error', (error: Error) => {
      this.logger.warn(`Redis connection problem: ${error.message}`);
    });
  }

  async ping(): Promise<void> {
    const reply = await this.client.ping();
    if (reply !== 'PONG') {
      throw new Error('Unexpected reply to PING');
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit().catch(() => this.client.disconnect());
  }
}
