import { ApiProperty } from '@nestjs/swagger';
import { USER_ROLES, type UserRole } from '@connecto/shared';

export class UserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ example: 'Europe/London' })
  timezone!: string;

  @ApiProperty({ enum: USER_ROLES })
  role!: UserRole;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class OrganizationDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class MeDto {
  @ApiProperty({
    type: UserDto,
    nullable: true,
    description: 'Null when you have signed in but not yet created or joined an organization.',
  })
  user!: UserDto | null;

  @ApiProperty({ type: OrganizationDto, nullable: true })
  organization!: OrganizationDto | null;
}
