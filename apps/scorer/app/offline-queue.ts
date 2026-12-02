'use client';

export type OfflineCommandState = 'PENDING' | 'CONFLICT';

export type OfflineCommand = {
  commandId: string;
  matchKey: string;
  path: string;
  eventType: string;
  payload: Record<string, unknown>;
  expectedVersion: number;
  localSequence: number;
  occurredAt: string;
  createdAt: string;
  state: OfflineCommandState;
  error?: string;
};

type QueueInput = Omit<OfflineCommand, 'localSequence' | 'createdAt' | 'state' | 'error'>;

const DATABASE_NAME = 'playsync-scorer';
const DATABASE_VERSION = 1;
const COMMAND_STORE = 'commands';
const MATCH_INDEX = 'matchKey';
const SNAPSHOT_STORE = 'snapshots';
const LEASE_PREFIX = 'playsync.scorer.lease.';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(COMMAND_STORE)) {
        const store = database.createObjectStore(COMMAND_STORE, { keyPath: 'commandId' });
        store.createIndex(MATCH_INDEX, MATCH_INDEX, { unique: false });
      }
      if (!database.objectStoreNames.contains(SNAPSHOT_STORE)) {
        database.createObjectStore(SNAPSHOT_STORE, { keyPath: 'matchKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Offline storage is unavailable.'));
  });
}

export async function saveOfflineSnapshot<T>(matchKey: string, value: T): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite');
    transaction.objectStore(SNAPSHOT_STORE).put({
      matchKey,
      value,
      updatedAt: new Date().toISOString(),
    });
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function loadOfflineSnapshot<T>(matchKey: string): Promise<T | null> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SNAPSHOT_STORE, 'readonly');
    const snapshot = (await requestResult(
      transaction.objectStore(SNAPSHOT_STORE).get(matchKey),
    )) as { value: T } | undefined;
    await transactionDone(transaction);
    return snapshot?.value ?? null;
  } finally {
    database.close();
  }
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Offline storage failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Offline storage aborted.'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Offline storage failed.'));
  });
}

export function orderCommands(commands: readonly OfflineCommand[]): OfflineCommand[] {
  return [...commands].sort(
    (left, right) =>
      left.localSequence - right.localSequence || left.createdAt.localeCompare(right.createdAt),
  );
}

export async function listOfflineCommands(matchKey: string): Promise<OfflineCommand[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(COMMAND_STORE, 'readonly');
    const commands = await requestResult(
      transaction.objectStore(COMMAND_STORE).index(MATCH_INDEX).getAll(matchKey),
    );
    await transactionDone(transaction);
    return orderCommands(commands as OfflineCommand[]);
  } finally {
    database.close();
  }
}

export async function enqueueOfflineCommand(input: QueueInput): Promise<OfflineCommand> {
  const existing = await listOfflineCommands(input.matchKey);
  const command: OfflineCommand = {
    ...input,
    localSequence: (existing.at(-1)?.localSequence ?? 0) + 1,
    createdAt: new Date().toISOString(),
    state: 'PENDING',
  };
  const database = await openDatabase();
  try {
    const transaction = database.transaction(COMMAND_STORE, 'readwrite');
    transaction.objectStore(COMMAND_STORE).put(command);
    await transactionDone(transaction);
    return command;
  } finally {
    database.close();
  }
}

export async function removeOfflineCommand(commandId: string): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(COMMAND_STORE, 'readwrite');
    transaction.objectStore(COMMAND_STORE).delete(commandId);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function markOfflineConflict(commandId: string, error: string): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(COMMAND_STORE, 'readwrite');
    const store = transaction.objectStore(COMMAND_STORE);
    const command = (await requestResult(store.get(commandId))) as OfflineCommand | undefined;
    if (command) store.put({ ...command, state: 'CONFLICT', error });
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export function resequenceCommands(
  commands: readonly OfflineCommand[],
  startingVersion: number,
): OfflineCommand[] {
  return orderCommands(commands).map((command, index) => {
    const rebased: OfflineCommand = {
      ...command,
      expectedVersion: startingVersion + index,
      state: 'PENDING',
    };
    delete rebased.error;
    return rebased;
  });
}

export async function rebaseOfflineCommands(
  matchKey: string,
  startingVersion: number,
): Promise<void> {
  const commands = resequenceCommands(await listOfflineCommands(matchKey), startingVersion);
  const database = await openDatabase();
  try {
    const transaction = database.transaction(COMMAND_STORE, 'readwrite');
    const store = transaction.objectStore(COMMAND_STORE);
    for (const command of commands) store.put(command);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export type ScorerLease = { ownerId: string; expiresAt: number };

export function canClaimLease(current: ScorerLease | null, ownerId: string, now: number): boolean {
  return !current || current.ownerId === ownerId || current.expiresAt <= now;
}

function readLease(storage: Storage, matchKey: string): ScorerLease | null {
  try {
    const value = JSON.parse(
      storage.getItem(`${LEASE_PREFIX}${matchKey}`) ?? 'null',
    ) as ScorerLease;
    return value && typeof value.ownerId === 'string' && typeof value.expiresAt === 'number'
      ? value
      : null;
  } catch {
    return null;
  }
}

export function claimScorerLease(
  storage: Storage,
  matchKey: string,
  ownerId: string,
  now = Date.now(),
  ttlMs = 15_000,
): boolean {
  const current = readLease(storage, matchKey);
  if (!canClaimLease(current, ownerId, now)) return false;
  storage.setItem(
    `${LEASE_PREFIX}${matchKey}`,
    JSON.stringify({ ownerId, expiresAt: now + ttlMs } satisfies ScorerLease),
  );
  return readLease(storage, matchKey)?.ownerId === ownerId;
}

export function releaseScorerLease(storage: Storage, matchKey: string, ownerId: string): void {
  if (readLease(storage, matchKey)?.ownerId === ownerId) {
    storage.removeItem(`${LEASE_PREFIX}${matchKey}`);
  }
}

export function downloadRecoveryExport(
  matchKey: string,
  commands: readonly OfflineCommand[],
): void {
  const documentBody = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    matchKey,
    commands: orderCommands(commands),
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(documentBody, null, 2)], { type: 'application/json' }),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `playsync-recovery-${matchKey.replaceAll(':', '-')}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}
