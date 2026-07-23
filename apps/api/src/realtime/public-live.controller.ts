import { Controller, Get, Param } from '@nestjs/common';
import { ScoringService } from '../fixtures/scoring.service.js';

@Controller('public/tournaments/:slug/matches/:matchId')
export class PublicLiveController {
  constructor(private readonly scoring: ScoringService) {}
  @Get('snapshot') snapshot(@Param('slug') slug: string, @Param('matchId') matchId: string) {
    return this.scoring.publicSnapshot(slug, matchId);
  }
}
