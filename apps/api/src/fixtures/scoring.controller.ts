import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { ScoringService } from './scoring.service.js';

const inputSchema = z.object({
  commandId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
  eventType: z.string().trim().min(1).max(120),
  payload: z.record(z.string(), z.unknown()).default({}),
  occurredAt: z.coerce.date().optional(),
});

@Controller('organizations/:organizationId/tournaments/:tournamentId/matches/:matchId/events')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
@RequirePermissions('matches.score')
export class ScoringController {
  constructor(private readonly scoring: ScoringService) {}
  @Get() events(@Req() request: AuthenticatedRequest, @Param() params: Record<string, string>) {
    return this.scoring.events(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
    );
  }
  @Post() append(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    return this.scoring.append(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      parseInput(inputSchema, body),
    );
  }

  @Get('snapshot')
  snapshot(@Req() request: AuthenticatedRequest, @Param() params: Record<string, string>) {
    return this.scoring.snapshot(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
    );
  }
}

/** Lists matches the signed-in user may score, for the scorer app's match picker. */
@Controller('scorer/matches')
@UseGuards(AccessGuard)
export class ScorerMatchesController {
  constructor(private readonly scoring: ScoringService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.scoring.scorableMatches(request.principal.userId);
  }
}
