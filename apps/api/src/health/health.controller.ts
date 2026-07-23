import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { HealthResponse } from '@playsync/shared-types';
import type { Response } from 'express';

import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(HealthService) private readonly healthService: HealthService) {}

  @Get('live')
  liveness(): Readonly<{ service: 'playsync-api'; status: 'ok'; timestamp: string }> {
    return {
      service: 'playsync-api',
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get()
  async readiness(@Res({ passthrough: true }) response: Response): Promise<HealthResponse> {
    const health = await this.healthService.readiness();
    response.status(health.status === 'ok' ? 200 : 503);
    return health;
  }
}
