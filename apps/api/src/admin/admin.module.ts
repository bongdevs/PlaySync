import { Module } from '@nestjs/common';
import { EntitlementModule } from '../entitlements/entitlement.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [EntitlementModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
