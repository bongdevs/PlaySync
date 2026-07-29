'use client';

import {
  AnimationDeduplicator,
  type OverlayKind,
  type OverlayRealtimeEvent,
  type OverlayScore,
  type OverlaySnapshot,
  type OverlayTeam,
} from '@playsync/overlay-sdk';
import { io, type Socket } from 'socket.io-client';
import { useEffect, useMemo, useRef, useState } from 'react';

type Status = 'connecting' | 'live' | 'disconnected' | 'unavailable';

const emptyScore: OverlayScore = {
  score: 0,
  wickets: 0,
  overs: '0.0',
  batters: {},
  bowlers: {},
  lastOver: [],
  runRate: 0,
};

function playerName(id: string | undefined, teams: OverlayTeam[]): string {
  if (!id) return '—';
  return teams.flatMap((team) => team.players).find((player) => player.id === id)?.name ?? id;
}

function batterRows(snapshot: OverlaySnapshot) {
  return Object.entries(snapshot.score.batters).map(([id, stats]) => ({
    id,
    name: playerName(id, snapshot.teams),
    ...stats,
  }));
}

function bowlerRows(snapshot: OverlaySnapshot) {
  return Object.entries(snapshot.score.bowlers).map(([id, stats]) => ({
    id,
    name: playerName(id, snapshot.teams),
    ...stats,
  }));
}

function TeamMark({ team }: { team: OverlayTeam | undefined }) {
  if (!team) return <span className="overlay-team-mark">?</span>;
  return team.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="overlay-team-logo" src={team.logoUrl} alt="" />
  ) : (
    <span className="overlay-team-mark" style={{ background: team.color }}>
      {team.shortName.slice(0, 2).toUpperCase()}
    </span>
  );
}

function Scorebar({ snapshot }: { snapshot: OverlaySnapshot }) {
  const batting = snapshot.teams[0];
  const opponent = snapshot.teams[1];
  return (
    <section className="graphic scorebar" aria-label="Live score">
      <div className="graphic-accent" />
      <TeamMark team={batting} />
      <div className="team-copy">
        <strong>{batting?.shortName ?? 'TEAM'}</strong>
        <span>
          vs {opponent?.shortName ?? 'TBC'} · {snapshot.match.roundLabel ?? snapshot.match.code}
        </span>
      </div>
      <div className="score">
        <strong>
          {snapshot.score.score}/{snapshot.score.wickets}
        </strong>
        <span>{snapshot.score.overs} OV</span>
      </div>
      <div className="rate">
        <strong>
          {snapshot.score.target
            ? `Target ${snapshot.score.target}`
            : `CRR ${snapshot.score.runRate.toFixed(2)}`}
        </strong>
        <span>{snapshot.match.tournamentName}</span>
      </div>
    </section>
  );
}

function Batters({ snapshot }: { snapshot: OverlaySnapshot }) {
  const rows = batterRows(snapshot);
  const ids = [snapshot.score.striker, snapshot.score.nonStriker].filter(Boolean);
  const visible = ids.length ? rows.filter((row) => ids.includes(row.id)) : rows.slice(-2);
  return (
    <section className="graphic stat-panel">
      <header>
        <span>BATTERS</span>
        <strong>
          {snapshot.score.score}/{snapshot.score.wickets}
        </strong>
      </header>
      {visible.length ? (
        visible.map((row) => (
          <div className="stat-row" key={row.id}>
            <strong>
              {row.name}
              {row.id === snapshot.score.striker ? ' *' : ''}
            </strong>
            <span>{row.runs}</span>
            <small>{row.balls} balls</small>
            <small>SR {row.balls ? ((row.runs / row.balls) * 100).toFixed(1) : '0.0'}</small>
          </div>
        ))
      ) : (
        <div className="empty-row">Waiting for the opening batters</div>
      )}
    </section>
  );
}

function Bowler({ snapshot }: { snapshot: OverlaySnapshot }) {
  const rows = bowlerRows(snapshot);
  const current = rows.find((row) => row.id === snapshot.score.currentBowler) ?? rows.at(-1);
  return (
    <section className="graphic stat-panel stat-panel--single">
      <header>
        <span>CURRENT BOWLER</span>
        <strong>{snapshot.score.overs} OV</strong>
      </header>
      {current ? (
        <div className="stat-row">
          <strong>{current.name}</strong>
          <span>
            {current.wickets}/{current.runs}
          </span>
          <small>
            {Math.floor(current.legalBalls / 6)}.{current.legalBalls % 6} overs
          </small>
          <small>{current.wides + current.noBalls} extras</small>
        </div>
      ) : (
        <div className="empty-row">Bowler not selected</div>
      )}
    </section>
  );
}

function LastOver({ snapshot }: { snapshot: OverlaySnapshot }) {
  return (
    <section className="graphic last-over">
      <header>
        <span>LAST OVER</span>
        <strong>{snapshot.score.overs}</strong>
      </header>
      <div className="balls">
        {snapshot.score.lastOver.length ? (
          snapshot.score.lastOver.map((ball, index) => (
            <span className={ball === 'W' ? 'ball ball--wicket' : 'ball'} key={`${ball}-${index}`}>
              {ball}
            </span>
          ))
        ) : (
          <small>Waiting for deliveries</small>
        )}
      </div>
    </section>
  );
}

function FullScorecard({ snapshot }: { snapshot: OverlaySnapshot }) {
  const batters = batterRows(snapshot);
  const bowlers = bowlerRows(snapshot);
  return (
    <section className="graphic scorecard">
      <header className="scorecard-title">
        <div>
          <span>{snapshot.match.tournamentName}</span>
          <strong>{snapshot.teams[0]?.name ?? snapshot.match.name ?? snapshot.match.code}</strong>
        </div>
        <div className="scorecard-total">
          {snapshot.score.score}/{snapshot.score.wickets}
          <small>{snapshot.score.overs} OV</small>
        </div>
      </header>
      <div className="scorecard-grid">
        <div>
          <h2>Batting</h2>
          {batters.length ? (
            batters.map((row) => (
              <div className="table-row" key={row.id}>
                <span>{row.name}</span>
                <strong>{row.runs}</strong>
                <small>{row.balls}b</small>
              </div>
            ))
          ) : (
            <p>No batting entries yet.</p>
          )}
        </div>
        <div>
          <h2>Bowling</h2>
          {bowlers.length ? (
            bowlers.map((row) => (
              <div className="table-row" key={row.id}>
                <span>{row.name}</span>
                <strong>
                  {row.wickets}/{row.runs}
                </strong>
                <small>
                  {Math.floor(row.legalBalls / 6)}.{row.legalBalls % 6}
                </small>
              </div>
            ))
          ) : (
            <p>No bowling entries yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function PlayingXi({ snapshot }: { snapshot: OverlaySnapshot }) {
  return (
    <section className="graphic lineup">
      {snapshot.teams.map((team) => (
        <div className="lineup-team" key={team.side}>
          <header>
            <TeamMark team={team} />
            <div>
              <span>PLAYING XI</span>
              <strong>{team.name}</strong>
            </div>
          </header>
          <ol>
            {team.players.slice(0, 11).map((player) => (
              <li key={player.id}>
                <small>{player.shirtNumber ?? '—'}</small>
                <span>{player.name}</span>
                <em>
                  {player.captain ? 'C' : ''}
                  {player.wicketkeeper ? 'WK' : ''}
                </em>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}

function PointsTable({ snapshot }: { snapshot: OverlaySnapshot }) {
  return (
    <section className="graphic points-table">
      <header>
        <span>POINTS TABLE</span>
        <strong>{snapshot.match.tournamentName}</strong>
      </header>
      <div className="points-head">
        <span>TEAM</span>
        <span>P</span>
        <span>W</span>
        <span>PTS</span>
      </div>
      {snapshot.standings.map((row, index) => {
        const team = snapshot.teams.find((item) => item.id === row.teamId);
        return (
          <div className="points-row" key={row.teamId}>
            <strong>{index + 1}</strong>
            <TeamMark team={team} />
            <span>{row.name}</span>
            <small>{row.played}</small>
            <small>{row.won}</small>
            <b>{row.points}</b>
          </div>
        );
      })}
      <footer>2 points for a win · 1 for a tie or no result</footer>
    </section>
  );
}

function MatchResult({ snapshot }: { snapshot: OverlaySnapshot }) {
  const result = snapshot.score.result;
  const winner = result?.winner === 'B' ? snapshot.teams[1] : snapshot.teams[0];
  return (
    <section className="graphic result">
      <span>{result ? 'MATCH RESULT' : 'MATCH STATUS'}</span>
      <TeamMark team={winner} />
      <strong>{result ? (winner?.name ?? 'Result') : snapshot.match.status}</strong>
      <p>
        {result?.tie
          ? 'Match tied'
          : result?.noResult
            ? 'No result'
            : (result?.margin ?? snapshot.match.name)}
      </p>
    </section>
  );
}

function Sponsor({ snapshot }: { snapshot: OverlaySnapshot }) {
  return (
    <section className="graphic sponsor">
      <span>PRESENTED BY</span>
      {snapshot.sponsor?.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={snapshot.sponsor.logoUrl} alt={snapshot.sponsor.name} />
      ) : (
        <strong>{snapshot.sponsor?.name ?? 'SPONSOR'}</strong>
      )}
    </section>
  );
}

function EventAnimation({
  snapshot,
  event,
}: {
  snapshot: OverlaySnapshot;
  event: OverlayRealtimeEvent | null;
}) {
  const type = event?.eventType.toUpperCase() ?? '';
  const label = type.includes('WICKET')
    ? 'WICKET!'
    : type.includes('SIX')
      ? 'SIX!'
      : type.includes('FOUR')
        ? 'FOUR!'
        : type.includes('RESULT')
          ? 'MATCH RESULT'
          : '';
  if (!label) return null;
  return (
    <section className="event-burst" key={event?.eventId}>
      <span>{snapshot.match.tournamentName}</span>
      <strong>{label}</strong>
      <small>{snapshot.teams[0]?.shortName ?? snapshot.match.code}</small>
    </section>
  );
}

function Graphic({
  kind,
  snapshot,
  event,
}: {
  kind: OverlayKind;
  snapshot: OverlaySnapshot;
  event: OverlayRealtimeEvent | null;
}) {
  switch (kind) {
    case 'batters':
      return <Batters snapshot={snapshot} />;
    case 'bowler':
      return <Bowler snapshot={snapshot} />;
    case 'last-over':
      return <LastOver snapshot={snapshot} />;
    case 'full-scorecard':
      return <FullScorecard snapshot={snapshot} />;
    case 'playing-xi':
      return <PlayingXi snapshot={snapshot} />;
    case 'points-table':
      return <PointsTable snapshot={snapshot} />;
    case 'match-result':
      return <MatchResult snapshot={snapshot} />;
    case 'sponsor':
      return <Sponsor snapshot={snapshot} />;
    case 'event-animation':
      return <EventAnimation snapshot={snapshot} event={event} />;
    default:
      return <Scorebar snapshot={snapshot} />;
  }
}

export function OverlayClient({
  apiUrl,
  secureToken,
  overlayKind,
}: {
  apiUrl: string;
  secureToken: string;
  overlayKind: OverlayKind;
}) {
  const [snapshot, setSnapshot] = useState<OverlaySnapshot>();
  const [status, setStatus] = useState<Status>('connecting');
  const [event, setEvent] = useState<OverlayRealtimeEvent | null>(null);
  const dedupe = useMemo(() => new AnimationDeduplicator(), []);
  const socketRef = useRef<Socket | null>(null);
  const preview =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('preview');

  useEffect(() => {
    let active = true;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const snapshotUrl = `${apiUrl}/overlays/${encodeURIComponent(secureToken)}/snapshot`;
    const recover = async () => {
      try {
        const response = await fetch(snapshotUrl, {
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
        });
        if (!response.ok) throw new Error('unavailable');
        const body = (await response.json()) as OverlaySnapshot;
        if (!active) return;
        dedupe.recover(body.sequence);
        setSnapshot(body);
        setStatus('live');
      } catch {
        if (active) setStatus('unavailable');
      }
    };
    void recover();
    const socket = io(`${apiUrl}/matches`, {
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5_000,
      timeout: 5_000,
    });
    socketRef.current = socket;
    socket.on('connect', () => {
      const key = 'playsync-overlay-client';
      let clientNonce = sessionStorage.getItem(key);
      if (!clientNonce) {
        clientNonce = crypto.randomUUID();
        sessionStorage.setItem(key, clientNonce);
      }
      socket.emit(
        'overlay.subscribe',
        { token: secureToken, clientNonce, preview },
        (reply: { ok: boolean }) => {
          if (!reply.ok) setStatus('unavailable');
          else void recover();
        },
      );
    });
    socket.on('overlay.update', (update: OverlayRealtimeEvent) => {
      if (!dedupe.accept(update.eventId, update.sequence)) return;
      setEvent(update);
      void recover();
    });
    socket.on('overlay.revoked', () => setStatus('unavailable'));
    socket.on('disconnect', (reason) => {
      if (reason !== 'io client disconnect') setStatus('disconnected');
    });
    heartbeat = setInterval(() => socket.connected && socket.emit('overlay.heartbeat'), 15_000);
    return () => {
      active = false;
      if (heartbeat) clearInterval(heartbeat);
      socket.disconnect();
    };
  }, [apiUrl, dedupe, preview, secureToken]);

  useEffect(() => {
    const listener = (message: MessageEvent<{ type?: string; eventType?: string }>) => {
      if (message.data?.type !== 'playsync.overlay.preview') return;
      const previewEvent = {
        eventId: crypto.randomUUID(),
        sequence: (snapshot?.sequence ?? 0) + 1,
        eventType: message.data.eventType ?? 'SIX',
        payload: {},
      };
      setEvent(previewEvent);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [snapshot?.sequence]);

  if (!snapshot) {
    return preview && status !== 'connecting' ? (
      <div className="connection-state">Overlay unavailable</div>
    ) : null;
  }
  const style = {
    '--overlay-scale': snapshot.configuration.scale,
    '--overlay-font-scale': snapshot.configuration.fontScale,
    '--safe-x': `${snapshot.configuration.safeAreaX}vw`,
    '--safe-y': `${snapshot.configuration.safeAreaY}vh`,
    '--accent': snapshot.configuration.accentColor,
    '--home': snapshot.configuration.homeColor,
    '--away': snapshot.configuration.awayColor,
  } as React.CSSProperties;
  return (
    <main
      className={`overlay-canvas overlay-canvas--${snapshot.configuration.position} overlay-canvas--${snapshot.configuration.horizontal}`}
      data-theme={snapshot.configuration.theme}
      style={style}
    >
      {preview && status !== 'live' ? <div className="connection-state">Reconnecting…</div> : null}
      <Graphic
        kind={overlayKind}
        snapshot={{ ...snapshot, score: snapshot.score ?? emptyScore }}
        event={event}
      />
    </main>
  );
}
