import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  Max,
  Min,
} from 'class-validator';

export const MAX_MESSAGE_LENGTH = 2000;
export const DEFAULT_MESSAGES_PAGE_SIZE = 50;
export const MAX_MESSAGES_PAGE_SIZE = 100;

export class SendMessageDto {
  @ApiProperty({ minLength: 1, maxLength: MAX_MESSAGE_LENGTH, example: 'Can you hear me?' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_MESSAGE_LENGTH)
  // The database cannot store NUL characters.
  // eslint-disable-next-line no-control-regex
  @Matches(/^[^\u0000]*$/, { message: 'text must not contain NUL characters' })
  text!: string;
}

export class MessageSenderDto {
  @ApiProperty({
    description:
      'A user id, or guest:<id> for someone who joined by invite link without an account.',
  })
  id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ description: 'True for a guest.' })
  guest?: boolean;
}

export class MessageDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) meetingId!: string;
  @ApiProperty({ type: MessageSenderDto }) sender!: MessageSenderDto;
  @ApiProperty() text!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class ListMessagesQuery {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_MESSAGES_PAGE_SIZE,
    default: DEFAULT_MESSAGES_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_MESSAGES_PAGE_SIZE)
  limit?: number;

  @ApiPropertyOptional({ description: 'The nextCursor of the previous page.' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;
}

export class MessageListDto {
  @ApiProperty({ type: [MessageDto], description: 'Oldest first.' })
  items!: MessageDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Pass as cursor for the next page. Null on the last page.',
  })
  nextCursor!: string | null;
}
