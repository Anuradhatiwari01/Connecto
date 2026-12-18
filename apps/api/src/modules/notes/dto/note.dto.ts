import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export const MAX_NOTE_LENGTH = 20_000;

export class NoteDto {
  @ApiProperty({ format: 'uuid' }) meetingId!: string;
  @ApiProperty({ description: 'Empty until the first save.' }) text!: string;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Null until the first save. Send it back as updatedAt on the next save.',
  })
  updatedAt!: string | null;
}

export class SaveNoteDto {
  @ApiProperty({
    maxLength: MAX_NOTE_LENGTH,
    description: 'The whole note. An empty string clears it.',
  })
  @IsString()
  @MaxLength(MAX_NOTE_LENGTH)
  // The database cannot store NUL characters.
  // eslint-disable-next-line no-control-regex
  @Matches(/^[^\u0000]*$/, { message: 'text must not contain NUL characters' })
  text!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'The updatedAt of the note you last read or saved. If the note has changed since (another tab, an earlier save that arrived late), nothing is written and the answer is 409. Leave it out to overwrite.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  updatedAt?: Date;
}
