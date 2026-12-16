import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class JoinMeetingDto {
  @ApiPropertyOptional({
    description: 'Needed only when the meeting has a passcode and passcodes are enabled.',
    minLength: 1,
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  passcode?: string;
}

export class JoinMeetingResponseDto {
  @ApiProperty({ description: 'LiveKit access token. Valid for one room and a few minutes.' })
  token!: string;

  @ApiProperty({
    example: 'wss://media.example.com',
    description: 'Where to connect with the token.',
  })
  url!: string;

  @ApiProperty({ example: 'meeting-0192f6a0-0000-7000-8000-000000000001' })
  roomName!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'When the token stops working. Connect before then.',
  })
  expiresAt!: string;

  @ApiProperty({ format: 'uuid' })
  meetingId!: string;

  @ApiProperty({ enum: ['host', 'participant'] })
  role!: 'host' | 'participant';
}
