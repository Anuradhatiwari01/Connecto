import { ApiProperty } from '@nestjs/swagger';

export class WaitingEntryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The invitee’s id. Use it to admit or deny them.',
  })
  participantId!: string;

  @ApiProperty({
    description: 'The name they are known by: their account name, or the one a guest typed.',
  })
  name!: string;

  @ApiProperty({ description: 'True for someone who joined with a guest link and has no account.' })
  guest!: boolean;

  @ApiProperty({
    format: 'date-time',
    description: 'When they started waiting. The list is oldest first.',
  })
  waitingSince!: string;
}

export class WaitingListDto {
  @ApiProperty({ type: [WaitingEntryDto] })
  items!: WaitingEntryDto[];
}
