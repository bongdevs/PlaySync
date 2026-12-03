import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import { EntitlementModule } from '../entitlements/entitlement.module.js';
import {
  FixtureController,
  PublicFixtureController,
  PublicHomeController,
} from './fixture.controller.js';
import { FixtureService } from './fixture.service.js';
import { ScorerMatchesController, ScoringController } from './scoring.controller.js';
import { ScoringService } from './scoring.service.js';

@Module({
  imports: [OrganizationModule, EntitlementModule],
  controllers: [
    FixtureController,
    PublicFixtureController,
    PublicHomeController,
    ScoringController,
    ScorerMatchesController,
  ],
  providers: [FixtureService, ScoringService],
  exports: [FixtureService, ScoringService],
})
export class FixtureModule {}
