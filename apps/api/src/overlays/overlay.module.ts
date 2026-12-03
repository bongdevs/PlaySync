import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import { EntitlementModule } from '../entitlements/entitlement.module.js';
import { SecurityModule } from '../security/security.module.js';
import { OverlayConnectionRegistry } from './overlay-connection.registry.js';
import {
  OverlayAssetController,
  OverlayOrganizerController,
  OverlayPublicController,
} from './overlay.controller.js';
import { OverlayService } from './overlay.service.js';

@Module({
  imports: [OrganizationModule, SecurityModule, EntitlementModule],
  controllers: [OverlayOrganizerController, OverlayAssetController, OverlayPublicController],
  providers: [OverlayService, OverlayConnectionRegistry],
  exports: [OverlayService, OverlayConnectionRegistry],
})
export class OverlayModule {}
