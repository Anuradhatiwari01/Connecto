import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma';
import { RedisModule } from '../../redis';
import { AuthModule } from '../auth';
import { MeetingsModule } from '../meetings';
import { OnboardingModule } from '../onboarding';
import { UsersModule } from '../users';
import { ChatRateLimiter } from './chat-rate-limiter';
import { ChatGateway } from './chat.gateway';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [PrismaModule, RedisModule, AuthModule, OnboardingModule, MeetingsModule, UsersModule],
  controllers: [ChatController],
  providers: [ChatService, ChatRateLimiter, ChatGateway],
  exports: [ChatService],
})
export class ChatModule {}
