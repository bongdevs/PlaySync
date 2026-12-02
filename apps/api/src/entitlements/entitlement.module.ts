import { Module } from '@nestjs/common';
import { InfrastructureModule } from '../infrastructure/infrastructure.module.js';
import { OrganizationModule } from '../organizations/organization.module.js';
import {
  EntitlementAdminController,
  TournamentEntitlementController,
} from './entitlement.controller.js';
import { EntitlementService } from './entitlement.service.js';
import { FeatureGuardService } from './feature-guard.service.js';
import { PlatformAdminGuard } from './platform-admin.guard.js';
import { SensitiveAdminGuard } from '../admin/sensitive-admin.guard.js';

@Module({
  imports: [OrganizationModule, InfrastructureModule],
  controllers: [EntitlementAdminController, TournamentEntitlementController],
  providers: [EntitlementService, FeatureGuardService, PlatformAdminGuard, SensitiveAdminGuard],
  exports: [EntitlementService, FeatureGuardService, PlatformAdminGuard, SensitiveAdminGuard],
})
export class EntitlementModule {}
