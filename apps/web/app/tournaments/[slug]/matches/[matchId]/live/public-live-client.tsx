'use client';
import { EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { io, type Socket } from 'socket.io-client';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../../../lib/api-client';
import { CricketLive, type CricketLiveData } from './cricket-live';
import { FootballLive, type FootballLiveData } from './football-live';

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
      extras?: { wides: number; noBalls: number; byes: number; legByes: number; penalty: number };
      partnership?: { runs: number; balls: number };
      fallOfWickets?: Array<{ wicket: number; score: number; batter: string; ball: number }>;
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

/** Links that make sense from a match: back to the tournament, both teams, and other matches. */
function matchLinks(data: Snapshot, slug: string) {
  const base = `/tournaments/${encodeURIComponent(slug)}`;
  const teams = (data.match.participants ?? [])
    .slice()
    .sort((left) => (left.side === 'HOME' ? -1 : 1))
    .map((participant) => ({
      label: participant.team.shortName || participant.team.name,
      href: `${base}/teams/${participant.teamId}`,
    }));
  return [
    { label: '← Tournament', href: base },
    ...teams,
    { label: 'All matches', href: `${base}/fixtures` },
  ];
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
      <PublicTournamentShell tournament="Live match" slug={slug}>
        <div className="tournament-content">
          <EmptyState title="Live match unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!data)
    return (
      <PublicTournamentShell tournament="Live match" slug={slug}>
        <div className="tournament-content">
          <Skeleton lines={8} />
        </div>
      </PublicTournamentShell>
    );
  const state = data.snapshot?.state;
  if (state?.sport === 'football' || data.match.sport?.code === 'football')
    return (
      <FootballLive
        data={data as unknown as FootballLiveData}
        connected={connected}
        links={matchLinks(data, slug)}
      />
    );
  return (
    <CricketLive
      data={data as unknown as CricketLiveData}
      connected={connected}
      links={matchLinks(data, slug)}
    />
  );
}
