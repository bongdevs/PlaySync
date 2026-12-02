import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { PlatformAdminGuard } from '../entitlements/platform-admin.guard.js';
import { AccessGuard } from '../security/access.guard.js';
import { AdminService } from './admin.service.js';
import {
  announcementSchema,
  couponSchema,
  entitlementExtensionSchema,
  featureFlagSchema,
  pageSchema,
  pageSizeSchema,
  reauthenticateSchema,
  reasonSchema,
  refundSchema,
  reviewSchema,
  searchSchema,
  supportAccessSchema,
  supportNoteSchema,
  uuidSchema,
} from './admin.schemas.js';
import { SensitiveAdminGuard } from './sensitive-admin.guard.js';

@Controller('admin/operations')
@UseGuards(AccessGuard, PlatformAdminGuard)
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  private pagination(query: Record<string, string | undefined>) {
    return {
      page: parseInput(pageSchema, query.page),
      pageSize: parseInput(pageSizeSchema, query.pageSize),
      search: parseInput(searchSchema, query.search),
    };
  }

  @Get('dashboard') dashboard() {
    return this.admin.dashboard();
  }
  @Get('users') users(@Query() query: Record<string, string | undefined>) {
    return this.admin.users(this.pagination(query));
  }
  @Get('organizations') organizations(@Query() query: Record<string, string | undefined>) {
    return this.admin.organizations(this.pagination(query));
  }
  @Get('tournaments') tournaments(@Query() query: Record<string, string | undefined>) {
    return this.admin.tournaments(this.pagination(query));
  }
  @Get('resources/:kind') resources(
    @Param('kind') kind: string,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.admin.operations(kind, this.pagination(query));
  }
  @Get('audit') audit(@Query() query: Record<string, string | undefined>) {
    return this.admin.auditLogs(this.pagination(query));
  }
  @Get('security') security(@Req() request: AuthenticatedRequest) {
    return this.admin.security(request.principal.userId);
  }
  @Get('support/active') activeSupport(@Req() request: AuthenticatedRequest) {
    return this.admin.activeSupport(request.principal.userId);
  }

  @Post('reauthenticate')
  reauthenticate(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(reauthenticateSchema, body);
    return this.admin.reauthenticate(
      request.principal.userId,
      request.principal.sessionId,
      input.password,
    );
  }

  @Post('support')
  @UseGuards(SensitiveAdminGuard)
  grantSupport(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.admin.grantSupport(request.principal.userId, parseInput(supportAccessSchema, body));
  }

  @Post('support/:id/revoke')
  @UseGuards(SensitiveAdminGuard)
  revokeSupport(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.admin.revokeSupport(
      request.principal.userId,
      parseInput(uuidSchema, id),
      parseInput(reasonSchema, body).reason,
    );
  }

  @Post('notes')
  addNote(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.admin.addNote(request.principal.userId, parseInput(supportNoteSchema, body));
  }

  @Patch(':kind/:id/status/:state')
  @UseGuards(SensitiveAdminGuard)
  changeStatus(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const kind = parseInput(zodKind, params.kind);
    const state = parseInput(zodState, params.state);
    return this.admin.changeStatus(
      request.principal.userId,
      kind,
      parseInput(uuidSchema, params.id),
      state === 'active',
      parseInput(reasonSchema, body).reason,
    );
  }

  @Post('coupons')
  @UseGuards(SensitiveAdminGuard)
  coupon(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.admin.saveCoupon(request.principal.userId, parseInput(couponSchema, body));
  }

  @Post('flags')
  @UseGuards(SensitiveAdminGuard)
  flag(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.admin.saveFlag(request.principal.userId, parseInput(featureFlagSchema, body));
  }

  @Post('announcements')
  @UseGuards(SensitiveAdminGuard)
  announcement(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.admin.saveAnnouncement(
      request.principal.userId,
      parseInput(announcementSchema, body),
    );
  }

  @Post('payments/:id/review')
  @UseGuards(SensitiveAdminGuard)
  review(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(reviewSchema, body);
    return this.admin.reviewPayment(
      request.principal.userId,
      parseInput(uuidSchema, id),
      input.decision,
      input.reason,
    );
  }

  @Post('payments/:id/refund')
  @UseGuards(SensitiveAdminGuard)
  refund(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(refundSchema, body);
    return this.admin.refund(
      request.principal.userId,
      parseInput(uuidSchema, id),
      input.amountMinor,
      input.reason,
    );
  }

  @Post('entitlements/:id/extend')
  @UseGuards(SensitiveAdminGuard)
  extend(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(entitlementExtensionSchema, body);
    return this.admin.extendEntitlement(
      request.principal.userId,
      parseInput(uuidSchema, id),
      input.days,
      input.reason,
    );
  }

  @Get('audit.csv')
  @UseGuards(SensitiveAdminGuard)
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('content-disposition', 'attachment; filename="platform-audit.csv"')
  auditCsv(@Query() query: Record<string, string | undefined>) {
    return this.admin.auditCsv(this.pagination(query));
  }
}

import { z } from 'zod';
const zodKind = z.enum(['user', 'organization', 'tournament']);
const zodState = z.enum(['active', 'suspended']);
