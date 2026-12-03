import { describe, expect, it, vi } from 'vitest';
import { RealtimeGateway } from './realtime.gateway.js';

vi.hoisted(() => {
  process.env.AUTH_TOKEN_SECRET = 'realtime-test-secret-that-is-at-least-32-characters';
});

function client(auth: Record<string, unknown> = {}, cookie?: string) {
  return {
    handshake: { auth, headers: { cookie } },
    join: vi.fn().mockResolvedValue(undefined),
    emit: vi.fn(),
    data: {},
  };
}

function gateway(options: { visibility?: 'PRIVATE' | 'PUBLIC'; tokenValid?: boolean } = {}) {
  const visibility = options.visibility ?? 'PUBLIC';
  const database = {
    match: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'match-1',
        organizationId: 'organization-1',
        tournamentId: 'tournament-1',
        visibility,
        tournament: {
          visibility,
          publishedAt: visibility === 'PUBLIC' ? new Date() : null,
          status: 'ACTIVE',
        },
      }),
    },
    matchSnapshot: { findFirst: vi.fn().mockResolvedValue(null) },
    userSession: {
      findFirst: vi.fn().mockResolvedValue(options.tokenValid ? { id: 'session-1' } : null),
    },
  };
  const tokens = {
    verifyAccessToken: vi.fn().mockResolvedValue({
      userId: 'user-1',
      sessionId: 'session-1',
    }),
  };
  const organizations = { assertPermissions: vi.fn().mockResolvedValue({}) };
  const result = new RealtimeGateway(
    database as never,
    {} as never,
    {} as never,
    { assertCapacity: vi.fn().mockResolvedValue(undefined) } as never,
    tokens as never,
    organizations as never,
  );
  result.server = {
    sockets: { adapter: { rooms: new Map() } },
  } as never;
  return { result, database, tokens, organizations };
}

describe('realtime match subscription authorization', () => {
  it('does not expose private matches through a public subscription', async () => {
    const { result } = gateway({ visibility: 'PRIVATE' });
    await expect(
      result.subscribe(client() as never, { matchId: 'match-1', public: true }),
    ).resolves.toEqual({ ok: false, code: 'MATCH_NOT_FOUND' });
  });

  it('rejects a credential-shaped but invalid protected subscription', async () => {
    const { result } = gateway({ tokenValid: false });
    await expect(
      result.subscribe(client({ accessToken: 'not-a-real-session' }) as never, {
        matchId: 'match-1',
        public: false,
      }),
    ).resolves.toEqual({ ok: false, code: 'AUTH_REQUIRED' });
  });

  it('authorizes a valid active session against organization permissions', async () => {
    const { result, organizations } = gateway({ tokenValid: true });
    const socket = client({ accessToken: 'signed-token' });
    await expect(
      result.subscribe(socket as never, { matchId: 'match-1', public: false }),
    ).resolves.toEqual({ ok: true, room: 'match:match-1' });
    expect(organizations.assertPermissions).toHaveBeenCalledWith('user-1', 'organization-1', [
      'fixtures.read',
    ]);
    expect(socket.join).toHaveBeenCalledWith('match:match-1');
  });
});

describe('realtime outbox dispatch', () => {
  function outboxGateway(findMany: ReturnType<typeof vi.fn>) {
    const database = { outboxEvent: { findMany, update: vi.fn() }, overlayAccess: { findMany } };
    return new RealtimeGateway(
      database as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  }

  it('survives a database outage instead of leaving the rejection unhandled', async () => {
    const realtime = outboxGateway(vi.fn().mockRejectedValue(new Error('database starting up')));
    await expect(realtime.runOutboxDispatch()).resolves.toBeUndefined();
  });

  it('never runs two dispatches at once', async () => {
    let release: (events: unknown[]) => void = () => undefined;
    const findMany = vi.fn().mockReturnValueOnce(
      new Promise<unknown[]>((resolve) => {
        release = resolve;
      }),
    );
    const realtime = outboxGateway(findMany);

    const first = realtime.runOutboxDispatch();
    await realtime.runOutboxDispatch();
    expect(findMany).toHaveBeenCalledTimes(1);
    release([]);
    await first;
  });
});
