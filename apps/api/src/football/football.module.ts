import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { OrganizationModule } from '../organizations/organization.module.js';
import { SecurityModule } from '../security/security.module.js';
import { FootballController, PublicFootballController } from './football.controller.js';
import { FootballService } from './football.service.js';

@Module({
  imports: [DatabaseModule, OrganizationModule, SecurityModule],
  controllers: [FootballController, PublicFootballController],
  providers: [FootballService],
})
export class FootballModule {}
