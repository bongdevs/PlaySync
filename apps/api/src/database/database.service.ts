import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { PrismaClient } from '@playsync/database';

@Injectable()
export class DatabaseService extends PrismaClient implements OnApplicationShutdown {
  constructor() {
    super({ datasources: { db: { url: getApiConfig().databaseUrl } } });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
