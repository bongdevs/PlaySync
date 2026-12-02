import { readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { execFile as callbackExecFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';

const execFile = promisify(callbackExecFile);
const fixturePath = process.env.QA_FIXTURE_PATH ?? '../../storage/qa/runtime-fixture.json';
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
const apiUrl = process.env.QA_API_URL ?? fixture.apiUrl;
const webUrl = process.env.QA_WEB_URL ?? fixture.webUrl;
const overlayUrl = process.env.QA_OVERLAY_URL ?? fixture.overlayUrl;
const targets = {
  scoreCommandP95Ms: 300,
  realtimeDeliveryP95Ms: 750,
  publicApiP95Ms: 600,
  publicPageP95Ms: 800,
  errorRatePct: 1,
  databaseCpuPct: 70,
  databaseConnections: 50,
  valkeyMemoryMb: 128,
  valkeyClients: 100,
  workerDelayP95Ms: 2000,
};

const result = { startedAt: new Date().toISOString(), targets, scenarios: {}, metrics: {} };

function percentile(values, value) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.ceil((value / 100) * sorted.length) - 1)];
}

function summary(latencies, errors, total) {
  return {
    requests: total,
    errors,
    errorRatePct: total ? (errors / total) * 100 : 0,
    latencyMs: {
      min: Math.min(...latencies),
      average: latencies.reduce((sum, item) => sum + item, 0) / latencies.length,
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      p99: percentile(latencies, 99),
      max: Math.max(...latencies),
    },
  };
}

async function requestLoad(urls, total, concurrency, options = {}) {
  const latencies = [];
  let errors = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < total) {
      const index = cursor++;
      const started = performance.now();
      try {
        const response = await fetch(urls[index % urls.length], options);
        if (!response.ok) errors += 1;
        await response.arrayBuffer();
      } catch {
        errors += 1;
      }
      latencies.push(performance.now() - started);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return summary(latencies, errors, total);
}

function mutation(path, body) {
  return fetch(`${apiUrl}${path}`, {
    method: 'POST',
    headers: {
      cookie: fixture.cookie,
      'x-csrf-token': fixture.csrfToken,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

function connectSocket() {
  return io(`${apiUrl}/matches`, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
}

async function subscribe(socket, event, body) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timed out`)), 5000);
    socket.emit(event, body, (response) => {
      clearTimeout(timer);
      response?.ok ? resolve(response) : reject(new Error(response?.code ?? `${event} failed`));
    });
  });
}

const publicSnapshotUrl = `${apiUrl}/public/tournaments/${fixture.cricketSlug}/matches/${fixture.loadMatchId}/snapshot`;
const overlaySnapshotUrl = `${apiUrl}/overlays/${fixture.overlayToken}/snapshot`;
const livePageUrl = `${webUrl}/tournaments/${fixture.cricketSlug}/matches/${fixture.loadMatchId}/live`;
const obsPageUrl = `${overlayUrl}/o/${fixture.overlayToken}/scorebar`;

result.scenarios.concurrentPublicViewers = await requestLoad([publicSnapshotUrl], 400, 40);
result.scenarios.concurrentOverlaysHttp = await requestLoad([overlaySnapshotUrl], 250, 25);
result.scenarios.publicPages = await requestLoad([livePageUrl, obsPageUrl], 120, 12);
result.scenarios.multipleLiveMatches = await requestLoad(
  [publicSnapshotUrl, `${apiUrl}${fixture.footballPublicPath}`],
  240,
  24,
);

const realtimeSocket = connectSocket();
await new Promise((resolve, reject) => {
  realtimeSocket.once('connect', resolve);
  realtimeSocket.once('connect_error', reject);
});
await subscribe(realtimeSocket, 'match.subscribe', {
  matchId: fixture.loadMatchId,
  public: true,
});
const realtimeWaiters = new Map();
realtimeSocket.on('match.update', (event) => {
  const sequence = event?.payload?.sequence;
  const waiter = realtimeWaiters.get(sequence);
  if (waiter) {
    realtimeWaiters.delete(sequence);
    waiter(performance.now());
  }
});

const scoreLatencies = [];
const deliveryLatencies = [];
let scoreErrors = 0;
let version = fixture.loadMatchVersion;
for (let index = 0; index < 50; index += 1) {
  const expectedSequence = version + 1;
  const delivery = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      realtimeWaiters.delete(expectedSequence);
      reject(new Error(`Realtime sequence ${expectedSequence} timed out`));
    }, 3000);
    realtimeWaiters.set(expectedSequence, (receivedAt) => {
      clearTimeout(timer);
      resolve(receivedAt);
    });
  });
  const started = performance.now();
  const response = await mutation(fixture.loadMatchEventPath, {
    commandId: randomUUID(),
    expectedVersion: version,
    eventType: 'RECORD_DELIVERY',
    payload: { runs: index % 7 === 0 ? 4 : index % 2 },
  });
  const respondedAt = performance.now();
  scoreLatencies.push(respondedAt - started);
  if (!response.ok) {
    scoreErrors += 1;
    realtimeWaiters.delete(expectedSequence);
    continue;
  }
  version += 1;
  try {
    const receivedAt = await delivery;
    deliveryLatencies.push(receivedAt - started);
  } catch {
    scoreErrors += 1;
  }
}
realtimeSocket.close();
result.scenarios.scoreCommands = summary(scoreLatencies, scoreErrors, scoreLatencies.length);
result.scenarios.realtimeDelivery = summary(deliveryLatencies, scoreErrors, scoreLatencies.length);

let reconnectErrors = 0;
const reconnectLatencies = [];
await Promise.all(
  Array.from({ length: 60 }, async () => {
    const socket = connectSocket();
    const started = performance.now();
    try {
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      await subscribe(socket, 'match.subscribe', {
        matchId: fixture.loadMatchId,
        public: true,
      });
    } catch {
      reconnectErrors += 1;
    } finally {
      reconnectLatencies.push(performance.now() - started);
      socket.close();
    }
  }),
);
result.scenarios.reconnectStorm = summary(reconnectLatencies, reconnectErrors, 60);

let overlayErrors = 0;
const overlayLatencies = [];
await Promise.all(
  Array.from({ length: 30 }, async (_, index) => {
    const socket = connectSocket();
    const started = performance.now();
    try {
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      await subscribe(socket, 'overlay.subscribe', {
        token: fixture.overlayToken,
        clientNonce: `qa-load-${index}-${randomUUID()}`,
        preview: false,
      });
    } catch {
      overlayErrors += 1;
    } finally {
      overlayLatencies.push(performance.now() - started);
      socket.close();
    }
  }),
);
result.scenarios.concurrentOverlaySockets = summary(overlayLatencies, overlayErrors, 30);

const duplicateKey = randomUUID();
const duplicateStarted = performance.now();
const duplicateResponses = await Promise.all(
  Array.from({ length: 20 }, () =>
    mutation(
      `/organizations/${fixture.organizationId}/tournaments/${fixture.cricketTournamentId}/entitlement/upgrade`,
      { planId: fixture.starterPlanId, idempotencyKey: duplicateKey },
    ),
  ),
);
result.scenarios.idempotentEntitlementUpgrade = {
  requests: 20,
  errors: duplicateResponses.filter((response) => !response.ok).length,
  elapsedMs: performance.now() - duplicateStarted,
};

await new Promise((resolve) => setTimeout(resolve, 1000));
const postgresStats = await execFile('docker', [
  'stats',
  '--no-stream',
  '--format',
  '{{json .}}',
  'playsync-local-postgres-1',
]);
const postgres = JSON.parse(postgresStats.stdout.trim());
const connections = await execFile('docker', [
  'compose',
  'exec',
  '-T',
  'postgres',
  'psql',
  '-U',
  'playsync',
  '-d',
  'playsync',
  '-Atc',
  "SELECT count(*) FROM pg_stat_activity WHERE datname='playsync';",
]);
const valkeyInfo = await execFile('docker', [
  'compose',
  'exec',
  '-T',
  'valkey',
  'valkey-cli',
  'INFO',
  'memory',
]);
const valkeyClients = await execFile('docker', [
  'compose',
  'exec',
  '-T',
  'valkey',
  'valkey-cli',
  'INFO',
  'clients',
]);
const memoryBytes = Number(valkeyInfo.stdout.match(/used_memory:(\d+)/)?.[1] ?? 0);
const clients = Number(valkeyClients.stdout.match(/connected_clients:(\d+)/)?.[1] ?? 0);
result.metrics = {
  databaseCpuPct: Number(String(postgres.CPUPerc).replace('%', '')),
  databaseMemory: postgres.MemUsage,
  databaseConnections: Number(connections.stdout.trim()),
  valkeyMemoryMb: memoryBytes / 1024 / 1024,
  valkeyClients: clients,
  workerDelayP95Ms: result.scenarios.realtimeDelivery.latencyMs.p95,
};

const allErrors = Object.values(result.scenarios).reduce(
  (sum, scenario) => sum + (scenario.errors ?? 0),
  0,
);
const allRequests = Object.values(result.scenarios).reduce(
  (sum, scenario) => sum + (scenario.requests ?? 0),
  0,
);
result.metrics.errorRatePct = (allErrors / allRequests) * 100;
result.passedTargets = {
  scoreCommandP95Ms: result.scenarios.scoreCommands.latencyMs.p95 <= targets.scoreCommandP95Ms,
  realtimeDeliveryP95Ms:
    result.scenarios.realtimeDelivery.latencyMs.p95 <= targets.realtimeDeliveryP95Ms,
  publicApiP95Ms: result.scenarios.concurrentPublicViewers.latencyMs.p95 <= targets.publicApiP95Ms,
  publicPageP95Ms: result.scenarios.publicPages.latencyMs.p95 <= targets.publicPageP95Ms,
  errorRatePct: result.metrics.errorRatePct <= targets.errorRatePct,
  databaseCpuPct: result.metrics.databaseCpuPct <= targets.databaseCpuPct,
  databaseConnections: result.metrics.databaseConnections <= targets.databaseConnections,
  valkeyMemoryMb: result.metrics.valkeyMemoryMb <= targets.valkeyMemoryMb,
  valkeyClients: result.metrics.valkeyClients <= targets.valkeyClients,
  workerDelayP95Ms: result.metrics.workerDelayP95Ms <= targets.workerDelayP95Ms,
};
result.finishedAt = new Date().toISOString();
await writeFile('../../storage/qa/load-results.json', JSON.stringify(result, null, 2));
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (Object.values(result.passedTargets).some((passed) => !passed)) process.exitCode = 1;
