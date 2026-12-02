import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import { EntitlementModule } from '../entitlements/entitlement.module.js';
import { OverlayModule } from '../overlays/overlay.module.js';
import { PublicTournamentController, TournamentController } from './tournament.controller.js';
import { TournamentService } from './tournament.service.js';

@Module({
  imports: [OrganizationModule, EntitlementModule, OverlayModule],
  controllers: [TournamentController, PublicTournamentController],
  providers: [TournamentService],
})
export class TournamentModule {}
