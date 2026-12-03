'use client';

import type {
  FootballTeamStats,
  OverlayKind,
  OverlayRealtimeEvent,
  OverlayTeam,
} from '@playsync/overlay-sdk';
import {
  Badge,
  findPlayer,
  LowerThird,
  MatchIntro,
  PanelFoot,
  PanelHead,
  Photo,
  SponsorPanel,
  teamOfPlayer,
  teamStyle,
  TournamentMark,
  type Snap,
} from './cricket-graphics';

/* ------------------------------------------------------------------ helpers */

type FSide = 'HOME' | 'AWAY';
type Football = NonNullable<Snap['score']['football']>;
type TimelineEntry = Football['timeline'][number];

export const footballOf = (snap: Snap): Football | undefined => snap.score.football;

export function teamBySide(snap: Snap, side: FSide | undefined): OverlayTeam | undefined {
  return side === 'AWAY'
    ? (snap.teams.find((t) => t.side === 'AWAY') ?? snap.teams[1])
    : (snap.teams.find((t) => t.side === 'HOME') ?? snap.teams[0]);
}

const other = (side: FSide): FSide => (side === 'HOME' ? 'AWAY' : 'HOME');

const name = (snap: Snap, id: string | undefined) => findPlayer(snap, id)?.name ?? '—';

function surname(snap: Snap, id: string | undefined) {
  const full = findPlayer(snap, id)?.name;
  if (!full) return '—';
  const parts = full.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]![0]}. ${parts.slice(1).join(' ')}` : full;
}

const phaseWords: Record<string, string> = {
  PRE_MATCH: 'Pre-match',
  FIRST_HALF: '1st half',
  HALF_TIME: 'Half-time',
  SECOND_HALF: '2nd half',
  FULL_TIME: 'Full-time',
  EXTRA_TIME_FIRST: 'Extra time 1',
  EXTRA_TIME_BREAK: 'ET break',
  EXTRA_TIME_SECOND: 'Extra time 2',
  SHOOTOUT: 'Penalties',
  COMPLETED: 'Full-time',
  ABANDONED: 'Abandoned',
};
export const phaseLabel = (phase: string) => phaseWords[phase] ?? phase.replaceAll('_', ' ');

const RUNNING = new Set(['FIRST_HALF', 'SECOND_HALF', 'EXTRA_TIME_FIRST', 'EXTRA_TIME_SECOND']);

/** The minute a playing period is scheduled to end (45, 90, 105, 120 for 45-minute halves). */
function periodLimit(phase: string | undefined, fb: Football) {
  const half = fb.halfMinutes ?? 45;
  const et = fb.extraTimeMinutes ?? 15;
  switch (phase) {
    case 'FIRST_HALF':
      return half;
    case 'SECOND_HALF':
      return half * 2;
    case 'EXTRA_TIME_FIRST':
      return half * 2 + et;
    case 'EXTRA_TIME_SECOND':
      return half * 2 + et * 2;
    default:
      return undefined;
  }
}

/** 23' or, in stoppage time, 45+2'. */
export function minuteText(fb: Football, minute: number, phase?: string) {
  const limit = periodLimit(phase, fb);
  if (limit && minute > limit) return `${limit}+${minute - limit}'`;
  return `${minute}'`;
}

/** Match clock in seconds, ticking on from the snapshot while the referee's watch runs. */
export function clockSeconds(snap: Snap, now: number) {
  const fb = footballOf(snap);
  if (!fb) return 0;
  const since = fb.clockRunning ? Math.max(0, now - Date.parse(snap.generatedAt)) / 1000 : 0;
  return Math.max(0, Math.floor(fb.clockSeconds + since));
}

function clockText(snap: Snap, now: number) {
  const fb = footballOf(snap)!;
  if (fb.phase === 'HALF_TIME') return 'HT';
  if (fb.phase === 'FULL_TIME' || fb.phase === 'COMPLETED') return 'FT';
  if (fb.phase === 'EXTRA_TIME_BREAK') return 'ET';
  if (fb.phase === 'SHOOTOUT') return 'PENS';
  if (fb.phase === 'PRE_MATCH') return 'KO';
  if (fb.phase === 'ABANDONED') return 'ABD';
  const seconds = clockSeconds(snap, now);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

const isGoal = (type: string) =>
  type === 'RECORD_GOAL' || type === 'RECORD_PENALTY_GOAL' || type === 'RECORD_OWN_GOAL';

function goalsFor(fb: Football, side: FSide) {
  return fb.timeline.filter((entry) => isGoal(entry.type) && entry.side === side);
}

function redCards(fb: Football, side: FSide) {
  return fb.timeline.filter(
    (entry) =>
      entry.side === side &&
      (entry.type === 'GIVE_RED_CARD' || entry.type === 'GIVE_SECOND_YELLOW'),
  ).length;
}

/** "Rifat Khan 12', 45+1' (P)" — one line per scorer, in the order they first scored. */
function scorerLines(snap: Snap, fb: Football, side: FSide) {
  const lines = new Map<string, string[]>();
  for (const goal of goalsFor(fb, side)) {
    const key = goal.playerId ?? '?';
    const tag =
      goal.type === 'RECORD_OWN_GOAL' ? ' (OG)' : goal.type === 'RECORD_PENALTY_GOAL' ? ' (P)' : '';
    lines.set(key, [...(lines.get(key) ?? []), `${minuteText(fb, goal.minute, goal.phase)}${tag}`]);
  }
  return [...lines.entries()].map(([id, minutes]) => ({
    id,
    name: surname(snap, id),
    minutes: minutes.join(', '),
  }));
}

function resultLine(snap: Snap, fb: Football) {
  const r = fb.result;
  if (!r) return phaseLabel(fb.phase);
  if (r.draw) return 'Match drawn';
  const winner = teamBySide(snap, r.winner);
  const how =
    r.decidedBy === 'PENALTIES' || r.decidedBy === 'SHOOTOUT'
      ? ` on penalties (${fb.shootout.HOME.scored}-${fb.shootout.AWAY.scored})`
      : r.decidedBy === 'EXTRA_TIME'
        ? ' after extra time'
        : '';
  return `${winner?.name ?? 'Winner'} win${how}`;
}

function Ball() {
  return <i className="fx-ball" aria-hidden />;
}

function CardChip({ red = false }: { red?: boolean }) {
  return <i className={red ? 'fx-cardchip fx-cardchip--red' : 'fx-cardchip'} aria-hidden />;
}

function EventIcon({ type }: { type: string }) {
  if (isGoal(type)) return <Ball />;
  if (type === 'GIVE_YELLOW_CARD') return <CardChip />;
  if (type === 'GIVE_RED_CARD' || type === 'GIVE_SECOND_YELLOW') return <CardChip red />;
  if (type === 'SUBSTITUTE_PLAYER') return <i className="fx-sub" aria-hidden />;
  if (type === 'RECORD_MISSED_PENALTY') return <i className="fx-miss" aria-hidden />;
  return <i className="fx-dot" aria-hidden />;
}

function eventWords(snap: Snap, entry: TimelineEntry): { title: string; detail: string } {
  const p = entry.payload ?? {};
  switch (entry.type) {
    case 'RECORD_GOAL':
      return {
        title: `Goal · ${name(snap, entry.playerId)}`,
        detail:
          typeof p.assistPlayerId === 'string' ? `Assist ${name(snap, p.assistPlayerId)}` : '',
      };
    case 'RECORD_PENALTY_GOAL':
      return { title: `Penalty goal · ${name(snap, entry.playerId)}`, detail: '' };
    case 'RECORD_OWN_GOAL':
      return { title: `Own goal · ${name(snap, entry.playerId)}`, detail: '' };
    case 'RECORD_MISSED_PENALTY':
      return { title: `Penalty missed · ${name(snap, entry.playerId)}`, detail: '' };
    case 'GIVE_YELLOW_CARD':
      return { title: `Yellow card · ${name(snap, entry.playerId)}`, detail: '' };
    case 'GIVE_SECOND_YELLOW':
      return { title: `Sent off · ${name(snap, entry.playerId)}`, detail: 'Second yellow' };
    case 'GIVE_RED_CARD':
      return { title: `Red card · ${name(snap, entry.playerId)}`, detail: '' };
    case 'SUBSTITUTE_PLAYER':
      return {
        title: `On · ${name(snap, entry.relatedPlayerId)}`,
        detail: `Off · ${name(snap, entry.playerId)}`,
      };
    case 'RECORD_SHOOTOUT_ATTEMPT':
      return {
        title: `${p.scored ? 'Scored' : 'Missed'} · ${name(snap, entry.playerId)}`,
        detail: 'Shootout',
      };
    default:
      return { title: entry.type.replaceAll('_', ' ').toLowerCase(), detail: '' };
  }
}

/** Timeline entries worth showing on air (stats taps are counted, not listed). */
const SHOWN = new Set([
  'RECORD_GOAL',
  'RECORD_PENALTY_GOAL',
  'RECORD_OWN_GOAL',
  'RECORD_MISSED_PENALTY',
  'GIVE_YELLOW_CARD',
  'GIVE_SECOND_YELLOW',
  'GIVE_RED_CARD',
  'SUBSTITUTE_PLAYER',
  'RECORD_SHOOTOUT_ATTEMPT',
]);

/* ------------------------------------------------------------------ scorebug */

const teamCode = (team: OverlayTeam | undefined, fallback: string) =>
  (team?.shortName ?? team?.name ?? fallback).slice(0, 4).toUpperCase();

const isScoring = (label: FootballBurst['label'] | undefined) =>
  label === 'GOAL' || label === 'PENALTY' || label === 'OWN_GOAL';

function Reds({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="fs-bug__reds">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

/** Compact corner scorebug, the way league broadcasts carry the score. */
export function FootballScorebar({
  snap,
  now,
  flash,
}: {
  snap: Snap;
  now: number;
  /** A goal that has just gone in: that side flashes and a scorer tab drops under the bug. */
  flash?: FootballBurst | null;
}) {
  const fb = footballOf(snap)!;
  const home = teamBySide(snap, 'HOME');
  const away = teamBySide(snap, 'AWAY');
  const running = RUNNING.has(fb.phase);
  const shootout = fb.shootout.HOME.attempts + fb.shootout.AWAY.attempts > 0;
  const goal = flash && isScoring(flash.label) ? flash : null;
  const recorded = goal ? fb.timeline.find((entry) => entry.sequence === goal.sequence) : undefined;
  const goalMinute = recorded ? minuteText(fb, recorded.minute, recorded.phase) : goal?.minute;
  const tag = goal?.label === 'OWN_GOAL' ? ' (OG)' : goal?.label === 'PENALTY' ? ' (P)' : '';
  return (
    <section className="fs-bug" aria-label="Live score">
      <div className="fs-bug__row">
        <TournamentMark snap={snap} />
        <span
          className={goal?.side === 'HOME' ? 'fs-bug__team is-flash' : 'fs-bug__team'}
          style={teamStyle(home)}
        >
          <i className="fs-bug__kit" />
          <b>{teamCode(home, 'HOME')}</b>
          <Reds count={redCards(fb, 'HOME')} />
        </span>
        <span className="fs-bug__score">
          <b key={`h${fb.home}`}>{fb.home}</b>
          <i>-</i>
          <b key={`a${fb.away}`}>{fb.away}</b>
        </span>
        <span
          className={
            goal?.side === 'AWAY'
              ? 'fs-bug__team fs-bug__team--away is-flash'
              : 'fs-bug__team fs-bug__team--away'
          }
          style={teamStyle(away)}
        >
          <Reds count={redCards(fb, 'AWAY')} />
          <b>{teamCode(away, 'AWAY')}</b>
          <i className="fs-bug__kit" />
        </span>
        <span className={running ? 'fs-bug__clock is-running' : 'fs-bug__clock'}>
          {clockText(snap, now)}
        </span>
      </div>
      {goal || shootout || (running && (fb.addedTime ?? 0) > 0) ? (
        <div className="fs-bug__under">
          {goal ? (
            <span
              className="fs-bug__goal"
              style={teamStyle(teamBySide(snap, goal.side))}
              key={goal.id}
            >
              <Ball />
              <b>Goal</b>
              <span>
                {surname(snap, goal.playerId)} {goalMinute}
                {tag}
              </span>
            </span>
          ) : null}
          {shootout ? (
            <span className="fs-bug__tab">
              Pens {fb.shootout.HOME.scored}-{fb.shootout.AWAY.scored}
            </span>
          ) : null}
          {running && (fb.addedTime ?? 0) > 0 ? (
            <span className="fs-bug__added">+{fb.addedTime}</span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ lower-area cards */

function ScoreHead({ snap, kicker }: { snap: Snap; kicker: string }) {
  const fb = footballOf(snap)!;
  const home = teamBySide(snap, 'HOME');
  const away = teamBySide(snap, 'AWAY');
  return (
    <PanelHead
      snap={snap}
      kicker={kicker}
      title={
        <>
          {home?.shortName} <span className="fx-headscore">{`${fb.home} - ${fb.away}`}</span>{' '}
          {away?.shortName}
        </>
      }
      right={<span className="fx-phase">{phaseLabel(fb.phase)}</span>}
    />
  );
}

/** Goal scorers for both sides (the "Batters" slot). */
export function FbGoals({ snap }: { snap: Snap }) {
  const fb = footballOf(snap)!;
  return (
    <section className="bx-card bx-card--wide">
      <ScoreHead snap={snap} kicker="Goals" />
      <div className="fx-two">
        {(['HOME', 'AWAY'] as const).map((side) => {
          const team = teamBySide(snap, side);
          const rows = goalsFor(fb, side);
          return (
            <div className="fx-two__col" key={side} style={teamStyle(team)}>
              <header>
                <Badge team={team} size="sm" />
                <strong>{team?.name ?? side}</strong>
              </header>
              {rows.length ? (
                <ul className="fx-list">
                  {rows.map((goal) => (
                    <li key={goal.sequence}>
                      <Ball />
                      <span>
                        <b>{name(snap, goal.playerId)}</b>
                        {typeof goal.payload?.assistPlayerId === 'string' ? (
                          <small>Assist {name(snap, goal.payload.assistPlayerId)}</small>
                        ) : goal.type === 'RECORD_OWN_GOAL' ? (
                          <small>Own goal</small>
                        ) : goal.type === 'RECORD_PENALTY_GOAL' ? (
                          <small>Penalty</small>
                        ) : null}
                      </span>
                      <em>{minuteText(fb, goal.minute, goal.phase)}</em>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="fx-none">No goals yet</div>
              )}
            </div>
          );
        })}
      </div>
      <PanelFoot snap={snap} />
    </section>
  );
}

/** Bookings and sendings-off (the "Bowler" slot). */
export function FbCards({ snap }: { snap: Snap }) {
  const fb = footballOf(snap)!;
  const cards = fb.timeline.filter((entry) =>
    ['GIVE_YELLOW_CARD', 'GIVE_SECOND_YELLOW', 'GIVE_RED_CARD'].includes(entry.type),
  );
  return (
    <section className="bx-card bx-card--wide">
      <ScoreHead snap={snap} kicker="Discipline" />
      <div className="fx-two">
        {(['HOME', 'AWAY'] as const).map((side) => {
          const team = teamBySide(snap, side);
          const rows = cards.filter((card) => card.side === side);
          return (
            <div className="fx-two__col" key={side} style={teamStyle(team)}>
              <header>
                <Badge team={team} size="sm" />
                <strong>{team?.name ?? side}</strong>
              </header>
              {rows.length ? (
                <ul className="fx-list">
                  {rows.map((card) => (
                    <li key={card.sequence}>
                      <EventIcon type={card.type} />
                      <span>
                        <b>{name(snap, card.playerId)}</b>
                        {card.type === 'GIVE_SECOND_YELLOW' ? <small>Second yellow</small> : null}
                      </span>
                      <em>{minuteText(fb, card.minute, card.phase)}</em>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="fx-none">No cards</div>
              )}
            </div>
          );
        })}
      </div>
      <PanelFoot snap={snap} />
    </section>
  );
}

/** The last few key moments (the "This over" slot). */
export function FbTimeline({ snap, limit = 6 }: { snap: Snap; limit?: number }) {
  const fb = footballOf(snap)!;
  const rows = fb.timeline.filter((entry) => SHOWN.has(entry.type)).slice(-limit);
  return (
    <section className="bx-card bx-card--wide">
      <ScoreHead snap={snap} kicker="Key moments" />
      {rows.length ? (
        <ol className="fx-timeline">
          {rows.map((entry) => {
            const team = teamBySide(snap, entry.side);
            const words = eventWords(snap, entry);
            return (
              <li
                key={entry.sequence}
                className={entry.side === 'AWAY' ? 'is-away' : ''}
                style={teamStyle(team)}
              >
                <em>{minuteText(fb, entry.minute, entry.phase)}</em>
                <EventIcon type={entry.type} />
                <span>
                  <b>{words.title}</b>
                  {words.detail ? <small>{words.detail}</small> : null}
                </span>
                <Badge team={team} size="sm" />
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="bx-empty">Waiting for the first moment of the match</div>
      )}
      <PanelFoot snap={snap} />
    </section>
  );
}

const statRows: Array<[keyof FootballTeamStats, string]> = [
  ['shots', 'Shots'],
  ['shotsOnTarget', 'On target'],
  ['corners', 'Corners'],
  ['fouls', 'Fouls'],
  ['offsides', 'Offsides'],
  ['saves', 'Saves'],
  ['yellowCards', 'Yellow cards'],
  ['redCards', 'Red cards'],
];

function StatBars({ snap }: { snap: Snap }) {
  const fb = footballOf(snap)!;
  const stats = fb.stats;
  const home = teamBySide(snap, 'HOME');
  const away = teamBySide(snap, 'AWAY');
  const rows: Array<[string, number, number]> = [['Goals', fb.home, fb.away]];
  for (const [key, label] of statRows)
    rows.push([label, stats?.HOME[key] ?? 0, stats?.AWAY[key] ?? 0]);
  return (
    <div className="fx-stats">
      {rows.map(([label, a, b]) => {
        const total = a + b || 1;
        return (
          <div className="fx-stat" key={label}>
            <b>{a}</b>
            <div className="fx-stat__mid">
              <small>{label}</small>
              <div className="fx-stat__bars">
                <span>
                  <i style={{ ...teamStyle(home), width: `${(a / total) * 100}%` }} />
                </span>
                <span>
                  <i style={{ ...teamStyle(away), width: `${(b / total) * 100}%` }} />
                </span>
              </div>
            </div>
            <b>{b}</b>
          </div>
        );
      })}
    </div>
  );
}

/** Team statistics, side by side (the "Partnership" / "Chase" slots). */
export function FbStats({ snap }: { snap: Snap }) {
  const home = teamBySide(snap, 'HOME');
  const away = teamBySide(snap, 'AWAY');
  return (
    <section className="bx-card bx-card--wide">
      <ScoreHead snap={snap} kicker="Match stats" />
      <div className="fx-stats__teams">
        <span style={teamStyle(home)}>
          <Badge team={home} size="sm" /> {home?.name}
        </span>
        <span style={teamStyle(away)}>
          {away?.name} <Badge team={away} size="sm" />
        </span>
      </div>
      <StatBars snap={snap} />
      <PanelFoot snap={snap} />
    </section>
  );
}

/** One-line status strip (the "Toss" / "Runs needed" slots in football). */
export function FbStatus({ snap, now }: { snap: Snap; now: number }) {
  const fb = footballOf(snap)!;
  const home = teamBySide(snap, 'HOME');
  const away = teamBySide(snap, 'AWAY');
  return (
    <section className="bx-eq fx-status" style={teamStyle(home)}>
      <Badge team={home} size="sm" />
      <span className="bx-eq__text">
        <b>{home?.shortName}</b> <strong>{`${fb.home} - ${fb.away}`}</strong>{' '}
        <b>{away?.shortName}</b>
      </span>
      <Badge team={away} size="sm" />
      <span className="bx-eq__meta">
        <span>
          <b>{phaseLabel(fb.phase)}</b>
        </span>
        <span>{RUNNING.has(fb.phase) ? clockText(snap, now) : resultLine(snap, fb)}</span>
      </span>
    </section>
  );
}

function playerTally(fb: Football, id: string) {
  let goals = 0;
  let assists = 0;
  let yellow = 0;
  let red = 0;
  for (const entry of fb.timeline) {
    if (
      (entry.type === 'RECORD_GOAL' || entry.type === 'RECORD_PENALTY_GOAL') &&
      entry.playerId === id
    )
      goals++;
    if (isGoal(entry.type) && entry.payload?.assistPlayerId === id) assists++;
    if (entry.type === 'GIVE_YELLOW_CARD' && entry.playerId === id) yellow++;
    if (
      (entry.type === 'GIVE_RED_CARD' || entry.type === 'GIVE_SECOND_YELLOW') &&
      entry.playerId === id
    )
      red++;
  }
  return { goals, assists, yellow, red };
}

function positionOf(snap: Snap, id: string) {
  const fb = footballOf(snap)!;
  for (const side of ['HOME', 'AWAY'] as const) {
    const lineup = fb.lineups[side];
    if (!lineup) continue;
    if (lineup.goalkeeperId === id) return 'Goalkeeper';
    if (lineup.starters.includes(id)) return 'Starting XI';
    if (lineup.substitutes.includes(id)) return 'Substitute';
  }
  return findPlayer(snap, id)?.role?.replaceAll('_', ' ').toLowerCase() ?? 'Player';
}

export function FbPlayerCard({ snap }: { snap: Snap }) {
  const fb = footballOf(snap)!;
  const lastGoal = [...fb.timeline].reverse().find((entry) => isGoal(entry.type));
  const id = snap.configuration.spotlightPlayerId ?? lastGoal?.playerId;
  const player = findPlayer(snap, id ?? undefined);
  const team = teamOfPlayer(snap, id ?? undefined);
  const tally = id ? playerTally(fb, id) : { goals: 0, assists: 0, yellow: 0, red: 0 };
  const captain = (['HOME', 'AWAY'] as const).some((side) => fb.lineups[side]?.captainId === id);
  return (
    <section className="bx-card bx-card--player" style={teamStyle(team)}>
      <div className="bx-pcard">
        <Photo player={player} team={team} size="lg" />
        <div className="bx-pcard__copy">
          <div className="bx-pcard__team">
            <Badge team={team} size="sm" />
            <span>{team?.name ?? snap.match.tournamentName}</span>
          </div>
          <strong className="bx-pcard__name">
            {player?.shirtNumber ? <em>#{player.shirtNumber}</em> : null}
            {player?.name ?? 'Choose a player in the studio'}
          </strong>
          <span className="bx-pcard__role">
            {[id ? positionOf(snap, id) : '', captain ? 'captain' : ''].filter(Boolean).join(' · ')}
          </span>
          <div className="bx-stats">
            <span>
              <b>{tally.goals}</b>
              <small>Goals</small>
            </span>
            <span>
              <b>{tally.assists}</b>
              <small>Assists</small>
            </span>
            <span>
              <b>{tally.yellow}</b>
              <small>Yellow</small>
            </span>
            <span>
              <b>{tally.red}</b>
              <small>Red</small>
            </span>
          </div>
        </div>
      </div>
      <PanelFoot snap={snap} />
    </section>
  );
}

/* ------------------------------------------------------------------ full-frame panels */

function ScoreHero({ snap }: { snap: Snap }) {
  const fb = footballOf(snap)!;
  const shootout = fb.shootout.HOME.attempts + fb.shootout.AWAY.attempts > 0;
  return (
    <div className="fx-hero">
      {(['HOME', 'AWAY'] as const).map((side) => {
        const team = teamBySide(snap, side);
        const scorers = scorerLines(snap, fb, side);
        return (
          <div
            className={side === 'AWAY' ? 'fx-hero__team fx-hero__team--away' : 'fx-hero__team'}
            key={side}
            style={teamStyle(team)}
          >
            <Badge team={team} size="lg" />
            <strong>{team?.name ?? side}</strong>
            <ul>
              {scorers.map((row) => (
                <li key={row.id}>
                  {row.name} <em>{row.minutes}</em>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <div className="fx-hero__score">
        <b>{fb.home}</b>
        <span>-</span>
        <b>{fb.away}</b>
        {shootout ? (
          <small>
            Pens {fb.shootout.HOME.scored}-{fb.shootout.AWAY.scored}
          </small>
        ) : (
          <small>{phaseLabel(fb.phase)}</small>
        )}
      </div>
    </div>
  );
}

/** Score, scorers and team stats (the "Scorecard" slot). */
export function FbSummary({ snap }: { snap: Snap }) {
  return (
    <section className="bx-panel fx-summary">
      <PanelHead
        snap={snap}
        kicker="Match summary"
        title={snap.match.roundLabel ?? snap.match.name ?? snap.match.tournamentName}
      />
      <ScoreHero snap={snap} />
      <StatBars snap={snap} />
      <PanelFoot snap={snap}>{snap.match.venue ?? snap.match.tournamentName}</PanelFoot>
    </section>
  );
}

export function FbLineups({ snap }: { snap: Snap }) {
  const fb = footballOf(snap)!;
  const size = fb.playersPerSide ?? 11;
  return (
    <section className="bx-panel bx-xi fx-xi">
      <PanelHead
        snap={snap}
        kicker="Team sheets"
        title={size === 11 ? 'Starting XI' : `Starting ${size}`}
      />
      <div className="bx-xi__grid">
        {(['HOME', 'AWAY'] as const).map((side) => {
          const team = teamBySide(snap, side);
          const lineup = fb.lineups[side];
          const starters = lineup
            ? lineup.starters
                .map((id) => findPlayer(snap, id))
                .filter((p): p is NonNullable<typeof p> => Boolean(p))
            : [];
          // Goalkeeper first, then by shirt number.
          starters.sort((a, b) =>
            a.id === lineup?.goalkeeperId
              ? -1
              : b.id === lineup?.goalkeeperId
                ? 1
                : Number(a.shirtNumber ?? 99) - Number(b.shirtNumber ?? 99),
          );
          const subs = (lineup?.substitutes ?? []).map((id) => surname(snap, id));
          return (
            <div className="bx-xi__team" key={side} style={teamStyle(team)}>
              <header>
                <Badge team={team} size="sm" />
                <strong>{team?.name ?? side}</strong>
              </header>
              {starters.length ? (
                <ol>
                  {starters.map((player) => (
                    <li key={player.id}>
                      <small>{player.shirtNumber ?? ''}</small>
                      <span>{player.name}</span>
                      <em>
                        {player.id === lineup?.goalkeeperId ? <b>GK</b> : null}
                        {player.id === lineup?.captainId ? <b>C</b> : null}
                      </em>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="fx-none">Line-up not confirmed yet</div>
              )}
              {subs.length ? (
                <p className="fx-subs">
                  <b>Subs</b> {subs.join(' · ')}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      <PanelFoot snap={snap} />
    </section>
  );
}

export function FbTable({ snap }: { snap: Snap }) {
  return (
    <section className="bx-panel bx-points fx-table">
      <PanelHead snap={snap} kicker="Standings" title="League table" />
      <table className="bx-table bx-table--points">
        <thead>
          <tr>
            <th>#</th>
            <th>Team</th>
            <th>P</th>
            <th>W</th>
            <th>D</th>
            <th>L</th>
            <th>GF</th>
            <th>GA</th>
            <th>GD</th>
            <th>Pts</th>
          </tr>
        </thead>
        <tbody>
          {snap.standings.map((row, index) => {
            const team = snap.teams.find((item) => item.id === row.teamId);
            const gd = row.goalDifference ?? 0;
            return (
              <tr key={row.teamId} className={team ? 'is-on' : ''}>
                <td>{index + 1}</td>
                <td>
                  <span className="bx-points__team">
                    {team ? <Badge team={team} size="sm" /> : <span className="bx-dot" />}
                    {row.name}
                  </span>
                </td>
                <td>{row.played}</td>
                <td>{row.won}</td>
                <td>{row.tied}</td>
                <td>{row.lost}</td>
                <td>{row.goalsFor ?? 0}</td>
                <td>{row.goalsAgainst ?? 0}</td>
                <td>{gd > 0 ? `+${gd}` : gd}</td>
                <td>
                  <b>{row.points}</b>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!snap.standings.length ? <div className="bx-empty">No completed matches yet</div> : null}
      <PanelFoot snap={snap}>Ranked on points, then goal difference, then goals scored</PanelFoot>
    </section>
  );
}

export function FbResult({ snap }: { snap: Snap }) {
  const fb = footballOf(snap)!;
  const winner = fb.result?.winner ? teamBySide(snap, fb.result.winner) : undefined;
  const final = Boolean(fb.result);
  return (
    <section className="bx-panel fx-result" style={teamStyle(winner)}>
      <PanelHead
        snap={snap}
        kicker={final ? 'Full-time' : phaseLabel(fb.phase)}
        title={final ? resultLine(snap, fb) : (snap.match.roundLabel ?? snap.match.tournamentName)}
      />
      <ScoreHero snap={snap} />
      <PanelFoot snap={snap}>{snap.match.roundLabel ?? snap.match.tournamentName}</PanelFoot>
    </section>
  );
}

/* ------------------------------------------------------------------ event burst */

export type FootballBurst = {
  id: string;
  label: 'GOAL' | 'OWN_GOAL' | 'PENALTY' | 'YELLOW' | 'RED' | 'SUB' | 'HT' | 'FT' | 'MISS';
  side?: FSide | undefined;
  playerId?: string | undefined;
  relatedPlayerId?: string | undefined;
  /** The football event sequence, used to tell whether the snapshot already counts the goal. */
  sequence?: number | undefined;
  minute?: string | undefined;
  detail?: string | undefined;
  manual?: boolean;
};

const str = (value: unknown) => (typeof value === 'string' ? value : undefined);
const sideOf = (value: unknown): FSide | undefined =>
  value === 'HOME' || value === 'AWAY' ? value : undefined;

/** Which on-screen moment (if any) a scorer event deserves. `before` is the snapshot ahead of it. */
export function footballBurstFor(
  event: OverlayRealtimeEvent,
  before: Snap | undefined,
  now: number,
): FootballBurst | null {
  const fb = before ? footballOf(before) : undefined;
  if (!fb || !before) return null;
  const p = event.payload;
  const minuteNow = () => {
    const minute = Math.floor(clockSeconds(before, now) / 60) + 1;
    return minuteText(fb, minute, fb.phase);
  };
  const base = { id: event.eventId, sequence: event.sequence };
  switch (event.eventType) {
    case 'RECORD_GOAL':
    case 'RECORD_PENALTY_GOAL':
      return {
        ...base,
        label: event.eventType === 'RECORD_PENALTY_GOAL' ? 'PENALTY' : 'GOAL',
        side: sideOf(p.side),
        playerId: str(p.playerId),
        minute: minuteNow(),
      };
    case 'RECORD_OWN_GOAL': {
      const playerSide = sideOf(p.side);
      return {
        ...base,
        label: 'OWN_GOAL',
        side: playerSide ? other(playerSide) : undefined,
        playerId: str(p.playerId),
        minute: minuteNow(),
      };
    }
    case 'RECORD_MISSED_PENALTY':
      return {
        ...base,
        label: 'MISS',
        side: sideOf(p.side),
        playerId: str(p.playerId),
        minute: minuteNow(),
      };
    case 'GIVE_YELLOW_CARD':
      return {
        ...base,
        label: 'YELLOW',
        side: sideOf(p.side),
        playerId: str(p.playerId),
        minute: minuteNow(),
      };
    case 'GIVE_SECOND_YELLOW':
    case 'GIVE_RED_CARD':
      return {
        ...base,
        label: 'RED',
        side: sideOf(p.side),
        playerId: str(p.playerId),
        minute: minuteNow(),
        detail: event.eventType === 'GIVE_SECOND_YELLOW' ? 'Second yellow' : 'Straight red',
      };
    case 'SUBSTITUTE_PLAYER':
      return {
        ...base,
        label: 'SUB',
        side: sideOf(p.side),
        playerId: str(p.playerOutId),
        relatedPlayerId: str(p.playerInId),
        minute: minuteNow(),
      };
    case 'END_FIRST_HALF':
      return { ...base, label: 'HT' };
    case 'END_SECOND_HALF':
    case 'END_EXTRA_TIME':
    case 'COMPLETE_MATCH':
      return { ...base, label: 'FT' };
    default:
      return null;
  }
}

/** The operator pressed a button in the control room: replay the latest matching moment. */
export function footballCue(cueId: string, eventType: string, snap: Snap): FootballBurst | null {
  const fb = footballOf(snap);
  if (!fb) return null;
  const latest = (types: string[]) =>
    [...fb.timeline].reverse().find((entry) => types.includes(entry.type));
  const from = (
    entry: TimelineEntry | undefined,
    label: FootballBurst['label'],
  ): FootballBurst | null =>
    entry
      ? {
          id: cueId,
          label,
          manual: true,
          side: entry.side,
          playerId: entry.playerId,
          relatedPlayerId: entry.relatedPlayerId,
          sequence: entry.sequence,
          minute: minuteText(fb, entry.minute, entry.phase),
        }
      : null;
  switch (eventType) {
    case 'GOAL': {
      const goal = latest(['RECORD_GOAL', 'RECORD_PENALTY_GOAL', 'RECORD_OWN_GOAL']);
      return from(
        goal,
        goal?.type === 'RECORD_OWN_GOAL'
          ? 'OWN_GOAL'
          : goal?.type === 'RECORD_PENALTY_GOAL'
            ? 'PENALTY'
            : 'GOAL',
      );
    }
    case 'YELLOW_CARD':
      return from(latest(['GIVE_YELLOW_CARD']), 'YELLOW');
    case 'RED_CARD':
      return from(latest(['GIVE_RED_CARD', 'GIVE_SECOND_YELLOW']), 'RED');
    case 'SUBSTITUTION':
      return from(latest(['SUBSTITUTE_PLAYER']), 'SUB');
    case 'MATCH_RESULT':
    case 'RESULT':
      return { id: cueId, label: 'FT', manual: true };
    default:
      return null;
  }
}

const burstWords: Record<FootballBurst['label'], string> = {
  GOAL: 'Goal',
  PENALTY: 'Goal',
  OWN_GOAL: 'Own goal',
  MISS: 'Missed',
  YELLOW: 'Yellow card',
  RED: 'Red card',
  SUB: 'Substitution',
  HT: 'Half-time',
  FT: 'Full-time',
};

/** How long each moment stays on air, in ms (the stage clears it after this). */
export function footballBurstMs(label: FootballBurst['label']) {
  return isScoring(label) || label === 'FT' || label === 'HT' ? 8_000 : 6_000;
}

function PeriodStrip({ snap, burst }: { snap: Snap; burst: FootballBurst }) {
  const fb = footballOf(snap)!;
  const home = teamBySide(snap, 'HOME');
  const away = teamBySide(snap, 'AWAY');
  const lines = (side: FSide) =>
    scorerLines(snap, fb, side)
      .map((row) => `${row.name} ${row.minutes}`)
      .join(' · ');
  const shootout = fb.shootout.HOME.attempts + fb.shootout.AWAY.attempts > 0;
  const label = burst.label === 'HT' ? 'Half-time' : fb.result ? resultLine(snap, fb) : 'Full-time';
  return (
    <section
      className="fs-ft"
      style={{ '--dur': `${footballBurstMs(burst.label)}ms` } as React.CSSProperties}
    >
      <div className="fs-ft__label">
        {burst.label === 'HT' ? 'Half-time' : 'Full-time'}
        {burst.label === 'FT' && fb.result ? <small>{label}</small> : null}
      </div>
      <div className="fs-ft__box">
        <div className="fs-ft__row">
          <span className="fs-ft__team" style={teamStyle(home)}>
            <Badge team={home} size="sm" />
            <b>{home?.name ?? 'Home'}</b>
          </span>
          <span className="fs-ft__score">
            {fb.home}
            <i>-</i>
            {fb.away}
          </span>
          <span className="fs-ft__team fs-ft__team--away" style={teamStyle(away)}>
            <b>{away?.name ?? 'Away'}</b>
            <Badge team={away} size="sm" />
          </span>
        </div>
        {lines('HOME') || lines('AWAY') || shootout ? (
          <div className="fs-ft__scorers">
            <span>{lines('HOME')}</span>
            <em>{shootout ? `Pens ${fb.shootout.HOME.scored}-${fb.shootout.AWAY.scored}` : ''}</em>
            <span>{lines('AWAY')}</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Goal, card and substitution captions: a lower-third in the team's colours. */
export function FootballBurstView({ snap, burst }: { snap: Snap; burst: FootballBurst }) {
  if (burst.label === 'HT' || burst.label === 'FT')
    return <PeriodStrip snap={snap} burst={burst} />;
  const fb = footballOf(snap)!;
  const team = teamBySide(snap, burst.side);
  const scoring = isScoring(burst.label);
  // The snapshot can lag the goal by a moment: count it in until it arrives.
  const counted =
    burst.sequence === undefined || fb.timeline.some((entry) => entry.sequence >= burst.sequence!);
  const bump = scoring && !counted && !burst.manual;
  const homeScore = fb.home + (bump && burst.side === 'HOME' ? 1 : 0);
  const awayScore = fb.away + (bump && burst.side === 'AWAY' ? 1 : 0);
  // Once the snapshot has the event, use its recorded minute (the scorer's clock).
  const recorded = fb.timeline.find((entry) => entry.sequence === burst.sequence);
  const minute = recorded ? minuteText(fb, recorded.minute, recorded.phase) : burst.minute;
  const assist = scoring ? str(recorded?.payload?.assistPlayerId) : undefined;
  const home = teamBySide(snap, 'HOME');
  const away = teamBySide(snap, 'AWAY');
  const sub = burst.label === 'SUB';
  const shown = findPlayer(snap, sub ? burst.relatedPlayerId : burst.playerId);
  // An own goal counts for the other side, but the caption belongs to the player's own team.
  const shownTeam = burst.label === 'OWN_GOAL' ? teamOfPlayer(snap, burst.playerId) : team;

  const detail = sub
    ? null
    : [
        minute,
        burst.label === 'PENALTY'
          ? 'Penalty'
          : burst.label === 'OWN_GOAL'
            ? 'Own goal'
            : burst.label === 'MISS'
              ? 'Penalty missed'
              : burst.detail,
        assist ? `Assist ${name(snap, assist)}` : '',
      ]
        .filter(Boolean)
        .join('  ·  ');

  return (
    <section
      className={`fs-lt fs-lt--${burst.label.toLowerCase()}`}
      style={
        {
          ...teamStyle(shownTeam ?? team ?? home),
          '--dur': `${footballBurstMs(burst.label)}ms`,
        } as React.CSSProperties
      }
      key={burst.id}
    >
      <div className="fs-lt__tag">
        <span>
          {scoring ? <Ball /> : null}
          {burst.label === 'YELLOW' || burst.label === 'RED' ? (
            <CardChip red={burst.label === 'RED'} />
          ) : null}
          {sub ? <i className="fx-sub" aria-hidden /> : null}
          {burstWords[burst.label]}
        </span>
      </div>
      <div className="fs-lt__body">
        <Photo player={shown} team={shownTeam} />
        <div className="fs-lt__copy">
          <small>
            <Badge team={shownTeam} size="sm" />
            {shownTeam?.name ?? ''}
          </small>
          <strong>
            {sub ? <i className="fs-io fs-io--in">In</i> : null}
            {shown?.shirtNumber ? <em>{shown.shirtNumber}</em> : null}
            {shown?.name ?? team?.name ?? ''}
          </strong>
          {sub ? (
            <span>
              <i className="fs-io fs-io--out">Out</i>
              {name(snap, burst.playerId)}
              {minute ? <em className="fs-lt__min">{minute}</em> : null}
            </span>
          ) : (
            <span>{detail}</span>
          )}
        </div>
        {scoring ? (
          <div className="fs-lt__score">
            <b>{teamCode(home, 'HOME')}</b>
            <strong>{`${homeScore} - ${awayScore}`}</strong>
            <b>{teamCode(away, 'AWAY')}</b>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ routing */

export function FootballGraphic({
  kind,
  snap,
  now,
}: {
  kind: OverlayKind;
  snap: Snap;
  now: number;
}) {
  switch (kind) {
    case 'scorebar':
      return <FootballScorebar snap={snap} now={now} />;
    case 'batters':
      return <FbGoals snap={snap} />;
    case 'bowler':
      return <FbCards snap={snap} />;
    case 'last-over':
      return <FbTimeline snap={snap} />;
    case 'partnership':
    case 'chase':
      return <FbStats snap={snap} />;
    case 'equation':
    case 'toss':
      return <FbStatus snap={snap} now={now} />;
    case 'full-scorecard':
      return <FbSummary snap={snap} />;
    case 'playing-xi':
      return <FbLineups snap={snap} />;
    case 'points-table':
      return <FbTable snap={snap} />;
    case 'match-intro':
      return <MatchIntro snap={snap} />;
    case 'player-card':
      return <FbPlayerCard snap={snap} />;
    case 'match-result':
      return <FbResult snap={snap} />;
    case 'lower-third':
      return <LowerThird snap={snap} />;
    case 'sponsor':
      return <SponsorPanel snap={snap} />;
    default:
      return null;
  }
}
