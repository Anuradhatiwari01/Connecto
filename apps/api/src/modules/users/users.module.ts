import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { OrganizationsModule } from '../organizations';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [PrismaModule, OrganizationsModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
