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
import {
  createProfileSchema,
  profileCodeSchema,
  publicSearchSchema,
  updateProfileSchema,
} from './player-profile.schemas.js';
import { PlayerProfileService } from './player-profile.service.js';

const id = z.uuid();
const uploadLimit = getApiConfig().auth.maxUploadBytes;

/** The signed-in user's own cricket and football profiles. */
@Controller('me/player-profiles')
@UseGuards(AccessGuard)
export class MyPlayerProfileController {
  constructor(private readonly profiles: PlayerProfileService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.profiles.mine(request.principal.userId);
  }
  @Post()
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.profiles.create(request.principal.userId, parseInput(createProfileSchema, body));
  }
  @Patch(':profileId')
  update(
    @Param('profileId') profileId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.profiles.update(
      request.principal.userId,
      parseInput(id, profileId),
      parseInput(updateProfileSchema, body),
    );
  }
  @Delete(':profileId')
  remove(@Param('profileId') profileId: string, @Req() request: AuthenticatedRequest) {
    return this.profiles.remove(request.principal.userId, parseInput(id, profileId));
  }
  @Post(':profileId/photo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: uploadLimit, files: 1 } }))
  photo(
    @Param('profileId') profileId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.profiles.uploadPhoto(request.principal.userId, parseInput(id, profileId), file);
  }
}

/** Anyone can browse player profiles and their records. */
@Controller('public/players')
export class PublicPlayerController {
  constructor(private readonly profiles: PlayerProfileService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.profiles.publicList(parseInput(publicSearchSchema, query));
  }
  @Get(':code')
  profile(@Param('code') code: string) {
    return this.profiles.publicProfile(parseInput(profileCodeSchema, code));
  }
  @Get(':code/photo')
  async photo(@Param('code') code: string, @Res({ passthrough: true }) response: Response) {
    const { contentType, data } = await this.profiles.photo(parseInput(profileCodeSchema, code));
    response.setHeader('Content-Type', contentType);
    response.setHeader('Content-Length', data.byteLength.toString());
    response.setHeader('Cache-Control', 'public, max-age=86400');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(data);
  }
}
