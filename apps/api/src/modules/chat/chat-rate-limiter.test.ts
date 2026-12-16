import { HttpException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RedisService } from '../../redis';
import { CHAT_RATE_LIMIT, ChatRateLimiter } from './chat-rate-limiter';

function limiterWith(client: object) {
  return new ChatRateLimiter({ client } as unknown as RedisService);
}

describe('ChatRateLimiter', () => {
  it('allows messages up to the limit and refuses the next with 429', async () => {
    let count = 0;
    const limiter = limiterWith({
      set: vi.fn(() => Promise.resolve('OK')),
      incr: vi.fn(() => Promise.resolve(++count)),
    });

    for (let i = 0; i < CHAT_RATE_LIMIT; i += 1) {
      await limiter.consume('u1');
    }
    const error = await limiter.consume('u1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
  });

  it('creates the counter with an expiry in the same command', async () => {
    const set = vi.fn(() => Promise.resolve('OK'));
    await limiterWith({ set, incr: () => Promise.resolve(1) }).consume('u1');

    expect(set).toHaveBeenCalledWith('chat:rate:u1', 0, 'EX', 60, 'NX');
  });

  it('lets chat continue when Redis is down', async () => {
    const down = () => Promise.reject(new Error('connection refused'));

    await expect(limiterWith({ set: down, incr: down }).consume('u1')).resolves.toBeUndefined();
  });
});
