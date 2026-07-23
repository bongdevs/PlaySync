import { Module } from '@nestjs/common';

import { DatabaseProbe } from './database.probe.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { ValkeyProbe } from './valkey.probe.js';

@Module({
  controllers: [HealthController],
  providers: [DatabaseProbe, ValkeyProbe, HealthService],
})
export class HealthModule {}
