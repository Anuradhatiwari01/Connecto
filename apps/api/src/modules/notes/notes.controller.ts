import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { CurrentPrincipal, type Principal } from '../auth';
import { NoteDto, SaveNoteDto } from './dto/note.dto';
import { NotesService } from './notes.service';

// No @AllowGuest(): a guest has no account, so no notes.
@ApiTags('notes')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token. Guests have no notes.' })
@ApiNotFoundResponse({ description: 'No such meeting, or you are not the host or an invitee.' })
@ApiForbiddenResponse({ description: 'You have not been admitted to the meeting.' })
@Controller('meetings/:meetingId/notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  @ApiOperation({
    summary: 'Your private note for this meeting',
    description:
      'Only the author can read it. The host cannot read a participant’s note. Empty until the first save, and still there after the meeting.',
  })
  @ApiOkResponse({ type: NoteDto })
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<NoteDto> {
    return this.notes.get(principal, meetingId);
  }

  @Put()
  @ApiOperation({
    summary: 'Save your private note',
    description: 'Replaces the whole note. Safe to call on every pause in typing.',
  })
  @ApiOkResponse({ type: NoteDto })
  @ApiBadRequestResponse({ description: 'The text is longer than 20000 characters.' })
  @ApiConflictResponse({
    description:
      'updatedAt was sent and the note has changed since. Nothing was written. Read the note again, then save.',
  })
  @ApiGoneResponse({ description: 'The meeting was cancelled.' })
  save(
    @CurrentPrincipal() principal: Principal,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body() body: SaveNoteDto,
  ): Promise<NoteDto> {
    return this.notes.save(principal, meetingId, body.text, body.updatedAt);
  }
}
