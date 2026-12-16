import { Controller, Get } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { CurrentPrincipal, Public, Roles, type Principal } from '../modules/auth';

/** Test-only routes that exercise the global guards. Never imported by the real app. */
@Controller('probe')
export class ProbeController {
  @Get('private')
  privateRoute(@CurrentPrincipal() principal: Principal): Principal {
    return principal;
  }

  @Get('hosts')
  @Roles('host', 'org_admin')
  hostsOnly(): { ok: true } {
    return { ok: true };
  }

  @Get('admins')
  @Roles('org_admin')
  adminsOnly(): { ok: true } {
    return { ok: true };
  }

  @Get('public')
  @Public()
  publicRoute(): { ok: true } {
    return { ok: true };
  }

  @Get('limited')
  @Public()
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  limited(): { ok: true } {
    return { ok: true };
  }
}
