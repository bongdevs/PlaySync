import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import { NotificationController } from './notification.controller.js';
import { NotificationService } from './notification.service.js';

@Module({
  imports: [OrganizationModule],
  controllers: [NotificationController],
  providers: [NotificationService],
})
export class NotificationModule {}
