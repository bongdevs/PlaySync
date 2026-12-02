'use client';
import { Badge, Card, EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { io, type Socket } from 'socket.io-client';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../../../lib/api-client';

type Snapshot = {
  match: {
    code: string;
    status: string;
    sport?: { code: string };
    tournament: { name: string };
    participants?: Array<{
      side: 'HOME' | 'AWAY';
      teamId: string;
      team: { name: string; shortName?: string; primaryColor?: string };
    }>;
  };
  roster?: Array<{
    teamId: string;
    shirtNumber?: number;
    player: { id: string; displayName: string; footballPosition?: string };
  }>;
  commentary?: Array<{
    sequence: number;
    innings: number;
    over: string;
    batter?: string;
    bowler?: string;
    runs: number;
    label: string;
    wicket?: string;
  }>;
  snapshot: {
    sequence: number;
    state: {
      sport?: 'cricket' | 'football';
      status?: 'CREATED' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
      battingSide?: 'A' | 'B';
      inningsNumber?: number;
      inningsEnded?: boolean;
      innings?: Array<{
        batting: 'A' | 'B';
        score: number;
        wickets: number;
        overs: string;
        ended: boolean;
      }>;
      batters?: Record<
        string,
        { runs: number; balls: number; fours: number; sixes: number; out: boolean }
      >;
      bowlers?: Record<
        string,
        { runs: number; wickets: number; legalBalls: number; maidens: number }
      >;
      score?: number | Record<'HOME' | 'AWAY', number>;
      wickets?: number;
      overs?: string;
      runRate?: number;
      target?: number;
      requiredRunRate?: number;
      lastOver?: string[];
      striker?: string;
      nonStriker?: string;
      currentBowler?: string;
      phase?: string;
      clock?: string;
      clockRunning?: boolean;
      lineups?: Partial<Record<'HOME' | 'AWAY', { starters: string[]; substitutes: string[] }>>;
      timeline?: Array<{
        sequence: number;
        type: string;
        side?: 'HOME' | 'AWAY';
        playerId?: string;
        relatedPlayerId?: string;
        minute: number;
      }>;
      result?: {
        winner?: 'HOME' | 'AWAY' | 'A' | 'B';
        draw?: boolean;
        decidedBy?: string;
        tie?: boolean;
        noResult?: boolean;
        margin?: string;
      };
      shootout?: Record<'HOME' | 'AWAY', { scored: number; attempts: number }>;
    };
  } | null;
};

function FootballLive({ data, connected }: { data: Snapshot; connected: boolean }) {
  const state = data.snapshot?.state;
  const score =
    state?.score && typeof state.score === 'object'
      ? (state.score as unknown as Record<'HOME' | 'AWAY', number>)
      : { HOME: 0, AWAY: 0 };
  const name = (playerId: string | undefined) =>
    data.roster?.find((entry) => entry.player.id === playerId)?.player.displayName ??
    playerId ??
    'Unknown player';
  const team = (side: 'HOME' | 'AWAY') =>
    data.match.participants?.find((entry) => entry.side === side)?.team;
  return (
    <PublicTournamentShell tournament={data.match.tournament.name} status={data.match.status}>
      <div className="tournament-content">
        <Card
          title={`${data.match.code} live`}
          description="Server-authoritative football clock and event stream"
        >
          <div className="live-score-grid">
            <strong>
              {team('HOME')?.shortName ?? team('HOME')?.name ?? 'HOME'} {score.HOME}–{score.AWAY}{' '}
              {team('AWAY')?.shortName ?? team('AWAY')?.name ?? 'AWAY'}
            </strong>
            <span>
              {state?.clock ?? '0:00'} · {state?.phase?.replaceAll('_', ' ') ?? 'PRE MATCH'}
            </span>
            <Badge tone={connected ? 'success' : 'warning'}>
              {connected ? 'Realtime connected' : 'Snapshot fallback'}
            </Badge>
          </div>
        </Card>
        {state?.shootout &&
        (state.shootout.HOME.attempts > 0 || state.shootout.AWAY.attempts > 0) ? (
          <p>
            Penalties: {state.shootout.HOME.scored}–{state.shootout.AWAY.scored}
          </p>
        ) : null}
        <div className="public-grid public-grid--two">
          {(['HOME', 'AWAY'] as const).map((side) => (
            <Card key={side} title={`${team(side)?.name ?? side} lineup`}>
              <ol>
                {(state?.lineups?.[side]?.starters ?? []).map((playerId) => (
                  <li key={playerId}>{name(playerId)}</li>
                ))}
              </ol>
            </Card>
          ))}
        </div>
        <Card title="Event timeline">
          {state?.timeline?.length ? (
            <ol>
              {[...state.timeline].reverse().map((entry) => (
                <li key={entry.sequence}>
                  {entry.minute}&apos; · {entry.type.replaceAll('_', ' ')} · {name(entry.playerId)}
                  {entry.relatedPlayerId ? ` → ${name(entry.relatedPlayerId)}` : ''}
                </li>
              ))}
            </ol>
          ) : (
            <p>Waiting for match events.</p>
          )}
        </Card>
        {state?.result ? (
          <Card title="Match result">
            <p>
              {state.result.draw
                ? 'Draw'
                : `${team(state.result.winner === 'AWAY' ? 'AWAY' : 'HOME')?.name ?? state.result.winner} won`}
              {state.result.decidedBy ? ` · ${state.result.decidedBy.replaceAll('_', ' ')}` : ''}
            </p>
          </Card>
        ) : null}
      </div>
    </PublicTournamentShell>
  );
}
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
  if (state?.sport === 'football' || data.match.sport?.code === 'football')
    return <FootballLive data={data} connected={connected} />;
  const cricketScore = typeof state?.score === 'number' ? state.score : undefined;
  return (
    <PublicTournamentShell tournament={data.match.tournament.name} status={data.match.status}>
      <div className="tournament-content">
        <Card
          title={`${data.match.code} live score`}
          description="Public server-confirmed match updates"
        >
          <div className="live-score-grid">
            <strong>
              {cricketScore ?? '—'}/{state?.wickets ?? 0}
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
