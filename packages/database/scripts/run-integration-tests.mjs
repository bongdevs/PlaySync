import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { URL } from 'node:url';

import { PrismaClient } from '@prisma/client';

import { loadRootEnvironment } from './load-root-env.mjs';

loadRootEnvironment();

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL is required. Copy .env.example to .env and start PostgreSQL with docker compose up -d postgres.',
  );
}

async function ensureTestDatabase() {
  const parsedTestUrl = new URL(testDatabaseUrl);
  const testDatabaseName = decodeURIComponent(parsedTestUrl.pathname.slice(1));
  if (!/^[a-zA-Z0-9_]+$/.test(testDatabaseName)) {
    throw new Error('TEST_DATABASE_URL database name may contain only letters, numbers, and _.');
  }
  if (!testDatabaseName.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL database name must end with _test.');
  }

  const primaryUrl = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : undefined;
  if (primaryUrl && decodeURIComponent(primaryUrl.pathname.slice(1)) === testDatabaseName) {
    throw new Error('TEST_DATABASE_URL must use a different database from DATABASE_URL.');
  }

  const adminUrl = new URL(testDatabaseUrl);
  adminUrl.pathname = '/postgres';
  adminUrl.searchParams.set('schema', 'public');

  const admin = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });

  try {
    const existing = await admin.$queryRawUnsafe(
      'SELECT 1 AS present FROM pg_database WHERE datname = $1',
      testDatabaseName,
    );
    if (existing.length === 0) {
      await admin.$executeRawUnsafe(`CREATE DATABASE "${testDatabaseName}"`);
    }
  } finally {
    await admin.$disconnect();
  }
}

await ensureTestDatabase();

const integrationEnvironment = {
  ...process.env,
  DATABASE_URL: testDatabaseUrl,
};

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env: integrationEnvironment,
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with status ${String(result.status)}.`);
  }
}

run('pnpm', ['exec', 'prisma', 'migrate', 'deploy']);
run('pnpm', ['exec', 'prisma', 'db', 'seed']);
run('pnpm', ['exec', 'vitest', 'run', 'integration/schema.integration.test.ts']);
