import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { Redis } from 'ioredis';

@Injectable()
export class ValkeyProbe implements OnApplicationShutdown {
  private readonly client: Redis;

  constructor() {
    this.client = new Redis(getApiConfig().valkeyUrl, {
      enableOfflineQueue: false,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    this.client.on('error', () => undefined);
  }

  async ping(): Promise<void> {
    if (this.client.status === 'wait' || this.client.status === 'end') {
      await this.client.connect();
    }
    await this.client.ping();
  }

  onApplicationShutdown(): void {
    this.client.disconnect();
  }
}
