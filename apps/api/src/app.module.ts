import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerModule } from '@nestjs/throttler';

import { HttpThrottlerGuard } from './common/throttling/http-throttler.guard';
import { AppLoggerModule } from './common/logging/logging.module';
import { AppConfigModule } from './config';
import { AuthGuard, AuthModule, RolesGuard } from './modules/auth';
import { ChatModule } from './modules/chat';
import { GoalsModule } from './modules/goals';
import { HealthModule } from './modules/health';
import { LivekitModule } from './modules/livekit';
import { MeetingsModule } from './modules/meetings';
import { NotesModule } from './modules/notes';
import { OnboardingModule } from './modules/onboarding';
import { OrganizationsModule } from './modules/organizations';
import { UsersModule } from './modules/users';
import { PrismaModule } from './prisma';

@Module({
  imports: [
    AppConfigModule,
    AppLoggerModule,
    // Default ceiling per client IP. Sensitive routes (join, sign-in) tighten it with @Throttle().
    // Counters live in memory, so with several API replicas each enforces its own limit.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    // In-process domain events between modules (see modules/meetings/events).
    EventEmitterModule.forRoot(),
    PrismaModule,
    AuthModule,
    HealthModule,
    OrganizationsModule,
    UsersModule,
    OnboardingModule,
    LivekitModule,
    MeetingsModule,
    ChatModule,
    NotesModule,
    GoalsModule,
  ],
  providers: [
    // Order matters: throttle first so unauthenticated floods are cheap, then
    // authenticate, then check the role.
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
