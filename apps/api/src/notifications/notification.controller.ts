import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { NotificationService } from './notification.service.js';
import { notificationListSchema, notificationPreferencesSchema } from './notification.schemas.js';

@Controller('organizations/:organizationId/notifications')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
@RequirePermissions('organization.read')
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Query() query: unknown,
  ) {
    return this.notifications.list(
      request.principal.userId,
      parseInput(z.uuid(), organizationId),
      parseInput(notificationListSchema, query),
    );
  }

  @Get('preferences')
  preferences(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
  ) {
    return this.notifications.preferences(
      request.principal.userId,
      parseInput(z.uuid(), organizationId),
    );
  }

  @Patch('preferences')
  updatePreferences(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Body() body: unknown,
  ) {
    return this.notifications.updatePreferences(
      request.principal.userId,
      parseInput(z.uuid(), organizationId),
      parseInput(notificationPreferencesSchema, body),
    );
  }

  @Post(':notificationId/read')
  read(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('notificationId') notificationId: string,
  ) {
    return this.notifications.markRead(
      request.principal.userId,
      parseInput(z.uuid(), organizationId),
      parseInput(z.uuid(), notificationId),
    );
  }
}
