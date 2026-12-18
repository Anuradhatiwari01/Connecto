import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { MeetingsModule } from '../meetings';
import { NotesController } from './notes.controller';
import { NotesService } from './notes.service';

@Module({
  imports: [PrismaModule, MeetingsModule],
  controllers: [NotesController],
  providers: [NotesService],
  exports: [NotesService],
})
export class NotesModule {}
