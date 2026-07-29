import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Req,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { getApiConfig } from '@playsync/config';
import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { OrganizationPolicyGuard } from '../organizations/organization-policy.guard.js';
import { RequirePermissions } from '../organizations/permissions.decorator.js';
import { AccessGuard } from '../security/access.guard.js';
import { issueOverlaySchema, updateOverlaySchema } from './overlay.schemas.js';
import { OverlayService } from './overlay.service.js';

@Controller('organizations/:organizationId/tournaments/:tournamentId/matches/:matchId/overlay')
@UseGuards(AccessGuard, OrganizationPolicyGuard)
@RequirePermissions('overlays.manage')
export class OverlayOrganizerController {
  constructor(private readonly overlays: OverlayService) {}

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
  issue(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const input = parseInput(issueOverlaySchema, body);
    return this.overlays.issue(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      input.expiresAt,
    );
  }

  @Post('rotate')
  rotate(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @Body() body: unknown,
  ) {
    const input = parseInput(issueOverlaySchema, body);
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

  @Post('sponsor')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: getApiConfig().auth.maxUploadBytes, files: 1 } }),
  )
  sponsor(
    @Req() request: AuthenticatedRequest,
    @Param() params: Record<string, string>,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.overlays.uploadSponsor(
      request.principal.userId,
      params.organizationId!,
      params.tournamentId!,
      params.matchId!,
      file,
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
}
