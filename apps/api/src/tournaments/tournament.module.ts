import { Module } from '@nestjs/common';
import { OrganizationModule } from '../organizations/organization.module.js';
import { PublicTournamentController, TournamentController } from './tournament.controller.js';
import { TournamentService } from './tournament.service.js';

@Module({
  imports: [OrganizationModule],
  controllers: [TournamentController, PublicTournamentController],
  providers: [TournamentService],
})
export class TournamentModule {}
