import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { PRINCIPAL_RESOLVER } from '../auth';
import { OrganizationsModule } from '../organizations';
import { UsersController } from './users.controller';
import { UsersPrincipalResolver } from './users-principal-resolver';
import { UsersService } from './users.service';

@Module({
  imports: [PrismaModule, OrganizationsModule],
  controllers: [UsersController],
  providers: [
    UsersService,
    UsersPrincipalResolver,
    { provide: PRINCIPAL_RESOLVER, useExisting: UsersPrincipalResolver },
  ],
  exports: [UsersService, PRINCIPAL_RESOLVER],
})
export class UsersModule {}
