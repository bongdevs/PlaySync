import { Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway.js';
import { PublicLiveController } from './public-live.controller.js';
import { FixtureModule } from '../fixtures/fixture.module.js';
import { OverlayModule } from '../overlays/overlay.module.js';
import { EntitlementModule } from '../entitlements/entitlement.module.js';
import { OrganizationModule } from '../organizations/organization.module.js';

@Module({
  imports: [FixtureModule, OverlayModule, EntitlementModule, OrganizationModule],
  controllers: [PublicLiveController],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
