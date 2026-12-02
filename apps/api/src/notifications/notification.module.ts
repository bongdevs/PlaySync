import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import {
  NotificationController,
  NotificationUnsubscribeController,
} from './notification.controller.js';
import { NotificationService } from './notification.service.js';

@Module({
  imports: [OrganizationModule],
  controllers: [NotificationController, NotificationUnsubscribeController],
  providers: [NotificationService],
})
export class NotificationModule {}
