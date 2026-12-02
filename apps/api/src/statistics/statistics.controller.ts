import {
  Body,
  Controller,
  Get,
  Header,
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
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { confirmResultSchema, updateStandingsConfigSchema } from './statistics.schemas.js';
import { StatisticsService } from './statistics.service.js';
import { FeatureGuardService } from '../entitlements/feature-guard.service.js';

const id = z.uuid();

@Controller('organizations/:organizationId/tournaments/:tournamentId/statistics')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
export class StatisticsController {
  constructor(
    private readonly statistics: StatisticsService,
    private readonly entitlements: FeatureGuardService,
  ) {}

  @Get()
  @RequirePermissions('statistics.read')
  summary(@Req() request: AuthenticatedRequest, @Param() params: Record<string, string>) {
    return this.statistics.privateSummary(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
    );
  }

  @Patch('configuration')
  @RequirePermissions('statistics.manage')
  configure(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    return this.statistics.configure(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
      parseInput(updateStandingsConfigSchema, body),
    );
  }

  @Post('matches/:matchId/confirm')
  @RequirePermissions('statistics.manage')
  confirm(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const input = parseInput(confirmResultSchema, body);
    return this.statistics.confirmResult(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
      parseInput(id, params.matchId),
      input.playerOfMatchId,
    );
  }

  @Post('rebuild')
  @RequirePermissions('statistics.rebuild')
  rebuild(@Req() request: AuthenticatedRequest, @Param() params: Record<string, string>) {
    return this.statistics.rebuild(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
    );
  }

  @Post('complete')
  @RequirePermissions('statistics.manage')
  complete(@Req() request: AuthenticatedRequest, @Param() params: Record<string, string>) {
    return this.statistics.complete(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
    );
  }

  @Get('export.csv')
  @RequirePermissions('statistics.read')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async export(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.entitlements.assertFeature(parseInput(id, params.tournamentId), 'csv_export');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="tournament-${parseInput(id, params.tournamentId)}-statistics.csv"`,
    );
    return this.statistics.csv(
      request.principal.userId,
      parseInput(id, params.organizationId),
      parseInput(id, params.tournamentId),
    );
  }
}

@Controller('public/tournaments/:slug')
export class PublicStatisticsController {
  constructor(private readonly statistics: StatisticsService) {}

  @Get('statistics')
  summary(@Param('slug') slug: string) {
    return this.statistics.publicSummary(slug);
  }

  @Get('teams/:teamId')
  team(@Param('slug') slug: string, @Param('teamId') teamId: string) {
    return this.statistics.publicTeam(slug, parseInput(id, teamId));
  }

  @Get('players/:playerId')
  player(@Param('slug') slug: string, @Param('playerId') playerId: string) {
    return this.statistics.publicPlayer(slug, parseInput(id, playerId));
  }
}
