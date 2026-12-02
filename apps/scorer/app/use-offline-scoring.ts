'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError, apiRequest } from './api-client';
import {
  claimScorerLease,
  downloadRecoveryExport,
  enqueueOfflineCommand,
  listOfflineCommands,
  markOfflineConflict,
  rebaseOfflineCommands,
  releaseScorerLease,
  removeOfflineCommand,
  type OfflineCommand,
} from './offline-queue';

type QueueCommand = {
  eventType: string;
  payload: Record<string, unknown>;
  occurredAt?: string;
};

type Options<TEvent> = {
  apiUrl: string;
  path: string;
  matchKey: string;
  serverVersion: number;
  enabled: boolean;
  onAccepted: (event: TEvent) => void;
  onStatus: (status: string) => void;
  reloadServer: () => Promise<number | void>;
};

const OWNER_KEY = 'playsync.scorer.owner';

function ownerId(): string {
  const existing = sessionStorage.getItem(OWNER_KEY);
  if (existing) return existing;
  const created = crypto.randomUUID();
  sessionStorage.setItem(OWNER_KEY, created);
  return created;
}

export function useOfflineScoring<TEvent extends { sequence: number }>({
  apiUrl,
  path,
  matchKey,
  serverVersion,
  enabled,
  onAccepted,
  onStatus,
  reloadServer,
}: Options<TEvent>) {
  const [pending, setPending] = useState<OfflineCommand[]>([]);
  const [leaseOwned, setLeaseOwned] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const versionRef = useRef(serverVersion);
  const syncingRef = useRef(false);
  const acceptedRef = useRef(onAccepted);
  const statusRef = useRef(onStatus);
  const reloadRef = useRef(reloadServer);

  versionRef.current = serverVersion;
  acceptedRef.current = onAccepted;
  statusRef.current = onStatus;
  reloadRef.current = reloadServer;

  const refresh = useCallback(async () => {
    if (!matchKey) return setPending([]);
    setPending(await listOfflineCommands(matchKey));
  }, [matchKey]);

  const synchronize = useCallback(async () => {
    if (!enabled || !matchKey || syncingRef.current || !navigator.onLine) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      let version = versionRef.current;
      const commands = await listOfflineCommands(matchKey);
      for (const command of commands) {
        if (command.state === 'CONFLICT') {
          statusRef.current('Synchronization paused for a command conflict.');
          break;
        }
        if (command.expectedVersion !== version) {
          await markOfflineConflict(
            command.commandId,
            `Expected server version ${command.expectedVersion}, but the server is at ${version}.`,
          );
          statusRef.current('Synchronization stopped because the match changed elsewhere.');
          break;
        }
        try {
          const saved = await apiRequest<TEvent>(apiUrl, command.path, {
            method: 'POST',
            body: JSON.stringify({
              commandId: command.commandId,
              expectedVersion: command.expectedVersion,
              eventType: command.eventType,
              payload: command.payload,
              occurredAt: command.occurredAt,
            }),
          });
          await removeOfflineCommand(command.commandId);
          version = saved.sequence;
          versionRef.current = version;
          acceptedRef.current(saved);
        } catch (error) {
          if (error instanceof ApiRequestError && error.status === 0) {
            statusRef.current('Offline. Commands remain safely queued on this device.');
            break;
          }
          const message = error instanceof Error ? error.message : 'The command was rejected.';
          await markOfflineConflict(command.commandId, message);
          statusRef.current(`Synchronization stopped: ${message}`);
          break;
        }
      }
      await refresh();
      const remaining = await listOfflineCommands(matchKey);
      if (!remaining.length) statusRef.current('All commands are synchronized with the server.');
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [apiUrl, enabled, matchKey, refresh]);

  const queue = useCallback(
    async ({ eventType, payload, occurredAt }: QueueCommand) => {
      if (!enabled || !leaseOwned) {
        statusRef.current('This scorer is read-only because another tab holds the write lease.');
        return;
      }
      const current = await listOfflineCommands(matchKey);
      if (current.some((command) => command.state === 'CONFLICT')) {
        statusRef.current('Resolve the existing command conflict before scoring again.');
        return;
      }
      const commandId = crypto.randomUUID();
      await enqueueOfflineCommand({
        commandId,
        matchKey,
        path,
        eventType,
        payload,
        expectedVersion: versionRef.current + current.length,
        occurredAt: occurredAt ?? new Date().toISOString(),
      });
      await refresh();
      statusRef.current(
        navigator.onLine
          ? 'Command saved locally and ready to synchronize.'
          : 'Offline command saved safely on this device.',
      );
      await synchronize();
    },
    [enabled, leaseOwned, matchKey, path, refresh, synchronize],
  );

  const resolveConflict = useCallback(async () => {
    const reloadedVersion = await reloadRef.current();
    const version = typeof reloadedVersion === 'number' ? reloadedVersion : versionRef.current;
    versionRef.current = version;
    await rebaseOfflineCommands(matchKey, version);
    await refresh();
    statusRef.current('Pending commands were explicitly rebased. Synchronizing now.');
    await synchronize();
  }, [matchKey, refresh, synchronize]);

  const discardConflicts = useCallback(async () => {
    const commands = await listOfflineCommands(matchKey);
    const conflicts = commands.filter((command) => command.state === 'CONFLICT');
    for (const command of conflicts) await removeOfflineCommand(command.commandId);
    await refresh();
    statusRef.current(
      conflicts.length
        ? 'Rejected command discarded. Scoring can continue from the server-confirmed state.'
        : 'No rejected command was waiting.',
    );
  }, [matchKey, refresh]);

  useEffect(() => {
    if (!enabled || !matchKey) {
      setLeaseOwned(false);
      return;
    }
    const id = ownerId();
    const updateLease = () => setLeaseOwned(claimScorerLease(localStorage, matchKey, id));
    updateLease();
    const timer = window.setInterval(updateLease, 5_000);
    const storageListener = () => updateLease();
    window.addEventListener('storage', storageListener);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('storage', storageListener);
      releaseScorerLease(localStorage, matchKey, id);
    };
  }, [enabled, matchKey]);

  useEffect(() => {
    void refresh().then(() => synchronize());
    const online = () => void synchronize();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [refresh, synchronize]);

  useEffect(() => {
    if (!pending.length) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending.length]);

  return {
    pending,
    leaseOwned,
    syncing,
    hasConflict: pending.some((command) => command.state === 'CONFLICT'),
    conflictError: pending.find((command) => command.state === 'CONFLICT')?.error,
    queue,
    synchronize,
    resolveConflict,
    discardConflicts,
    exportRecovery: () => downloadRecoveryExport(matchKey, pending),
  };
}
