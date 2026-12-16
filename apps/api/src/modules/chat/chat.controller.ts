import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { CurrentPrincipal, type Principal } from '../auth';
import { ChatService } from './chat.service';
import { ListMessagesQuery, MessageDto, MessageListDto, SendMessageDto } from './dto/message.dto';

@ApiTags('chat')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token.' })
@ApiNotFoundResponse({ description: 'No such meeting, or you are not the host or an invitee.' })
@ApiForbiddenResponse({ description: 'You have not been admitted to the meeting.' })
@Controller('meetings/:meetingId/messages')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send a chat message' })
  @ApiCreatedResponse({ type: MessageDto })
  @ApiBadRequestResponse({ description: 'The text is empty or longer than 2000 characters.' })
  @ApiGoneResponse({
    description: 'The meeting has ended or was cancelled. Its chat is read only.',
  })
  @ApiTooManyRequestsResponse({ description: 'More than 30 messages in a minute.' })
  send(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body() body: SendMessageDto,
  ): Promise<MessageDto> {
    return this.chat.send(principal, meetingId, body.text);
  }

  @Get()
  @ApiOperation({
    summary: 'Chat history, oldest first',
    description: 'Available to the host and invitees during and after the meeting.',
  })
  @ApiOkResponse({ type: MessageListDto })
  @ApiBadRequestResponse({ description: 'Invalid limit or cursor.' })
  list(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Query() query: ListMessagesQuery,
  ): Promise<MessageListDto> {
    return this.chat.list(principal, meetingId, query);
  }
}
