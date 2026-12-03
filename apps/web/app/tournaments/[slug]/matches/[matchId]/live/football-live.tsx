'use client';

import { PublicTournamentShell } from '@playsync/ui';
import { useEffect, useState } from 'react';

type FSide = 'HOME' | 'AWAY';
type TeamStats = {
  shots: number;
  shotsOnTarget: number;
  corners: number;
  fouls: number;
  offsides: number;
  saves: number;
  yellowCards: number;
  redCards: number;
};
type TimelineItem = {
  sequence: number;
  type: string;
  side?: FSide;
  playerId?: string;
  relatedPlayerId?: string;
  minute: number;
  phase?: string;
  payload?: Record<string, unknown>;
};
export type FootballLiveData = {
  match: {
    code: string;
    name?: string | null;
    status: string;
    tournament: { name: string };
    participants?: Array<{
      side: 'HOME' | 'AWAY';
      teamId: string;
      team: { name: string; shortName?: string | null; primaryColor?: string | null };
    }>;
  };
  roster?: Array<{
    teamId: string;
    shirtNumber?: number | string | null;
    jerseyNumber?: number | null;
    player: { id: string; displayName: string; footballPosition?: string | null };
  }>;
  snapshot: {
    createdAt?: string;
    state: {
      status?: 'CREATED' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED';
      phase?: string;
      score?: Record<FSide, number>;
      clockSeconds?: number;
      clockRunning?: boolean;
      clockSegments?: Array<{
        phase: string;
        startedAt: string;
        startSecond: number;
        stoppedAt?: string;
      }>;
      addedTime?: Record<string, number>;
      halfMinutes?: number;
      extraTimeMinutes?: number;
      playersPerSide?: number;
      stats?: Record<FSide, TeamStats>;
      lineups?: Partial<
        Record<
          FSide,
          { starters: string[]; substitutes: string[]; goalkeeperId?: string; captainId?: string }
        >
      >;
      timeline?: TimelineItem[];
      shootout?: Record<FSide, { scored: number; attempts: number }>;
      result?: { winner?: FSide; draw?: boolean; decidedBy?: string };
    };
  } | null;
};

type Tab = 'live' | 'lineups' | 'stats';

const phaseWords: Record<string, string> = {
  PRE_MATCH: 'Pre-match',
  FIRST_HALF: '1st half',
  HALF_TIME: 'Half-time',
  SECOND_HALF: '2nd half',
  FULL_TIME: 'Full-time',
  EXTRA_TIME_FIRST: 'Extra time · 1st half',
  EXTRA_TIME_BREAK: 'Extra time break',
  EXTRA_TIME_SECOND: 'Extra time · 2nd half',
  SHOOTOUT: 'Penalty shootout',
  COMPLETED: 'Full-time',
  ABANDONED: 'Abandoned',
};
const RUNNING = new Set(['FIRST_HALF', 'SECOND_HALF', 'EXTRA_TIME_FIRST', 'EXTRA_TIME_SECOND']);
const GOALS = new Set(['RECORD_GOAL', 'RECORD_PENALTY_GOAL', 'RECORD_OWN_GOAL']);
const SHOWN = new Set([
  ...GOALS,
  'RECORD_MISSED_PENALTY',
  'GIVE_YELLOW_CARD',
  'GIVE_SECOND_YELLOW',
  'GIVE_RED_CARD',
  'SUBSTITUTE_PLAYER',
  'RECORD_SHOOTOUT_ATTEMPT',
]);

function Icon({ type }: { type: string }) {
  if (GOALS.has(type))
    return (
      <span className="fl-icon" aria-label="Goal">
        ⚽
      </span>
    );
  if (type === 'GIVE_YELLOW_CARD') return <span className="fl-card" aria-label="Yellow card" />;
  if (type === 'GIVE_RED_CARD' || type === 'GIVE_SECOND_YELLOW')
    return <span className="fl-card fl-card--red" aria-label="Red card" />;
  if (type === 'SUBSTITUTE_PLAYER')
    return (
      <span className="fl-icon fl-icon--sub" aria-label="Substitution">
        ⇄
      </span>
    );
  if (type === 'RECORD_MISSED_PENALTY')
    return (
      <span className="fl-icon fl-icon--miss" aria-label="Penalty missed">
        ✕
      </span>
    );
  return <span className="fl-icon">•</span>;
}

export function FootballLive({
  data,
  connected,
  links,
}: {
  data: FootballLiveData;
  connected: boolean;
  links: Array<{ label: string; href: string }>;
}) {
  const state = data.snapshot?.state;
  const status = state?.status ?? 'CREATED';
  const phase = state?.phase ?? 'PRE_MATCH';
  const score = state?.score ?? { HOME: 0, AWAY: 0 };
  const timeline = state?.timeline ?? [];
  const [tab, setTab] = useState<Tab>('live');

  // Tick the match clock between updates while the referee's watch runs.
  const [now, setNow] = useState(() => Date.now());
  const running = Boolean(state?.clockRunning) && RUNNING.has(phase);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  const segment = state?.clockSegments?.at(-1);
  const seconds = Math.max(
    0,
    Math.floor(
      running && segment && !segment.stoppedAt
        ? segment.startSecond + (now - Date.parse(segment.startedAt)) / 1000
        : (state?.clockSeconds ?? 0),
    ),
  );
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const added = state?.addedTime?.[phase] ?? 0;

  const half = state?.halfMinutes ?? 45;
  const et = state?.extraTimeMinutes ?? 15;
  const limitOf = (p?: string) =>
    p === 'FIRST_HALF'
      ? half
      : p === 'SECOND_HALF'
        ? half * 2
        : p === 'EXTRA_TIME_FIRST'
          ? half * 2 + et
          : p === 'EXTRA_TIME_SECOND'
            ? half * 2 + et * 2
            : undefined;
  const minute = (item: TimelineItem) => {
    const limit = limitOf(item.phase);
    return limit && item.minute > limit ? `${limit}+${item.minute - limit}'` : `${item.minute}'`;
  };

  const rosterOf = (id?: string) => data.roster?.find((entry) => entry.player.id === id);
  const name = (id?: string) => rosterOf(id)?.player.displayName ?? '—';
  const number = (id?: string) => {
    const entry = rosterOf(id);
    return entry?.jerseyNumber ?? entry?.shirtNumber ?? '';
  };
  const team = (side: FSide) => data.match.participants?.find((entry) => entry.side === side)?.team;
  const teamName = (side: FSide) => team(side)?.name ?? (side === 'HOME' ? 'Home' : 'Away');
  const teamShort = (side: FSide) => team(side)?.shortName || teamName(side);

  const shootout =
    state?.shootout && state.shootout.HOME.attempts + state.shootout.AWAY.attempts > 0
      ? state.shootout
      : undefined;
  const result = state?.result;
  const headline =
    status === 'ABANDONED'
      ? 'Match abandoned'
      : result
        ? result.draw
          ? 'Match drawn'
          : `${teamName(result.winner ?? 'HOME')} won${
              result.decidedBy === 'PENALTIES' && shootout
                ? ` ${Math.max(shootout.HOME.scored, shootout.AWAY.scored)}-${Math.min(shootout.HOME.scored, shootout.AWAY.scored)} on penalties`
                : result.decidedBy === 'EXTRA_TIME'
                  ? ' after extra time'
                  : ''
            }`
        : status === 'CREATED'
          ? 'Kick-off coming up'
          : '';

  const live = status === 'LIVE' || status === 'PAUSED';
  const scorers = (side: FSide) => {
    const map = new Map<string, string[]>();
    for (const goal of timeline.filter((item) => GOALS.has(item.type) && item.side === side)) {
      const tag =
        goal.type === 'RECORD_OWN_GOAL'
          ? ' (OG)'
          : goal.type === 'RECORD_PENALTY_GOAL'
            ? ' (P)'
            : '';
      const key = goal.playerId ?? '?';
      map.set(key, [...(map.get(key) ?? []), `${minute(goal)}${tag}`]);
    }
    return [...map.entries()];
  };
  const reds = (side: FSide) =>
    timeline.filter(
      (item) =>
        item.side === side && (item.type === 'GIVE_RED_CARD' || item.type === 'GIVE_SECOND_YELLOW'),
    ).length;

  const describe = (item: TimelineItem) => {
    const assist = item.payload?.assistPlayerId;
    switch (item.type) {
      case 'RECORD_GOAL':
        return {
          title: `Goal! ${name(item.playerId)}`,
          detail: typeof assist === 'string' ? `Assist: ${name(assist)}` : 'Open play',
        };
      case 'RECORD_PENALTY_GOAL':
        return { title: `Goal! ${name(item.playerId)}`, detail: 'Penalty' };
      case 'RECORD_OWN_GOAL':
        return {
          title: `Own goal · ${name(item.playerId)}`,
          detail: `For ${teamName(item.side ?? 'HOME')}`,
        };
      case 'RECORD_MISSED_PENALTY':
        return { title: `Penalty missed · ${name(item.playerId)}`, detail: '' };
      case 'GIVE_YELLOW_CARD':
        return { title: `Yellow card · ${name(item.playerId)}`, detail: '' };
      case 'GIVE_SECOND_YELLOW':
        return { title: `Sent off · ${name(item.playerId)}`, detail: 'Second yellow card' };
      case 'GIVE_RED_CARD':
        return { title: `Red card · ${name(item.playerId)}`, detail: 'Sent off' };
      case 'SUBSTITUTE_PLAYER':
        return {
          title: `${name(item.relatedPlayerId)} comes on`,
          detail: `Replaces ${name(item.playerId)}`,
        };
      case 'RECORD_SHOOTOUT_ATTEMPT':
        return {
          title: `${item.payload?.scored ? 'Scored' : 'Missed'} · ${name(item.playerId)}`,
          detail: 'Penalty shootout',
        };
      default:
        return { title: item.type.replaceAll('_', ' ').toLowerCase(), detail: '' };
    }
  };

  // Scoreline after each goal, for the timeline.
  const running_score = new Map<number, string>();
  {
    const tally = { HOME: 0, AWAY: 0 };
    for (const item of timeline) {
      if (GOALS.has(item.type) && item.side) {
        tally[item.side]++;
        running_score.set(item.sequence, `${tally.HOME}-${tally.AWAY}`);
      }
    }
  }
  const moments = timeline.filter((item) => SHOWN.has(item.type)).reverse();

  const statRows: Array<[keyof TeamStats | 'goals', string]> = [
    ['goals', 'Goals'],
    ['shots', 'Shots'],
    ['shotsOnTarget', 'Shots on target'],
    ['corners', 'Corners'],
    ['fouls', 'Fouls'],
    ['offsides', 'Offsides'],
    ['saves', 'Saves'],
    ['yellowCards', 'Yellow cards'],
    ['redCards', 'Red cards'],
  ];
  const statValue = (side: FSide, key: keyof TeamStats | 'goals') =>
    key === 'goals' ? score[side] : (state?.stats?.[side]?.[key] ?? 0);
  const statsList = (keys = statRows) => (
    <div className="fl-stats">
      {keys.map(([key, label]) => {
        const a = statValue('HOME', key);
        const b = statValue('AWAY', key);
        const total = a + b || 1;
        return (
          <div className="fl-stat" key={key}>
            <b>{a}</b>
            <div>
              <small>{label}</small>
              <span className="fl-stat__bar">
                <i
                  style={{
                    width: `${(a / total) * 100}%`,
                    background: team('HOME')?.primaryColor || undefined,
                  }}
                />
                <i
                  style={{
                    width: `${(b / total) * 100}%`,
                    background: team('AWAY')?.primaryColor || undefined,
                  }}
                />
              </span>
            </div>
            <b>{b}</b>
          </div>
        );
      })}
    </div>
  );

  const timelineList = (items: TimelineItem[]) =>
    items.length ? (
      <ol className="fl-timeline">
        {items.map((item) => {
          const words = describe(item);
          return (
            <li
              key={item.sequence}
              className={`${item.side === 'AWAY' ? 'is-away' : 'is-home'}${GOALS.has(item.type) ? ' is-goal' : ''}`}
            >
              <span className="fl-timeline__min">{minute(item)}</span>
              <Icon type={item.type} />
              <span className="fl-timeline__text">
                <strong>{words.title}</strong>
                <small>
                  {[item.side ? teamShort(item.side) : '', words.detail]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              {running_score.has(item.sequence) ? (
                <span className="fl-timeline__score">{running_score.get(item.sequence)}</span>
              ) : null}
            </li>
          );
        })}
      </ol>
    ) : (
      <p className="lv-muted">Goals, cards and substitutions appear here as they happen.</p>
    );

  const lineup = (side: FSide) => {
    const sheet = state?.lineups?.[side];
    if (!sheet)
      return <p className="lv-muted">The line-up appears once the team sheet is confirmed.</p>;
    const subs = timeline.filter((item) => item.type === 'SUBSTITUTE_PLAYER' && item.side === side);
    // Players who came on are listed with the substitutes, marked with the minute.
    const cameOn = new Map(subs.map((item) => [item.relatedPlayerId ?? '', item]));
    // The starting line-up: who is on now (minus those who came on) plus who went off.
    const starting = [
      ...new Set([
        ...sheet.starters.filter((id) => !cameOn.has(id)),
        ...subs.map((item) => item.playerId ?? '').filter((id) => id && !cameOn.has(id)),
      ]),
    ];
    const sorted = starting.sort((a, b) =>
      a === sheet.goalkeeperId
        ? -1
        : b === sheet.goalkeeperId
          ? 1
          : Number(number(a) || 99) - Number(number(b) || 99),
    );
    const cardsFor = (id: string) =>
      timeline.filter(
        (item) =>
          item.playerId === id &&
          ['GIVE_YELLOW_CARD', 'GIVE_SECOND_YELLOW', 'GIVE_RED_CARD'].includes(item.type),
      );
    const goalsFor = (id: string) =>
      timeline.filter(
        (item) =>
          item.playerId === id &&
          (item.type === 'RECORD_GOAL' || item.type === 'RECORD_PENALTY_GOAL'),
      ).length;
    const subbedOff = (id: string) =>
      timeline.find((item) => item.type === 'SUBSTITUTE_PLAYER' && item.playerId === id);
    const row = (id: string) => {
      const off = subbedOff(id);
      return (
        <li key={id}>
          <span className="fl-num">{number(id)}</span>
          <span className="fl-player">
            {name(id)}
            {id === sheet.goalkeeperId ? <em>GK</em> : null}
            {id === sheet.captainId ? <em>C</em> : null}
          </span>
          <span className="fl-marks">
            {Array.from({ length: goalsFor(id) }, (_, i) => (
              <span key={`g${i}`} aria-label="Goal">
                ⚽
              </span>
            ))}
            {cardsFor(id).map((card) => (
              <span
                key={card.sequence}
                className={card.type === 'GIVE_YELLOW_CARD' ? 'fl-card' : 'fl-card fl-card--red'}
              />
            ))}
            {off ? <small className="fl-off">↓ {minute(off)}</small> : null}
          </span>
        </li>
      );
    };
    const bench = [...new Set([...cameOn.keys(), ...sheet.substitutes])].filter(Boolean);
    return (
      <>
        <ol className="fl-lineup">{sorted.map(row)}</ol>
        {bench.length ? (
          <>
            <h3 className="fl-subhead">Substitutes</h3>
            <ol className="fl-lineup fl-lineup--bench">
              {bench.map((id) => {
                const on = cameOn.get(id);
                return (
                  <li key={id}>
                    <span className="fl-num">{number(id)}</span>
                    <span className="fl-player">{name(id)}</span>
                    <span className="fl-marks">
                      {on ? <small className="fl-on">↑ {minute(on)}</small> : null}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        ) : null}
      </>
    );
  };

  const teamBlock = (side: FSide) => (
    <div className={`fl-hero__team${side === 'AWAY' ? ' fl-hero__team--away' : ''}`}>
      <span
        className="lv-team__badge fl-hero__badge"
        style={{ background: team(side)?.primaryColor || undefined }}
        aria-hidden="true"
      >
        {teamShort(side).slice(0, 3).toUpperCase()}
      </span>
      <strong>
        {teamName(side)}
        {reds(side)
          ? Array.from({ length: reds(side) }, (_, i) => (
              <span key={i} className="fl-card fl-card--red" aria-label="Red card" />
            ))
          : null}
      </strong>
      <ul className="fl-hero__scorers">
        {scorers(side).map(([id, minutes]) => (
          <li key={id}>
            {name(id)} <span>{minutes.join(', ')}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <PublicTournamentShell
      tournament={data.match.tournament.name}
      status={data.match.status}
      links={links}
    >
      <div className="tournament-content lv">
        <section className="lv-hero fl-hero" aria-label="Match score">
          <div className="lv-hero__meta">
            <span>
              {data.match.code}
              {data.match.name ? ` · ${data.match.name}` : ''}
              {state?.playersPerSide && state.playersPerSide !== 11
                ? ` · ${state.playersPerSide}-a-side`
                : ''}
              {` · ${half}' halves`}
            </span>
            {running ? (
              <span className="lv-pill lv-pill--live">Live</span>
            ) : status === 'COMPLETED' ? (
              <span className="lv-pill">Full-time</span>
            ) : live ? (
              <span className="lv-pill lv-pill--break">{phaseWords[phase] ?? 'Break'}</span>
            ) : (
              <span className="lv-pill">Upcoming</span>
            )}
          </div>
          <div className="fl-hero__board">
            {teamBlock('HOME')}
            <div className="fl-hero__score">
              <strong>
                {score.HOME}
                <span>-</span>
                {score.AWAY}
              </strong>
              {shootout ? (
                <small className="fl-hero__pens">
                  Pens {shootout.HOME.scored}-{shootout.AWAY.scored}
                </small>
              ) : null}
              {running ? (
                <span className="fl-hero__clock">
                  <i aria-hidden="true" />
                  {clock}
                  {added ? <em>+{added}</em> : null}
                </span>
              ) : (
                <span className="fl-hero__phase">{phaseWords[phase] ?? phase}</span>
              )}
            </div>
            {teamBlock('AWAY')}
          </div>
          {headline ? <p className="lv-hero__headline">{headline}</p> : null}
        </section>

        <nav className="lv-tabs" aria-label="Match sections">
          {(
            [
              ['live', 'Live'],
              ['lineups', 'Line-ups'],
              ['stats', 'Stats'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-current={tab === value ? 'page' : undefined}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </nav>

        {tab === 'live' ? (
          <div className="lv-stack">
            <section className="lv-card">
              <header className="lv-card__header">
                <h2>Key moments</h2>
              </header>
              {timelineList(moments)}
            </section>
            <section className="lv-card">
              <header className="lv-card__header">
                <h2>Match stats</h2>
                <button type="button" className="lv-link" onClick={() => setTab('stats')}>
                  All stats →
                </button>
              </header>
              {statsList(statRows.slice(0, 4))}
            </section>
          </div>
        ) : tab === 'lineups' ? (
          <div className="fl-lineups">
            {(['HOME', 'AWAY'] as const).map((side) => (
              <section className="lv-card" key={side}>
                <header className="lv-card__header">
                  <h2>{teamName(side)}</h2>
                  <span>
                    {state?.playersPerSide && state.playersPerSide !== 11
                      ? `Starting ${state.playersPerSide}`
                      : 'Starting XI'}
                  </span>
                </header>
                {lineup(side)}
              </section>
            ))}
          </div>
        ) : (
          <section className="lv-card">
            <header className="lv-card__header">
              <h2>Team stats</h2>
              <span>
                {teamShort('HOME')} v {teamShort('AWAY')}
              </span>
            </header>
            {statsList()}
          </section>
        )}

        <p className="lv-connection">
          <span className={connected ? 'is-on' : ''} />
          {connected ? 'Updating live' : 'Refreshing every 15 seconds'}
        </p>
      </div>
    </PublicTournamentShell>
  );
}
