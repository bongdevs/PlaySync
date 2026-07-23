import { Module } from '@nestjs/common';
import { OrganizationController } from './organization.controller.js';
import { OrganizationPolicyGuard } from './organization-policy.guard.js';
import { OrganizationService } from './organization.service.js';

@Module({
  controllers: [OrganizationController],
  providers: [OrganizationService, OrganizationPolicyGuard],
  exports: [OrganizationService],
})
export class OrganizationModule {}
