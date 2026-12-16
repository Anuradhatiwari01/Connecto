import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { USER_ROLES, type UserRole } from '@connecto/shared';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, MaxLength } from 'class-validator';

export class CreateInvitationDto {
  @ApiProperty({ example: 'new.colleague@example.com' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({ enum: USER_ROLES, default: 'participant' })
  @IsOptional()
  @IsIn(USER_ROLES)
  role?: UserRole;
}

export class InvitationDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: USER_ROLES }) role!: UserRole;
  @ApiProperty({ description: 'After this time the invitation no longer works.' })
  expiresAt!: string;
  @ApiProperty() createdAt!: string;
}

export class InvitationListDto {
  @ApiProperty({ type: [InvitationDto] }) data!: InvitationDto[];
}
