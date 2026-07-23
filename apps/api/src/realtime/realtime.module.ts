import { Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway.js';
import { PublicLiveController } from './public-live.controller.js';
import { FixtureModule } from '../fixtures/fixture.module.js';

@Module({
  imports: [FixtureModule],
  controllers: [PublicLiveController],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
