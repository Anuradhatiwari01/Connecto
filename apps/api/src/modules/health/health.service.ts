import { Injectable, Logger } from '@nestjs/common';

import { withTimeout } from '../../common/utils/with-timeout';
import { PrismaService } from '../../prisma';
import { RedisService } from '../../redis';
import { JobsService } from '../jobs';
import type { ReadinessDto } from './dto/health.dto';

const PROBE_TIMEOUT_MS = 2_000;

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly jobs: JobsService,
  ) {}

  /**
   * Checks every hard dependency. Responses carry only up/down, never error details. The job queue
   * is reported but does not decide readiness: background work is optional, and a pod that cannot
   * queue emails must still serve calls (CLAUDE.md 8.8).
   */
  async checkReadiness(): Promise<ReadinessDto> {
    const [database, redis, jobs] = await Promise.all([
      this.probe('database', () => this.prisma.$queryRaw`SELECT 1`),
      this.probe('redis', () => this.redis.ping()),
      this.probe('jobs', () => this.jobs.ping()),
    ]);
    const healthy = database === 'up' && redis === 'up';
    return { status: healthy ? 'ok' : 'unavailable', checks: { database, redis, jobs } };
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
