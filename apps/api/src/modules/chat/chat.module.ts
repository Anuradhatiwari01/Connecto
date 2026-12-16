import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { RedisModule } from '../../redis';
import { MeetingsModule } from '../meetings';
import { UsersModule } from '../users';
import { ChatRateLimiter } from './chat-rate-limiter';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [PrismaModule, RedisModule, MeetingsModule, UsersModule],
  controllers: [ChatController],
  providers: [ChatService, ChatRateLimiter],
  exports: [ChatService],
})
export class ChatModule {}
