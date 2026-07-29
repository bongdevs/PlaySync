import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { OrganizationModule } from './organizations/organization.module.js';
import { CsrfGuard } from './security/csrf.guard.js';
import { SecurityModule } from './security/security.module.js';
import { TournamentModule } from './tournaments/tournament.module.js';
import { ParticipantModule } from './participants/participant.module.js';
import { FixtureModule } from './fixtures/fixture.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { OverlayModule } from './overlays/overlay.module.js';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    DatabaseModule,
    SecurityModule,
    InfrastructureModule,
    HealthModule,
    AuthModule,
    OrganizationModule,
    TournamentModule,
    ParticipantModule,
    FixtureModule,
    OverlayModule,
    RealtimeModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
})
export class AppModule {}
