import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { SensitiveAdminGuard } from '../admin/sensitive-admin.guard.js';
import {
  extensionSchema,
  updateFeatureSchema,
  updatePlanSchema,
  upgradePreviewSchema,
  upgradeSchema,
} from './entitlement.schemas.js';
import { EntitlementService } from './entitlement.service.js';
import { PlatformAdminGuard } from './platform-admin.guard.js';

const id = z.uuid();

@Controller('admin/entitlements')
@UseGuards(AccessGuard, PlatformAdminGuard)
export class EntitlementAdminController {
  constructor(private readonly entitlements: EntitlementService) {}

  @Get('plans')
  plans() {
    return this.entitlements.plans();
  }

  @Patch('plans/:planId')
  @UseGuards(SensitiveAdminGuard)
  updatePlan(
    @Req() request: AuthenticatedRequest,
    @Param('planId') planId: string,
    @Body() body: unknown,
  ) {
    return this.entitlements.updatePlan(
      request.principal.userId,
      parseInput(id, planId),
      parseInput(updatePlanSchema, body),
    );
  }

  @Get('features')
  features() {
    return this.entitlements.features();
  }

  @Patch('features/:key')
  @UseGuards(SensitiveAdminGuard)
  updateFeature(
    @Req() request: AuthenticatedRequest,
    @Param('key') key: string,
    @Body() body: unknown,
  ) {
    return this.entitlements.updateFeature(
      request.principal.userId,
      key,
      parseInput(updateFeatureSchema, body),
    );
  }

  @Post('expire')
  @UseGuards(SensitiveAdminGuard)
  expire() {
    return this.entitlements.expireDue();
  }
}

@Controller('organizations/:organizationId/tournaments/:tournamentId/entitlement')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
export class TournamentEntitlementController {
  constructor(private readonly entitlements: EntitlementService) {}

  @Get('plans')
  @RequirePermissions('tournaments.read')
  plans() {
    return this.entitlements.plans();
  }

  @Get()
  @RequirePermissions('tournaments.read')
  get(@Req() request: AuthenticatedRequest, @Param() params: Record<string, string>) {
    return this.entitlements.tournament(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
    );
  }

  @Post('upgrade-preview')
  @RequirePermissions('tournaments.manage')
  preview(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const input = parseInput(upgradePreviewSchema, body);
    return this.entitlements.preview(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
      input.planId,
    );
  }

  @Post('upgrade')
  @RequirePermissions('tournaments.manage')
  upgrade(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const input = parseInput(upgradeSchema, body);
    return this.entitlements.upgrade(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
      input.planId,
      input.idempotencyKey,
    );
  }

  @Post('extend')
  @RequirePermissions('tournaments.manage')
  extend(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const input = parseInput(extensionSchema, body);
    return this.entitlements.extend(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
      input.days,
      input.idempotencyKey,
    );
  }
}
