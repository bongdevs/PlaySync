import { Inject, Injectable } from '@nestjs/common';
import type { DependencyStatus, HealthResponse } from '@playsync/shared-types';

import { DatabaseProbe } from './database.probe.js';
import { ValkeyProbe } from './valkey.probe.js';

@Injectable()
export class HealthService {
  constructor(
    @Inject(DatabaseProbe) private readonly database: DatabaseProbe,
    @Inject(ValkeyProbe) private readonly valkey: ValkeyProbe,
  ) {}

  async readiness(): Promise<HealthResponse> {
    const [database, valkey] = await Promise.all([
      this.check(() => this.database.ping()),
      this.check(() => this.valkey.ping()),
    ]);
    const status = database.status === 'up' && valkey.status === 'up' ? 'ok' : 'degraded';

    return {
      service: 'playsync-api',
      status,
      timestamp: new Date().toISOString(),
      dependencies: {
        database,
        valkey,
      },
    };
  }

  private async check(probe: () => Promise<void>): Promise<DependencyStatus> {
    const startedAt = performance.now();

    try {
      await probe();
      return {
        status: 'up',
        latencyMs: Math.round(performance.now() - startedAt),
      };
    } catch (error: unknown) {
      return {
        status: 'down',
        latencyMs: Math.round(performance.now() - startedAt),
        message: error instanceof Error ? error.message : 'Dependency check failed',
      };
    }
  }
}
