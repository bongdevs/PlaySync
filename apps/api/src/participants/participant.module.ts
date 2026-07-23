import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import { ParticipantController } from './participant.controller.js';
import { ParticipantService } from './participant.service.js';

@Module({
  imports: [OrganizationModule],
  controllers: [ParticipantController],
  providers: [ParticipantService],
})
export class ParticipantModule {}
