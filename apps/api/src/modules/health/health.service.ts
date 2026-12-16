import { Injectable, Logger } from '@nestjs/common';

import { withTimeout } from '../../common/utils/with-timeout';
import { PrismaService } from '../../prisma';
import { RedisService } from '../../redis';
import type { ReadinessDto } from './dto/health.dto';

const PROBE_TIMEOUT_MS = 2_000;

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Checks every hard dependency. Responses carry only up/down, never error details. */
  async checkReadiness(): Promise<ReadinessDto> {
    const [database, redis] = await Promise.all([
      this.probe('database', () => this.prisma.$queryRaw`SELECT 1`),
      this.probe('redis', () => this.redis.ping()),
    ]);
    const healthy = database === 'up' && redis === 'up';
    return { status: healthy ? 'ok' : 'unavailable', checks: { database, redis } };
  }

  private async probe(name: string, check: () => Promise<unknown>): Promise<'up' | 'down'> {
    try {
      await withTimeout(check(), PROBE_TIMEOUT_MS, `${name} check`);
      return 'up';
    } catch (error) {
      this.logger.warn(`Readiness check failed for ${name}: ${(error as Error).message}`);
      return 'down';
    }
  }
}
