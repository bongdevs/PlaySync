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
import { burstFor, type BurstInfo } from './cricket-graphics';
import { CricketStage } from './cricket-stage';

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

function footballEventLabel(type: string) {
  if (type.includes('OWN_GOAL')) return 'Own goal';
  if (type.includes('PENALTY_GOAL')) return 'Penalty goal';
  if (type.includes('GOAL')) return 'Goal';
  if (type.includes('SECOND_YELLOW')) return 'Second yellow';
  if (type.includes('YELLOW')) return 'Yellow card';
  if (type.includes('RED')) return 'Red card';
  if (type.includes('SUBSTITUTE')) return 'Substitution';
  return type.replaceAll('_', ' ').toLowerCase();
}

function FootballRecent({
  snapshot,
  title = 'MATCH EVENTS',
  limit = 4,
}: {
  snapshot: OverlaySnapshot;
  title?: string;
  limit?: number;
}) {
  const football = snapshot.score.football;
  if (!football) return null;
  const events = [...football.timeline].reverse().slice(0, limit);
  return (
    <section className="graphic football-events">
      <header>
        <span>{title}</span>
        <strong>{football.clock}</strong>
      </header>
      {events.length ? (
        events.map((entry) => (
          <div className="football-event-row" key={entry.sequence}>
            <b>{entry.minute}&apos;</b>
            <TeamMark team={snapshot.teams.find((team) => team.side === entry.side)} />
            <span>
              <strong>{footballEventLabel(entry.type)}</strong>
              <small>{playerName(entry.playerId, snapshot.teams)}</small>
            </span>
          </div>
        ))
      ) : (
        <div className="empty-row">Waiting for the first match event</div>
      )}
    </section>
  );
}

function Scorebar({ snapshot }: { snapshot: OverlaySnapshot }) {
  if (snapshot.score.football) {
    const football = snapshot.score.football;
    return (
      <section className="graphic scorebar football-scorebar" aria-label="Live football score">
        <div className="graphic-accent" />
        <div className="football-competition">
          <span>{snapshot.match.tournamentName}</span>
          <b>{football.clockRunning ? 'LIVE' : football.phase.replaceAll('_', ' ')}</b>
        </div>
        <div className="football-team football-team--home">
          <div className="team-copy">
            <strong>{snapshot.teams[0]?.shortName ?? 'HOME'}</strong>
            <span>{snapshot.teams[0]?.name ?? 'Home'}</span>
          </div>
          <TeamMark team={snapshot.teams[0]} />
        </div>
        <div className="football-score">
          <strong>
            {football.home} – {football.away}
          </strong>
          <b>{football.clock}</b>
          <span>
            {football.shootout.HOME.attempts || football.shootout.AWAY.attempts
              ? `PEN ${football.shootout.HOME.scored}–${football.shootout.AWAY.scored}`
              : football.phase.replaceAll('_', ' ')}
          </span>
        </div>
        <div className="football-team football-team--away">
          <TeamMark team={snapshot.teams[1]} />
          <div className="team-copy">
            <strong>{snapshot.teams[1]?.shortName ?? 'AWAY'}</strong>
            <span>{snapshot.teams[1]?.name ?? 'Away'}</span>
          </div>
        </div>
      </section>
    );
  }
  const battingTeamSide = snapshot.score.battingSide === 'B' ? 'AWAY' : 'HOME';
  const batting = snapshot.teams.find((team) => team.side === battingTeamSide) ?? snapshot.teams[0];
  const opponent = snapshot.teams.find((team) => team !== batting);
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
  if (snapshot.score.football) return <FootballRecent snapshot={snapshot} title="RECENT EVENTS" />;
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
  if (snapshot.score.football)
    return <FootballRecent snapshot={snapshot} title="LATEST MATCH EVENT" limit={1} />;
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
  if (snapshot.score.football)
    return <FootballRecent snapshot={snapshot} title="MATCH TIMELINE" limit={6} />;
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
  if (snapshot.score.football) {
    const football = snapshot.score.football;
    return (
      <section className="graphic scorecard football-match-card">
        <header className="scorecard-title">
          <div>
            <span>{snapshot.match.tournamentName}</span>
            <strong>
              {snapshot.match.roundLabel ?? snapshot.match.name ?? snapshot.match.code}
            </strong>
          </div>
          <b>{football.phase.replaceAll('_', ' ')}</b>
        </header>
        <div className="football-match-score">
          <div>
            <TeamMark team={snapshot.teams[0]} />
            <strong>{snapshot.teams[0]?.name ?? 'Home'}</strong>
          </div>
          <span>{football.home}</span>
          <b>{football.clock}</b>
          <span>{football.away}</span>
          <div>
            <TeamMark team={snapshot.teams[1]} />
            <strong>{snapshot.teams[1]?.name ?? 'Away'}</strong>
          </div>
        </div>
        <div className="football-match-events">
          {[...football.timeline]
            .reverse()
            .slice(0, 8)
            .map((entry) => (
              <div key={entry.sequence}>
                <b>{entry.minute}&apos;</b>
                <span>{footballEventLabel(entry.type)}</span>
                <strong>{playerName(entry.playerId, snapshot.teams)}</strong>
              </div>
            ))}
        </div>
      </section>
    );
  }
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
  const football = snapshot.score.football;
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
            {(football
              ? team.players.filter((player) =>
                  football.lineups[team.side]?.starters.includes(player.id),
                )
              : team.players.slice(0, 11)
            ).map((player) => (
              <li key={player.id}>
                <small>{player.shirtNumber ?? '—'}</small>
                <span>{player.name}</span>
                <em>
                  {player.captain ? 'C' : ''}
                  {football ? player.role : player.wicketkeeper ? 'WK' : ''}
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
  const football = Boolean(snapshot.score.football);
  return (
    <section className="graphic points-table">
      <header>
        <span>POINTS TABLE</span>
        <strong>{snapshot.match.tournamentName}</strong>
      </header>
      <div className="points-head">
        <span>TEAM</span>
        <span>P</span>
        <span>{football ? 'GD' : 'W'}</span>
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
            <small>{football ? row.goalDifference : row.won}</small>
            <b>{row.points}</b>
          </div>
        );
      })}
      <footer>
        {football
          ? 'Football table · goal difference ranking'
          : '2 points for a win · 1 for a tie or no result'}
      </footer>
    </section>
  );
}

function MatchResult({ snapshot }: { snapshot: OverlaySnapshot }) {
  const football = snapshot.score.football;
  if (football) {
    const winner = football.result?.winner === 'AWAY' ? snapshot.teams[1] : snapshot.teams[0];
    return (
      <section className="graphic result">
        <span>{football.result ? 'MATCH RESULT' : football.phase.replaceAll('_', ' ')}</span>
        <TeamMark team={winner} />
        <strong>{football.result?.draw ? 'DRAW' : (winner?.name ?? snapshot.match.status)}</strong>
        <p>
          {football.home} – {football.away}
          {football.result?.decidedBy ? ` · ${football.result.decidedBy}` : ''}
        </p>
      </section>
    );
  }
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
  const sponsors = snapshot.sponsors?.length
    ? snapshot.sponsors
    : snapshot.sponsor
      ? [snapshot.sponsor]
      : [];
  const [activeIndex, setActiveIndex] = useState(0);
  useEffect(() => {
    setActiveIndex(0);
    if (sponsors.length < 2) return;
    const timer = window.setInterval(
      () => setActiveIndex((current) => (current + 1) % sponsors.length),
      8_000,
    );
    return () => window.clearInterval(timer);
  }, [sponsors.length]);
  const sponsor = sponsors[activeIndex];
  return (
    <section className="graphic sponsor">
      <span>PRESENTED BY</span>
      {sponsor?.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl} alt={sponsor.name} />
      ) : (
        <strong>{sponsor?.name ?? 'SPONSOR'}</strong>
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
  const deliveryRuns = Number(event?.payload.runs ?? 0);
  const deliveryWicket = Boolean(event?.payload.wicket);
  const label = deliveryWicket
    ? 'WICKET!'
    : type.includes('RECORD_DELIVERY') && deliveryRuns === 6
      ? 'SIX!'
      : type.includes('RECORD_DELIVERY') && deliveryRuns === 4
        ? 'FOUR!'
        : type.includes('OWN_GOAL')
          ? 'OWN GOAL'
          : type.includes('GOAL')
            ? 'GOAL!'
            : type.includes('SECOND_YELLOW')
              ? 'SECOND YELLOW'
              : type.includes('YELLOW_CARD')
                ? 'YELLOW CARD'
                : type.includes('RED_CARD')
                  ? 'RED CARD'
                  : type.includes('SUBSTITUTE')
                    ? 'SUBSTITUTION'
                    : type.includes('WICKET')
                      ? 'WICKET!'
                      : type.includes('SIX')
                        ? 'SIX!'
                        : type.includes('FOUR')
                          ? 'FOUR!'
                          : type.includes('RESULT')
                            ? 'MATCH RESULT'
                            : '';
  if (!label) return null;
  const eventPlayer = playerName(
    typeof event?.payload.playerId === 'string' ? event.payload.playerId : undefined,
    snapshot.teams,
  );
  return (
    <section className="event-burst" key={event?.eventId}>
      <span>{snapshot.match.tournamentName}</span>
      <strong>{label}</strong>
      <small>{eventPlayer === '—' ? snapshot.match.code : eventPlayer}</small>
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
  const [now, setNow] = useState(() => Date.now());
  const dedupe = useMemo(() => new AnimationDeduplicator(), []);
  const socketRef = useRef<Socket | null>(null);
  const snapshotRef = useRef<OverlaySnapshot | undefined>(undefined);
  const [burst, setBurst] = useState<BurstInfo | null>(null);
  snapshotRef.current = snapshot;

  useEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => setBurst(null), burst.label === 'RESULT' ? 6_000 : 4_200);
    return () => window.clearTimeout(timer);
  }, [burst]);
  const preview =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('preview');

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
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
    const celebrated = new Set<string>();
    socket.on('overlay.update', (update: OverlayRealtimeEvent) => {
      const fresh = dedupe.accept(update.eventId, update.sequence);
      // A snapshot poll can land between the ball being saved and this event arriving, which
      // makes the deduplicator think it is old. Celebrate by event id so a FOUR is never lost.
      const before = snapshotRef.current;
      if (!celebrated.has(update.eventId) && before && !before.score.football) {
        celebrated.add(update.eventId);
        const next = burstFor(update, before);
        if (next) setBurst(next);
      }
      if (!fresh) return;
      setEvent(update);
      void recover();
    });
    // The operator pressed FOUR / SIX / WICKET in the control room.
    socket.on('overlay.cue', (cue: { cueId: string; eventType: string }) => {
      const before = snapshotRef.current;
      if (!before || before.score.football) return;
      const next = burstFor(
        { eventId: cue.cueId, sequence: before.sequence, eventType: cue.eventType, payload: {} },
        before,
      );
      if (next) setBurst({ ...next, manual: true });
    });
    // The organizer changed the overlay settings (graphic on air, theme, sponsors…).
    socket.on('overlay.config', () => void recover());
    socket.on('overlay.revoked', () => setStatus('unavailable'));
    socket.on('disconnect', (reason) => {
      if (reason !== 'io client disconnect') setStatus('disconnected');
    });
    const heartbeat = setInterval(
      () => socket.connected && socket.emit('overlay.heartbeat'),
      15_000,
    );
    const snapshotFallback = setInterval(() => void recover(), 15_000);
    return () => {
      active = false;
      clearInterval(heartbeat);
      clearInterval(snapshotFallback);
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
      const next = burstFor(previewEvent, snapshotRef.current);
      if (next) setBurst(next);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [snapshot?.sequence]);

  if (snapshot && !snapshot.score.football) {
    return (
      <CricketStage
        snapshot={snapshot}
        kind={overlayKind}
        burst={burst}
        reconnecting={preview && status !== 'live'}
      />
    );
  }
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
  const displaySnapshot = snapshot.score.football
    ? {
        ...snapshot,
        score: {
          ...snapshot.score,
          football: {
            ...snapshot.score.football,
            clock: (() => {
              const elapsed =
                snapshot.score.football.clockSeconds +
                (snapshot.score.football.clockRunning
                  ? Math.max(0, now - Date.parse(snapshot.generatedAt)) / 1000
                  : 0);
              const seconds = Math.max(0, Math.floor(elapsed));
              return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
            })(),
          },
        },
      }
    : snapshot;
  return (
    <main
      className={`overlay-canvas overlay-canvas--${snapshot.configuration.position} overlay-canvas--${snapshot.configuration.horizontal}`}
      data-theme={snapshot.configuration.theme}
      style={style}
    >
      {preview && status !== 'live' ? <div className="connection-state">Reconnecting…</div> : null}
      <Graphic
        kind={overlayKind}
        snapshot={{ ...displaySnapshot, score: displaySnapshot.score ?? emptyScore }}
        event={event}
      />
    </main>
  );
}
