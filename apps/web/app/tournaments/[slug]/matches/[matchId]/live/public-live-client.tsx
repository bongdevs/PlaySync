'use client';
import { Badge, Card, EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { io, type Socket } from 'socket.io-client';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../../../lib/api-client';

type Snapshot = {
  match: { code: string; status: string; tournament: { name: string } };
  snapshot: {
    sequence: number;
    state: {
      score?: number;
      wickets?: number;
      overs?: string;
      runRate?: number;
      target?: number;
      requiredRunRate?: number;
      lastOver?: string[];
      striker?: string;
      nonStriker?: string;
      currentBowler?: string;
    };
  } | null;
};
export function PublicLiveClient({
  apiUrl,
  slug,
  matchId,
}: {
  apiUrl: string;
  slug: string;
  matchId: string;
}) {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const socket: Socket = io(`${apiUrl}/matches`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    const timer: ReturnType<typeof setInterval> = setInterval(() => {
      if (!socket?.connected) void load();
    }, 15_000);
    const load = () =>
      apiRequest<Snapshot>(
        apiUrl,
        `/public/tournaments/${encodeURIComponent(slug)}/matches/${matchId}/snapshot`,
      )
        .then(setData)
        .catch((e: unknown) =>
          setError(e instanceof Error ? e.message : 'Live match unavailable.'),
        );
    void load();
    socket.on('connect', () => {
      setConnected(true);
      socket?.emit('match.subscribe', { matchId, public: true });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('match.snapshot', () => void load());
    socket.on('match.update', () => void load());
    return () => {
      if (timer) clearInterval(timer);
      socket?.disconnect();
    };
  }, [apiUrl, slug, matchId]);
  if (error && !data)
    return (
      <PublicTournamentShell tournament="Live match">
        <div className="tournament-content">
          <EmptyState title="Live match unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!data)
    return (
      <PublicTournamentShell tournament="Live match">
        <div className="tournament-content">
          <Skeleton lines={8} />
        </div>
      </PublicTournamentShell>
    );
  const state = data.snapshot?.state;
  return (
    <PublicTournamentShell tournament={data.match.tournament.name} status={data.match.status}>
      <div className="tournament-content">
        <Card
          title={`${data.match.code} live score`}
          description="Public server-confirmed match updates"
        >
          <div className="live-score-grid">
            <strong>
              {state?.score ?? '—'}/{state?.wickets ?? 0}
            </strong>
            <span>
              {state?.overs ?? '0.0'} overs · CRR {state?.runRate?.toFixed(2) ?? '0.00'}
            </span>
            <Badge tone={connected ? 'success' : 'warning'}>
              {connected ? 'Realtime connected' : 'Snapshot fallback'}
            </Badge>
          </div>
        </Card>
        <p>
          {state?.target
            ? `Target ${state.target} · Required rate ${state.requiredRunRate?.toFixed(2) ?? '—'}`
            : 'Waiting for score'}
        </p>
        <p>
          Batters: {state?.striker || '—'} · {state?.nonStriker || '—'} · Bowler:{' '}
          {state?.currentBowler || '—'}
        </p>
        <p>Last over: {state?.lastOver?.join(' · ') || '—'}</p>
        <Card title="Ball-by-ball commentary">
          <p>Commentary will appear as scoring events are accepted.</p>
        </Card>
        <Card title="Match details">
          <p>Snapshot sequence: {data.snapshot?.sequence ?? 0}</p>
          <p>
            Batting and bowling scorecards, partnership, fall of wickets, fixtures, and points
            tables use the same public projection boundary.
          </p>
        </Card>
      </div>
    </PublicTournamentShell>
  );
}
