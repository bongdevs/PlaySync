import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import { EntitlementModule } from '../entitlements/entitlement.module.js';
import { ParticipantController } from './participant.controller.js';
import { ParticipantService } from './participant.service.js';

@Module({
  imports: [OrganizationModule, EntitlementModule],
  controllers: [ParticipantController],
  providers: [ParticipantService],
})
export class ParticipantModule {}
