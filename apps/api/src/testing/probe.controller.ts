import { Controller, Get } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import {
  AllowUnprovisioned,
  CurrentIdentity,
  CurrentPrincipal,
  Public,
  Roles,
  type Identity,
  type Principal,
} from '../modules/auth';

/** Test-only routes that exercise the global guards. Never imported by the real app. */
@Controller('probe')
export class ProbeController {
  @Get('private')
  privateRoute(@CurrentPrincipal() principal: Principal): Principal {
    return principal;
  }

  @Get('identity')
  @AllowUnprovisioned()
  identityRoute(@CurrentIdentity() identity: Identity): Identity {
    return identity;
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
