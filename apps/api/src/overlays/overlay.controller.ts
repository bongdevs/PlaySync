import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { getApiConfig } from '@playsync/config';
import type { AuthenticatedRequest } from '../common/request.js';
import type { Response } from 'express';
import { z } from 'zod';
import { parseInput } from '../common/validation.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { cueOverlaySchema, issueOverlaySchema, updateOverlaySchema } from './overlay.schemas.js';
import { OverlayService } from './overlay.service.js';
import { FeatureGuardService } from '../entitlements/feature-guard.service.js';

@Controller('organizations/:organizationId/tournaments/:tournamentId/matches/:matchId/overlay')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
@RequirePermissions('overlays.manage')
export class OverlayOrganizerController {
  constructor(
    private readonly overlays: OverlayService,
    private readonly entitlements: FeatureGuardService,
  ) {}

  @Get()
  studio(@Req() request: AuthenticatedRequest, @Param() params: Record<string, string>) {
    return this.overlays.studio(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
    );
  }

  @Post('issue')
  async issue(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const input = parseInput(issueOverlaySchema, body);
    await this.entitlements.assertFeature(params.tournamentId!, 'basic_overlay');
    return this.overlays.issue(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      input.expiresAt,
    );
  }

  @Post('rotate')
  async rotate(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const input = parseInput(issueOverlaySchema, body);
    await this.entitlements.assertFeature(params.tournamentId!, 'basic_overlay');
    return this.overlays.rotate(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      input.expiresAt,
    );
  }

  @Patch()
  update(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    return this.overlays.update(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      parseInput(updateOverlaySchema, body),
    );
  }

  /** Play an animation on air now (the operator's manual FOUR / SIX / WICKET button). */
  @Post('cue')
  cue(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    return this.overlays.cue(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      parseInput(cueOverlaySchema, body).eventType,
    );
  }

  @Post('sponsor')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: getApiConfig().auth.maxUploadBytes, files: 1 } }),
  )
  async sponsor(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    await this.entitlements.assertFeature(params.tournamentId!, 'custom_branding');
    return this.overlays.uploadSponsor(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      file,
    );
  }
}

const assetKindSchema = z.enum(['sponsor', 'tournament-logo']);

@Controller(
  'organizations/:organizationId/tournaments/:tournamentId/matches/:matchId/overlay/assets',
)
@UseGuards(AccessGuard, OrganizationPolicyGuard)
@RequirePermissions('overlays.manage')
export class OverlayAssetController {
  constructor(
    private readonly overlays: OverlayService,
    private readonly entitlements: FeatureGuardService,
  ) {}

  @Post(':kind')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: getApiConfig().auth.maxUploadBytes, files: 1 } }),
  )
  async upload(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Query('name') name: string | undefined,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    await this.entitlements.assertFeature(params.tournamentId!, 'custom_branding');
    return this.overlays.uploadAsset(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      file,
      parseInput(assetKindSchema, params.kind),
      name ? parseInput(z.string().trim().min(1).max(60), name) : undefined,
    );
  }
}

@Controller('overlays')
export class OverlayPublicController {
  constructor(private readonly overlays: OverlayService) {}

  @Get(':token/snapshot')
  snapshot(@Param('token') token: string) {
    return this.overlays.snapshot(token);
  }

  @Get(':token/assets/:assetId')
  async asset(
    @Param('token') token: string,
    @Param('assetId') rawAssetId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { asset, data } = await this.overlays.asset(token, parseInput(z.uuid(), rawAssetId));
    response.setHeader('Content-Type', asset.contentType);
    response.setHeader('Content-Length', data.byteLength.toString());
    response.setHeader('Cache-Control', 'private, max-age=300');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    return new StreamableFile(data);
  }
}
