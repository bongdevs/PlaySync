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
import { PlayerProfileModule } from './players/player-profile.module.js';
import { FixtureModule } from './fixtures/fixture.module.js';
import { FootballModule } from './football/football.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { OverlayModule } from './overlays/overlay.module.js';
import { StatisticsModule } from './statistics/statistics.module.js';
import { EntitlementModule } from './entitlements/entitlement.module.js';
import { AdminModule } from './admin/admin.module.js';
import { NotificationModule } from './notifications/notification.module.js';
import { getApiConfig } from '@playsync/config';

const apiConfig = getApiConfig();

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: apiConfig.throttle.ttlMs, limit: apiConfig.throttle.limit }]),
    DatabaseModule,
    SecurityModule,
    InfrastructureModule,
    HealthModule,
    AuthModule,
    OrganizationModule,
    EntitlementModule,
    AdminModule,
    NotificationModule,
    TournamentModule,
    PlayerProfileModule,
    ParticipantModule,
    FixtureModule,
    FootballModule,
    OverlayModule,
    StatisticsModule,
    RealtimeModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
})
export class AppModule {}
