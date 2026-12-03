import { Module } from '@nestjs/common';
import { MyPlayerProfileController, PublicPlayerController } from './player-profile.controller.js';
import { PlayerProfileService } from './player-profile.service.js';

@Module({
  controllers: [MyPlayerProfileController, PublicPlayerController],
  providers: [PlayerProfileService],
  exports: [PlayerProfileService],
})
export class PlayerProfileModule {}
