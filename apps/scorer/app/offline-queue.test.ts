import { describe, expect, it } from 'vitest';
import {
  canClaimLease,
  orderCommands,
  resequenceCommands,
  type OfflineCommand,
} from './offline-queue';

const command = (localSequence: number, expectedVersion: number): OfflineCommand => ({
  commandId: `command-${localSequence}`,
  matchKey: 'cricket:organization:tournament:match',
  path: '/events',
  eventType: 'RECORD_DELIVERY',
  payload: { runs: localSequence },
  expectedVersion,
  localSequence,
  occurredAt: '2026-08-07T00:00:00.000Z',
  createdAt: `2026-08-07T00:00:0${localSequence}.000Z`,
  state: 'CONFLICT',
  error: 'Version conflict',
});

describe('offline scorer queue', () => {
  it('orders commands deterministically and explicitly rebases their versions', () => {
    const commands = [command(2, 2), command(1, 1)];
    expect(orderCommands(commands).map((entry) => entry.commandId)).toEqual([
      'command-1',
      'command-2',
    ]);
    expect(resequenceCommands(commands, 7)).toMatchObject([
      { commandId: 'command-1', expectedVersion: 7, state: 'PENDING' },
      { commandId: 'command-2', expectedVersion: 8, state: 'PENDING' },
    ]);
    expect(resequenceCommands(commands, 7).every((entry) => entry.error === undefined)).toBe(true);
  });

  it('allows only the owner or an expired lease to claim write access', () => {
    expect(canClaimLease(null, 'tab-a', 100)).toBe(true);
    expect(canClaimLease({ ownerId: 'tab-a', expiresAt: 200 }, 'tab-a', 100)).toBe(true);
    expect(canClaimLease({ ownerId: 'tab-a', expiresAt: 200 }, 'tab-b', 100)).toBe(false);
    expect(canClaimLease({ ownerId: 'tab-a', expiresAt: 100 }, 'tab-b', 100)).toBe(true);
  });
});
