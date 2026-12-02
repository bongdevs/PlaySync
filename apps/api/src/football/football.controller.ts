import { Body, Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { footballSettingsSchema } from './football.schemas.js';
import { FootballService } from './football.service.js';

const id = z.uuid();

@Controller('organizations/:organizationId/tournaments/:tournamentId/football')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
export class FootballController {
  constructor(private readonly football: FootballService) {}

  @Get()
  @RequirePermissions('fixtures.read')
  summary(@Req() request: AuthenticatedRequest, @Param() params: Record<string, string>) {
    return this.football.privateSummary(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
    );
  }

  @Patch('settings')
  @RequirePermissions('fixtures.manage')
  configure(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    return this.football.configure(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
      parseInput(footballSettingsSchema, body),
    );
  }
}

@Controller('public/tournaments/:slug/football')
export class PublicFootballController {
  constructor(private readonly football: FootballService) {}

  @Get()
  summary(@Param('slug') slug: string) {
    return this.football.publicSummary(slug);
  }

  @Get('matches/:matchId')
  match(@Param('slug') slug: string, @Param('matchId') matchId: string) {
    return this.football.publicMatch(slug, parseInput(id, matchId));
  }
}
