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
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { getApiConfig } from '@playsync/config';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { ParticipantService } from './participant.service.js';
import {
  csvSchema,
  officialSchema,
  listSchema,
  playerSchema,
  profileRosterSchema,
  profileSearchSchema,
  registrationStatusSchema,
  rosterSchema,
  teamSchema,
  venueSchema,
} from './participant.schemas.js';

const id = z.uuid();
const kind = z.enum(['teams', 'players']);
const uploadLimit = getApiConfig().auth.maxUploadBytes;

@Controller('organizations/:organizationId')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
export class ParticipantController {
  constructor(private readonly participants: ParticipantService) {}

  @Get('teams')
  @RequirePermissions('participants.read')
  teams(
    @Param('organizationId') organizationId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.teams(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(listSchema, query),
    );
  }
  @Get('teams/:teamId')
  @RequirePermissions('participants.read')
  team(
    @Param('organizationId') organizationId: string,
    @Param('teamId') teamId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.team(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, teamId),
    );
  }
  @Post('teams')
  @RequirePermissions('participants.manage')
  createTeam(
    @Param('organizationId') organizationId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.createTeam(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(teamSchema, body),
    );
  }
  @Patch('teams/:teamId')
  // Organizers or assigned team managers; the service enforces team scope.
  @RequirePermissions('participants.read')
  updateTeam(
    @Param('organizationId') organizationId: string,
    @Param('teamId') teamId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.updateTeam(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, teamId),
      parseInput(teamSchema.partial(), body),
    );
  }
  @Delete('teams/:teamId')
  @RequirePermissions('participants.manage')
  deleteTeam(
    @Param('organizationId') organizationId: string,
    @Param('teamId') teamId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.deleteTeam(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, teamId),
    );
  }

  @Post('teams/:teamId/logo')
  @RequirePermissions('participants.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: uploadLimit, files: 1 } }))
  uploadTeamLogo(
    @Param('organizationId') organizationId: string,
    @Param('teamId') teamId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.uploadTeamLogo(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, teamId),
      file,
    );
  }

  @Get('players')
  @RequirePermissions('participants.read')
  players(
    @Param('organizationId') organizationId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.players(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(listSchema, query),
    );
  }
  @Post('players')
  // Organizers or assigned team managers; the service enforces team scope.
  @RequirePermissions('participants.read')
  createPlayer(
    @Param('organizationId') organizationId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.createPlayer(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(playerSchema, body),
    );
  }
  @Patch('players/:playerId')
  @RequirePermissions('participants.manage')
  updatePlayer(
    @Param('organizationId') organizationId: string,
    @Param('playerId') playerId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.updatePlayer(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, playerId),
      parseInput(playerSchema.partial(), body),
    );
  }
  @Delete('players/:playerId')
  @RequirePermissions('participants.manage')
  deletePlayer(
    @Param('organizationId') organizationId: string,
    @Param('playerId') playerId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.deletePlayer(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, playerId),
    );
  }

  @Post('players/:playerId/photo')
  @RequirePermissions('participants.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: uploadLimit, files: 1 } }))
  uploadPlayerPhoto(
    @Param('organizationId') organizationId: string,
    @Param('playerId') playerId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.uploadPlayerPhoto(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, playerId),
      file,
    );
  }

  @Get('venues')
  @RequirePermissions('participants.read')
  venues(
    @Param('organizationId') organizationId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.venues(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(listSchema, query),
    );
  }
  @Post('venues')
  @RequirePermissions('participants.manage')
  createVenue(
    @Param('organizationId') organizationId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.createVenue(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(venueSchema, body),
    );
  }
  @Patch('venues/:venueId')
  @RequirePermissions('participants.manage')
  updateVenue(
    @Param('organizationId') organizationId: string,
    @Param('venueId') venueId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.updateVenue(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, venueId),
      parseInput(venueSchema.partial(), body),
    );
  }

  @Get('officials')
  @RequirePermissions('participants.read')
  officials(
    @Param('organizationId') organizationId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.officials(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(listSchema, query),
    );
  }
  @Post('officials')
  @RequirePermissions('participants.manage')
  createOfficial(
    @Param('organizationId') organizationId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.createOfficial(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(officialSchema, body),
    );
  }
  @Patch('officials/:officialId')
  @RequirePermissions('participants.manage')
  updateOfficial(
    @Param('organizationId') organizationId: string,
    @Param('officialId') officialId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.updateOfficial(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, officialId),
      parseInput(officialSchema.partial(), body),
    );
  }
  @Delete('officials/:officialId')
  @RequirePermissions('participants.manage')
  deleteOfficial(
    @Param('organizationId') organizationId: string,
    @Param('officialId') officialId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.deleteOfficial(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, officialId),
    );
  }

  @Get('tournaments/:tournamentId/roster')
  @RequirePermissions('participants.read')
  roster(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.roster(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(listSchema, query),
    );
  }
  @Post('tournaments/:tournamentId/roster')
  // Organizers or assigned team managers; the service enforces team scope.
  @RequirePermissions('participants.read')
  upsertRoster(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.upsertRoster(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(rosterSchema, body),
    );
  }
  @Get('player-profiles')
  @RequirePermissions('participants.read')
  searchProfiles(
    @Param('organizationId') organizationId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.searchProfiles(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(profileSearchSchema, query),
    );
  }
  @Post('tournaments/:tournamentId/roster/profile')
  // Organizers or assigned team managers; the service enforces team scope.
  @RequirePermissions('participants.read')
  addProfileToRoster(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.addProfileToRoster(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(profileRosterSchema, body),
    );
  }
  @Delete('tournaments/:tournamentId/roster/:rosterId')
  // Organizers or assigned team managers; the service enforces team scope.
  @RequirePermissions('participants.read')
  removeRoster(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Param('rosterId') rosterId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.removeRoster(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(id, rosterId),
    );
  }
  @Get('tournaments/:tournamentId/registrations')
  @RequirePermissions('participants.read')
  registrations(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.registrations(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
    );
  }
  @Post('tournaments/:tournamentId/registrations/:teamId')
  @RequirePermissions('participants.manage')
  register(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Param('teamId') teamId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.registerTeam(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, tournamentId),
      parseInput(id, teamId),
    );
  }
  @Patch('registrations/:registrationId')
  @RequirePermissions('participants.manage')
  updateRegistration(
    @Param('organizationId') organizationId: string,
    @Param('registrationId') registrationId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = parseInput(registrationStatusSchema, body);
    return this.participants.updateRegistration(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(id, registrationId),
      { ...input, notes: input.notes ?? null },
    );
  }

  @Post(':kind/import/preview')
  @RequirePermissions('participants.manage')
  previewImport(
    @Param('organizationId') organizationId: string,
    @Param('kind') rawKind: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.previewCsv(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(csvSchema, body).csv,
      parseInput(kind, rawKind),
    );
  }
  @Post(':kind/import')
  @RequirePermissions('participants.manage')
  import(
    @Param('organizationId') organizationId: string,
    @Param('kind') rawKind: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.participants.importCsv(
      request.principal.userId,
      parseInput(id, organizationId),
      parseInput(csvSchema, body).csv,
      parseInput(kind, rawKind),
    );
  }
  @Get(':kind/export')
  @RequirePermissions('participants.read')
  async export(
    @Param('organizationId') organizationId: string,
    @Param('kind') rawKind: string,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const parsedKind = parseInput(kind, rawKind);
    const query = { page: 1, pageSize: 10_000 };
    const result =
      parsedKind === 'teams'
        ? await this.participants.teams(
            request.principal.userId,
            parseInput(id, organizationId),
            query,
          )
        : await this.participants.players(
            request.principal.userId,
            parseInput(id, organizationId),
            query,
          );
    const csv = this.participants.exportCsv(
      result.items as Array<Record<string, unknown>>,
      parsedKind,
    );
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="playsync-${parsedKind}.csv"`);
    response.send(csv);
  }
}
