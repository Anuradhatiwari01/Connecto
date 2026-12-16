import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { PRINCIPAL_RESOLVER } from '../auth';
import { OrganizationsModule } from '../organizations';
import { UsersModule } from '../users';
import { InvitationsController } from './invitations.controller';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

/**
 * How someone becomes a member: create an organization or accept an invitation. It combines
 * the users and organizations modules and tells the auth guard who each caller is.
 */
@Module({
  imports: [PrismaModule, UsersModule, OrganizationsModule],
  controllers: [OnboardingController, InvitationsController],
  providers: [OnboardingService, { provide: PRINCIPAL_RESOLVER, useExisting: OnboardingService }],
  exports: [PRINCIPAL_RESOLVER],
})
export class OnboardingModule {}
