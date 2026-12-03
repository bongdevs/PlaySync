import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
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
import { AccessGuard } from '../security/access.guard.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import {
  createTournamentSchema,
  duplicateTournamentSchema,
  slugQuerySchema,
  tournamentAssignmentSchema,
  tournamentListQuerySchema,
  transitionTournamentSchema,
  updateTournamentSchema,
} from './tournament.schemas.js';
import { TournamentService } from './tournament.service.js';

const idSchema = z.uuid();
const assetKindSchema = z.enum(['logo', 'cover', 'rules', 'sponsor']);
const uploadLimit = getApiConfig().auth.maxUploadBytes;

@Controller('organizations/:organizationId/tournaments')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
export class TournamentController {
  constructor(private readonly tournaments: TournamentService) {}

  @Get()
  @RequirePermissions('tournaments.read')
  list(@Param('organizationId') organizationId: string, @Query() query: unknown) {
    const filters = parseInput(tournamentListQuerySchema, query);
    return this.tournaments.list(parseInput(idSchema, organizationId), filters.status);
  }

  @Get('options/venues')
  @RequirePermissions('tournaments.read')
  venues(@Param('organizationId') organizationId: string) {
    return this.tournaments.venues(parseInput(idSchema, organizationId));
  }

  @Get(':tournamentId')
  @RequirePermissions('tournaments.read')
  get(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
  ) {
    return this.tournaments.get(
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
    );
  }

  @Post()
  @RequirePermissions('tournaments.manage')
  create(
    @Param('organizationId') organizationId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.create(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(createTournamentSchema, body),
    );
  }

  @Patch(':tournamentId')
  @RequirePermissions('tournaments.manage')
  update(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.update(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
      parseInput(updateTournamentSchema, body),
    );
  }

  @Delete(':tournamentId')
  @RequirePermissions('tournaments.manage')
  delete(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.delete(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
    );
  }

  @Post(':tournamentId/duplicate')
  @RequirePermissions('tournaments.manage')
  duplicate(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.duplicate(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
      parseInput(duplicateTournamentSchema, body),
    );
  }

  @Post(':tournamentId/publish')
  @HttpCode(200)
  @RequirePermissions('tournaments.publish')
  publish(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.publish(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
    );
  }

  @Post(':tournamentId/status')
  @HttpCode(200)
  @RequirePermissions('tournaments.publish')
  transition(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const { status } = parseInput(transitionTournamentSchema, body);
    return this.tournaments.transition(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
      status,
    );
  }

  @Post(':tournamentId/archive')
  @HttpCode(200)
  @RequirePermissions('tournaments.publish')
  archive(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.archive(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
    );
  }

  @Post(':tournamentId/assignments')
  @RequirePermissions('tournaments.assign')
  assign(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.assign(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
      parseInput(tournamentAssignmentSchema, body),
    );
  }

  @Delete(':tournamentId/assignments/:assignmentId')
  @RequirePermissions('tournaments.assign')
  unassign(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Param('assignmentId') assignmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.unassign(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
      parseInput(idSchema, assignmentId),
    );
  }

  @Post(':tournamentId/assets/:kind')
  @RequirePermissions('tournaments.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: uploadLimit, files: 1 } }))
  upload(
    @Param('organizationId') organizationId: string,
    @Param('tournamentId') tournamentId: string,
    @Param('kind') kind: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tournaments.upload(
      request.principal.userId,
      parseInput(idSchema, organizationId),
      parseInput(idSchema, tournamentId),
      parseInput(assetKindSchema, kind),
      file,
    );
  }
}

@Controller()
export class PublicTournamentController {
  constructor(private readonly tournaments: TournamentService) {}

  @Get('sports')
  sports() {
    return this.tournaments.sports();
  }

  @Get('public/tournaments/slug-availability')
  slugAvailability(@Query() query: unknown) {
    return this.tournaments.slugAvailable(parseInput(slugQuerySchema, query).slug);
  }

  @Get('public/tournaments/:slug')
  tournament(@Param('slug') slug: string) {
    return this.tournaments.publicBySlug(parseInput(slugQuerySchema.shape.slug, slug));
  }

  @Get('uploads/:assetId')
  async asset(@Param('assetId') assetId: string, @Res({ passthrough: true }) response: Response) {
    const { asset, data } = await this.tournaments.publicAsset(parseInput(idSchema, assetId));
    response.setHeader('Content-Type', asset.contentType);
    response.setHeader('Content-Length', data.byteLength.toString());
    response.setHeader('Cache-Control', 'public, max-age=3600');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(data);
  }
}
