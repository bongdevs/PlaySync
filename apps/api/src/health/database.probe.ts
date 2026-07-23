import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { createPrismaClient, type PrismaClient } from '@playsync/database';

@Injectable()
export class DatabaseProbe implements OnApplicationShutdown {
  private readonly client: PrismaClient;

  constructor() {
    this.client = createPrismaClient(getApiConfig().databaseUrl);
  }

  async ping(): Promise<void> {
    await this.client.$queryRawUnsafe('SELECT 1');
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
