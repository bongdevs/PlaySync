import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import { EntitlementModule } from '../entitlements/entitlement.module.js';
import { PublicStatisticsController, StatisticsController } from './statistics.controller.js';
import { StatisticsService } from './statistics.service.js';

@Module({
  imports: [OrganizationModule, EntitlementModule],
  controllers: [StatisticsController, PublicStatisticsController],
  providers: [StatisticsService],
  exports: [StatisticsService],
})
export class StatisticsModule {}
