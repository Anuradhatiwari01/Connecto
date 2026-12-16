import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';

import { RedisService } from '../../redis';

export const CHAT_RATE_LIMIT = 30;
export const CHAT_RATE_WINDOW_SECONDS = 60;

/**
 * Limits how fast one person can send messages, wherever they send from (REST or, later,
 * WebSocket). Per user rather than per IP, so an office behind one address is not throttled
 * together. If Redis is down chat keeps working: a rate limiter must not take the feature with it.
 */
@Injectable()
export class ChatRateLimiter {
  private readonly logger = new Logger(ChatRateLimiter.name);

  constructor(private readonly redis: RedisService) {}

  async consume(userId: string): Promise<void> {
    const key = `chat:rate:${userId}`;
    let count: number;
    try {
      // Create the counter with its expiry in one step, so a crash can never leave one that lives forever.
      await this.redis.client.set(key, 0, 'EX', CHAT_RATE_WINDOW_SECONDS, 'NX');
      count = await this.redis.client.incr(key);
    } catch (error) {
      this.logger.warn(
        `Chat rate limit skipped: ${error instanceof Error ? error.message : 'Redis error'}`,
      );
      return;
    }
    if (count > CHAT_RATE_LIMIT) {
      throw new HttpException(
        'You are sending messages too quickly. Wait a moment.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
