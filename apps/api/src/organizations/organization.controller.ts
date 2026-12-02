import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { AccessGuard } from '../security/access.guard.js';
import { CookieService } from '../security/cookie.service.js';
import { OrganizationPolicyGuard } from './organization-policy.guard.js';
import {
  changeRoleSchema,
  transferOwnershipSchema,
  createOrganizationSchema,
  inviteMemberSchema,
  organizationIdSchema,
  switchOrganizationSchema,
  updateOrganizationSchema,
} from './organization.schemas.js';
import { OrganizationService } from './organization.service.js';
import { RequirePermissions } from './permissions.decorator.js';

@Controller()
@UseGuards(AccessGuard)
export class OrganizationController {
  constructor(
    private readonly organizations: OrganizationService,
    private readonly cookies: CookieService,
  ) {}

  @Post('organizations')
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.organizations.create(
      request.principal.userId,
      parseInput(createOrganizationSchema, body),
    );
  }

  @Patch('organizations/:organizationId')
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('organization.update')
  update(
    @Param('organizationId') rawId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.organizations.update(
      request.principal.userId,
      parseInput(organizationIdSchema, rawId),
      parseInput(updateOrganizationSchema, body),
    );
  }

  @Get('organizations/:organizationId/members')
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('members.read')
  members(@Param('organizationId') id: string) {
    return this.organizations.listMembers(parseInput(organizationIdSchema, id));
  }

  @Get('organizations/:organizationId/export')
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('organization.read')
  async exportData(
    @Param('organizationId') rawId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const organizationId = parseInput(organizationIdSchema, rawId);
    const bundle = await this.organizations.exportData(request.principal.userId, organizationId);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="playsync-${organizationId}.json"`,
    );
    return bundle;
  }

  @Delete('organizations/:organizationId')
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('organization.update')
  requestDeletion(@Param('organizationId') rawId: string, @Req() request: AuthenticatedRequest) {
    return this.organizations.requestDeletion(
      request.principal.userId,
      parseInput(organizationIdSchema, rawId),
    );
  }

  @Post('organizations/:organizationId/deletion/cancel')
  @HttpCode(200)
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('organization.update')
  cancelDeletion(@Param('organizationId') rawId: string, @Req() request: AuthenticatedRequest) {
    return this.organizations.cancelDeletion(
      request.principal.userId,
      parseInput(organizationIdSchema, rawId),
    );
  }

  @Post('organizations/:organizationId/invitations')
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('members.manage')
  invite(
    @Param('organizationId') rawId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.organizations.invite(
      request.principal.userId,
      parseInput(organizationIdSchema, rawId),
      parseInput(inviteMemberSchema, body),
    );
  }

  @Delete('organizations/:organizationId/members/:memberId')
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('members.manage')
  remove(
    @Param('organizationId') rawId: string,
    @Param('memberId') rawMemberId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.organizations.removeMember(
      request.principal.userId,
      parseInput(organizationIdSchema, rawId),
      parseInput(z.uuid(), rawMemberId),
    );
  }

  @Patch('organizations/:organizationId/members/:memberId/role')
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('members.manage')
  changeRole(
    @Param('organizationId') rawId: string,
    @Param('memberId') rawMemberId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = parseInput(changeRoleSchema, body);
    return this.organizations.changeRole(
      request.principal.userId,
      parseInput(organizationIdSchema, rawId),
      parseInput(z.uuid(), rawMemberId),
      input.roleCode,
    );
  }

  @Post('organizations/:organizationId/ownership-transfer')
  @HttpCode(200)
  @UseGuards(OrganizationPolicyGuard)
  @RequirePermissions('members.manage')
  transferOwnership(
    @Param('organizationId') rawId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = parseInput(transferOwnershipSchema, body);
    return this.organizations.transferOwnership(
      request.principal.userId,
      parseInput(organizationIdSchema, rawId),
      input.memberId,
      input.password,
    );
  }

  @Post('organizations/switch')
  @HttpCode(200)
  async switch(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { organizationId } = parseInput(switchOrganizationSchema, body);
    await this.organizations.canSwitch(request.principal.userId, organizationId);
    this.cookies.setActiveOrganization(response, organizationId);
    return { activeOrganizationId: organizationId };
  }

  @Post('invitations/accept')
  @HttpCode(200)
  accept(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const { token } = parseInput(z.object({ token: z.string().min(32).max(512) }), body);
    return this.organizations.respond(request.principal.userId, token, true);
  }

  @Post('invitations/reject')
  @HttpCode(200)
  reject(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const { token } = parseInput(z.object({ token: z.string().min(32).max(512) }), body);
    return this.organizations.respond(request.principal.userId, token, false);
  }
}
