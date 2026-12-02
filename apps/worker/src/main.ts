import { getApiConfig } from '@playsync/config';
import { createPrismaClient } from '@playsync/database';
import { Redis } from 'ioredis';

import { WorkerRuntime, type WorkerDependency } from './worker-runtime.js';
import { entitlementExpiryDependency } from './entitlement-expiry.js';
import { notificationDeliveryDependency } from './notification-delivery.js';
import { localFileRemover, organizationRetentionDependency } from './organization-retention.js';

const config = getApiConfig();
const prisma = createPrismaClient(config.databaseUrl);
const valkey = new Redis(config.valkeyUrl, {
  enableOfflineQueue: false,
  lazyConnect: true,
  maxRetriesPerRequest: 1,
});
valkey.on('error', () => undefined);

const databaseDependency: WorkerDependency = {
  connect: async () => prisma.$connect(),
  disconnect: async () => prisma.$disconnect(),
};
const valkeyDependency: WorkerDependency = {
  connect: async () => {
    await valkey.connect();
    await valkey.ping();
  },
  disconnect: () => {
    valkey.disconnect();
  },
};
const runtime = new WorkerRuntime([
  databaseDependency,
  valkeyDependency,
  entitlementExpiryDependency(prisma),
  notificationDeliveryDependency(prisma, config.smtp, {
    apiUrl: config.apiUrl,
    webUrl: config.webUrl,
    tokenSecret: config.auth.tokenSecret,
  }),
  organizationRetentionDependency(
    prisma,
    config.storage.driver === 'local' ? localFileRemover(config.storage.localRoot) : undefined,
  ),
]);

async function shutdown(signal: string): Promise<void> {
  console.info(JSON.stringify({ service: 'playsync-worker', event: 'shutdown', signal }));
  await runtime.stop();
  process.exitCode = 0;
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void shutdown(signal);
  });
}

runtime
  .start()
  .then(() => {
    console.info(JSON.stringify({ service: 'playsync-worker', event: 'ready' }));
  })
  .catch(async (error: unknown) => {
    console.error(
      JSON.stringify({
        service: 'playsync-worker',
        event: 'startup_failed',
        message: error instanceof Error ? error.message : 'Unknown error',
      }),
    );
    await runtime.stop();
    process.exitCode = 1;
  });
