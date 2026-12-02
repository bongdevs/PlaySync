import { getApiConfig } from '@playsync/config';
import { createErrorReporter } from '@playsync/config/monitoring';
import { createPrismaClient } from '@playsync/database';
import { createObjectStore } from '@playsync/storage';
import { Redis } from 'ioredis';

import { WorkerRuntime, type WorkerDependency } from './worker-runtime.js';
import { entitlementExpiryDependency } from './entitlement-expiry.js';
import { notificationDeliveryDependency } from './notification-delivery.js';
import { organizationRetentionDependency } from './organization-retention.js';
import { setWorkerErrorReporter } from './job-failure.js';

const config = getApiConfig();
const reportError = createErrorReporter({
  service: 'playsync-worker',
  release: config.monitoring.release,
  environment: config.nodeEnv,
  webhookUrl: config.monitoring.errorReportWebhookUrl,
});
setWorkerErrorReporter(reportError);
process.on('unhandledRejection', (reason) => reportError(reason, { kind: 'unhandledRejection' }));
const prisma = createPrismaClient(config.databaseUrl);
const objectStore = createObjectStore(config.storage);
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
  organizationRetentionDependency(prisma, (storageKey) => objectStore.delete(storageKey)),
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
    reportError(error, { kind: 'startup' });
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
