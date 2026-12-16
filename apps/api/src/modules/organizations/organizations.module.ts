import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { OrganizationsService } from './organizations.service';

@Module({
  imports: [PrismaModule],
  providers: [OrganizationsService],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
