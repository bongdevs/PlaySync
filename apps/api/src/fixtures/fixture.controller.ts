import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { FixtureService } from './fixture.service.js';
import {
  generateSchema,
  listSchema,
  matchSchema,
  rescheduleSchema,
  updateSchema,
} from './fixture.schemas.js';

const id = z.uuid();

@Controller('organizations/:organizationId/tournaments/:tournamentId/matches')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
export class FixtureController {
  constructor(private readonly fixtures: FixtureService) {}

  @Get()
  @RequirePermissions('fixtures.read')
  list(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = parseInput(listSchema, query);
    return this.fixtures.list(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      input.page,
      input.pageSize,
      input.search,
    );
  }

  @Post()
  @RequirePermissions('fixtures.manage')
  create(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.fixtures.create(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(matchSchema, body),
    );
  }

  @Post('generate')
  @RequirePermissions('fixtures.generate')
  generate(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.fixtures.generate(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(generateSchema, body),
    );
  }

  @Patch('schedule')
  @RequirePermissions('fixtures.manage')
  reschedule(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.fixtures.reschedule(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(rescheduleSchema, body),
    );
  }

  @Patch(':matchId')
  @RequirePermissions('fixtures.manage')
  update(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Param('matchId') matchId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.fixtures.update(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(id, matchId),
      parseInput(updateSchema, body),
    );
  }

  @Delete(':matchId')
  @RequirePermissions('fixtures.manage')
  delete(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Param('matchId') matchId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.fixtures.delete(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(id, matchId),
    );
  }

  @Post(':matchId/officials/:officialId')
  @RequirePermissions('fixtures.manage')
  assignOfficial(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Param('matchId') matchId: string,
    @Param('officialId') officialId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const type = z.object({ type: z.enum(['OFFICIAL', 'SCORER']) }).parse(body).type;
    return this.fixtures.assignOfficial(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(id, matchId),
      parseInput(id, officialId),
      type,
    );
  }

  @Patch(':matchId/assignment')
  @RequirePermissions('fixtures.manage')
  setAssignment(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Param('matchId') matchId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = z
      .object({ officialId: id.nullable(), type: z.enum(['OFFICIAL', 'SCORER']) })
      .parse(body);
    return this.fixtures.setOfficial(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(id, matchId),
      input.officialId,
      input.type,
    );
  }
}

@Controller('public/tournaments')
export class PublicFixtureController {
  constructor(private readonly fixtureService: FixtureService) {}
  @Get(':slug/fixtures') fixtures(@Param('slug') slug: string) {
    return this.fixtureService.publicFixtures(slug);
  }
}

@Controller('public')
export class PublicHomeController {
  constructor(private readonly fixtureService: FixtureService) {}
  /** Live, upcoming and recent matches plus running tournaments, for the public home page. */
  @Get('home') home() {
    return this.fixtureService.publicHome();
  }
  /** Every public match on air right now, plus what starts next, for the /live page. */
  @Get('live') async live() {
    const { live, upcoming } = await this.fixtureService.publicHome({ liveTake: 60 });
    return { live, upcoming };
  }
}
