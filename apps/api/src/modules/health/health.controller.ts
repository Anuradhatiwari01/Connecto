import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { Public } from '../auth';
import { LivenessDto, ReadinessDto } from './dto/health.dto';
import { HealthService } from './health.service';

/** The one thing the controller needs from the reply object, kept framework-neutral. */
interface StatusReply {
  code(statusCode: number): unknown;
}

// Orchestrator probes carry no token and run every few seconds from one address.
@Public()
@SkipThrottle()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('live')
  @ApiOkResponse({ description: 'The process is running.', type: LivenessDto })
  live(): LivenessDto {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOkResponse({ description: 'All dependencies are reachable.', type: ReadinessDto })
  @ApiServiceUnavailableResponse({
    description: 'A dependency is down. Do not send traffic here.',
    type: ReadinessDto,
  })
  async ready(@Res({ passthrough: true }) reply: StatusReply): Promise<ReadinessDto> {
    const report = await this.health.checkReadiness();
    if (report.status !== 'ok') {
      reply.code(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return report;
  }
}
