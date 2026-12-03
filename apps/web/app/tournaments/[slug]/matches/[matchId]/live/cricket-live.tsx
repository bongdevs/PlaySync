'use client';

import { PublicTournamentShell } from '@playsync/ui';
import { useEffect, useMemo, useState } from 'react';

type Side = 'A' | 'B';
type BatterLine = { runs: number; balls: number; fours: number; sixes: number; out: boolean };
type BowlerLine = { runs: number; wickets: number; legalBalls: number; maidens: number };
type Extras = { wides: number; noBalls: number; byes: number; legByes: number; penalty: number };
type InningsSummary = {
  batting: Side;
  score: number;
  wickets: number;
  overs: string;
  legalBalls?: number;
  ended: boolean;
  striker?: string;
  nonStriker?: string;
  batters?: Record<string, BatterLine>;
  bowlers?: Record<string, BowlerLine>;
  extras?: Extras;
  fallOfWickets?: Array<{ wicket: number; score: number; batter: string; ball: number }>;
};
type CommentaryEntry = {
  sequence: number;
  innings: number;
  over: string;
  batter?: string;
  bowler?: string;
  runs: number;
  label: string;
  wicket?: string;
  fielder?: string;
  outBatter?: string;
};
export type CricketLiveData = {
  match: {
    code: string;
    name?: string | null;
    status: string;
    tournament: { name: string };
    participants?: Array<{
      side: 'HOME' | 'AWAY';
      teamId: string;
      team: { name: string; shortName?: string; primaryColor?: string };
    }>;
  };
  roster?: Array<{ teamId: string; player: { id: string; displayName: string } }>;
  commentary?: CommentaryEntry[];
  snapshot: {
    state: {
      status?: 'CREATED' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
      battingSide?: Side;
      inningsNumber?: number;
      inningsEnded?: boolean;
      maxOvers?: number;
      ballsPerOver?: number;
      toss?: { winner: Side; decision: 'BAT' | 'BOWL' };
      innings?: InningsSummary[];
      batters?: Record<string, BatterLine>;
      bowlers?: Record<string, BowlerLine>;
      score?: number | Record<string, number>;
      wickets?: number;
      overs?: string;
      legalBalls?: number;
      runRate?: number;
      target?: number;
      requiredRunRate?: number;
      lastOver?: string[];
      partnership?: { runs: number; balls: number };
      striker?: string;
      nonStriker?: string;
      currentBowler?: string;
      playerOfMatch?: string;
      result?: {
        winner?: string;
        tie?: boolean;
        noResult?: boolean;
        margin?: string;
      };
    };
  } | null;
};
type Tab = 'live' | 'scorecard' | 'commentary';

const strikeRate = (runs: number, balls: number) =>
  balls ? ((runs * 100) / balls).toFixed(1) : '—';

/** Same short labels the scorer uses: 4, 6, •, 1WD, 2NB, 1LB, W. */
function ballLabel(entry: CommentaryEntry) {
  if (entry.wicket) return 'W';
  if (entry.label.includes('wide')) return `${entry.runs}wd`;
  if (entry.label.includes('no ball')) return `${entry.runs}nb`;
  if (entry.label.includes('leg bye')) return `${entry.runs}lb`;
  if (entry.label.includes('bye')) return `${entry.runs}b`;
  return entry.runs ? String(entry.runs) : '•';
}
function chipTone(label: string) {
  if (label === 'W' || (/W$/.test(label) && !label.endsWith('WD'))) return 'wicket';
  if (/wd|nb|WD|NB/.test(label)) return 'extra';
  if (/b$|lb$|B$|LB$/.test(label)) return 'extra';
  if (label === '4') return 'four';
  if (label === '6') return 'six';
  if (label === '0' || label === '•') return 'dot';
  return 'run';
}
function Chip({ label }: { label: string }) {
  const text = label === '0' ? '•' : label.replace(/^0W$/, 'W');
  return <span className={`lv-ball lv-ball--${chipTone(label)}`}>{text}</span>;
}

export function CricketLive({
  data,
  connected,
  links,
}: {
  data: CricketLiveData;
  connected: boolean;
  links: Array<{ label: string; href: string }>;
}) {
  const state = data.snapshot?.state;
  const per = state?.ballsPerOver ?? 6;
  const innings = state?.innings ?? [];
  const commentary = useMemo(() => data.commentary ?? [], [data.commentary]);
  // A finished match opens on the scorecard; a live one on the live view.
  const [tab, setTab] = useState<Tab>(state?.status === 'COMPLETED' ? 'scorecard' : 'live');
  const [inningsTab, setInningsTab] = useState<number | null>(null);
  useEffect(() => setInningsTab(null), [innings.length]);
  const shownInnings = Math.min(inningsTab ?? innings.length, Math.max(1, innings.length));

  const name = (playerId?: string) =>
    (playerId && data.roster?.find((entry) => entry.player.id === playerId)?.player.displayName) ||
    '—';
  const team = (side?: Side) =>
    data.match.participants?.find((entry) => entry.side === (side === 'B' ? 'AWAY' : 'HOME'))?.team;
  const teamName = (side?: Side) => team(side)?.name ?? (side === 'B' ? 'Away' : 'Home');
  const teamShort = (side?: Side) => team(side)?.shortName || teamName(side);
  const oversOf = (balls: number) => `${Math.floor(balls / per)}.${balls % per}`;

  const status = state?.status ?? 'CREATED';
  const live = status === 'LIVE';
  const current = innings.at(-1);
  const inningsLive = live && current && !current.ended;
  const score = typeof state?.score === 'number' ? state.score : (current?.score ?? 0);
  const ballsLeft =
    state?.maxOvers !== undefined
      ? state.maxOvers * per - (state.legalBalls ?? current?.legalBalls ?? 0)
      : undefined;
  const result = state?.result;
  const resultText = result
    ? result.tie
      ? 'Match tied'
      : result.noResult
        ? 'No result'
        : result.winner
          ? `${teamName(result.winner === 'B' || result.winner === 'AWAY' ? 'B' : 'A')} won${result.margin ? ` by ${result.margin}` : ''}`
          : ''
    : '';
  const headline =
    status === 'ABANDONED'
      ? 'Match abandoned'
      : resultText
        ? resultText
        : state?.target && inningsLive && current
          ? `${teamShort(current.batting)} need ${Math.max(0, state.target - score)} run${state.target - score === 1 ? '' : 's'}${ballsLeft !== undefined ? ` from ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'}` : ''}`
          : live && current?.ended && innings.length === 1
            ? `Innings break · ${teamShort(current.batting === 'A' ? 'B' : 'A')} need ${current.score + 1} to win`
            : live && current?.ended
              ? 'Both innings complete · awaiting the official result'
              : state?.toss
                ? `${teamName(state.toss.winner)} won the toss and chose to ${state.toss.decision === 'BAT' ? 'bat' : 'bowl'}`
                : status === 'CREATED'
                  ? 'Match has not started yet'
                  : '';

  // Player of the match with their combined figures across both innings.
  const potmId = state?.playerOfMatch;
  const potm = potmId
    ? (() => {
        let runs = 0;
        let balls = 0;
        let wickets = 0;
        let conceded = 0;
        let bowled = false;
        let batted = false;
        for (const entry of innings) {
          const batter = entry.batters?.[potmId];
          if (batter) {
            batted = true;
            runs += batter.runs;
            balls += batter.balls;
          }
          const bowler = entry.bowlers?.[potmId];
          if (bowler) {
            bowled = true;
            wickets += bowler.wickets;
            conceded += bowler.runs;
          }
        }
        const teamId = data.roster?.find((entry) => entry.player.id === potmId)?.teamId;
        const side = data.match.participants?.find((entry) => entry.teamId === teamId)?.side;
        return {
          name: name(potmId),
          team: side ? teamShort(side === 'AWAY' ? 'B' : 'A') : '',
          figures: [batted ? `${runs} (${balls})` : '', bowled ? `${wickets}/${conceded}` : '']
            .filter(Boolean)
            .join(' · '),
        };
      })()
    : null;

  // Scorecard-style dismissal text from the commentary.
  const dismissals = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of commentary) {
      if (!entry.wicket) continue;
      const outId = entry.outBatter ?? entry.batter;
      if (!outId) continue;
      const bowler = name(entry.bowler);
      const fielder = entry.fielder ? name(entry.fielder) : '';
      const text =
        entry.wicket === 'BOWLED'
          ? `b ${bowler}`
          : entry.wicket === 'CAUGHT'
            ? entry.fielder && entry.fielder === entry.bowler
              ? `c & b ${bowler}`
              : fielder
                ? `c ${fielder} b ${bowler}`
                : `caught b ${bowler}`
            : entry.wicket === 'LBW'
              ? `lbw b ${bowler}`
              : entry.wicket === 'STUMPED'
                ? fielder
                  ? `st ${fielder} b ${bowler}`
                  : `stumped b ${bowler}`
                : entry.wicket === 'RUN_OUT'
                  ? fielder
                    ? `run out (${fielder})`
                    : 'run out'
                  : entry.wicket === 'HIT_WICKET'
                    ? `hit wicket b ${bowler}`
                    : entry.wicket.replaceAll('_', ' ').toLowerCase();
      map.set(`${entry.innings}:${outId}`, text);
    }
    return map;
  }, [commentary, data.roster]);

  const overs = useMemo(() => {
    const groups: Array<{
      key: string;
      innings: number;
      over: number;
      runs: number;
      items: CommentaryEntry[];
    }> = [];
    for (const entry of commentary) {
      const over = Number(entry.over.split('.')[0]) + 1;
      const key = `${entry.innings}-${over}`;
      let group = groups.find((candidate) => candidate.key === key);
      if (!group) {
        group = { key, innings: entry.innings, over, runs: 0, items: [] };
        groups.push(group);
      }
      group.runs += entry.runs;
      group.items.push(entry);
    }
    return groups;
  }, [commentary]);

  const inningsSwitcher = innings.length ? (
    <div className="lv-innings-tabs" role="tablist" aria-label="Innings">
      {[0, 1].map((index) => {
        const entry = innings[index];
        return (
          <button
            key={index}
            type="button"
            role="tab"
            aria-selected={shownInnings === index + 1}
            disabled={!entry}
            onClick={() => setInningsTab(index + 1)}
          >
            <span>
              {entry ? teamName(entry.batting) : index === 0 ? '1st innings' : '2nd innings'}
            </span>
            <small>
              {entry
                ? `${entry.score}/${entry.wickets} (${entry.overs} ov)${!entry.ended && live ? ' · live' : ''}`
                : 'Yet to bat'}
            </small>
          </button>
        );
      })}
    </div>
  ) : null;

  const teamRow = (side: Side) => {
    const entry = innings.find((candidate) => candidate.batting === side);
    const batting = inningsLive && current?.batting === side;
    const winner =
      state?.result?.winner !== undefined &&
      (state.result.winner === side || state.result.winner === (side === 'A' ? 'HOME' : 'AWAY'));
    return (
      <div className={`lv-team${batting ? ' is-batting' : ''}${winner ? ' is-winner' : ''}`}>
        <span
          className="lv-team__badge"
          style={{ background: team(side)?.primaryColor || undefined }}
          aria-hidden="true"
        >
          {teamShort(side).slice(0, 3).toUpperCase()}
        </span>
        <span className="lv-team__name">
          {teamName(side)}
          {batting ? <em>batting</em> : null}
          {winner ? (
            <span className="lv-team__trophy" aria-label="Winner">
              🏆
            </span>
          ) : null}
        </span>
        <span className="lv-team__score">
          {entry ? (
            <>
              <strong>
                {entry.score}/{entry.wickets}
              </strong>
              <small>({entry.overs} ov)</small>
            </>
          ) : (
            <small>Yet to bat</small>
          )}
        </span>
      </div>
    );
  };

  const nowPlaying =
    inningsLive && current ? (
      <section className="lv-card">
        <header className="lv-card__header">
          <h2>At the crease</h2>
          {state?.partnership ? (
            <span>
              Partnership {state.partnership.runs} ({state.partnership.balls})
            </span>
          ) : null}
        </header>
        <table className="lv-table">
          <thead>
            <tr>
              <th>Batter</th>
              <th>R</th>
              <th>B</th>
              <th>4s</th>
              <th>6s</th>
              <th>SR</th>
            </tr>
          </thead>
          <tbody>
            {[state?.striker, state?.nonStriker].map((id, index) => {
              const line = id ? state?.batters?.[id] : undefined;
              return (
                <tr key={id ?? index} className={index === 0 && id ? 'is-striker' : ''}>
                  <th scope="row">
                    {id ? name(id) : 'New batter'}
                    {index === 0 && id ? <span className="lv-strike"> ★</span> : null}
                  </th>
                  <td>
                    <b>{line?.runs ?? 0}</b>
                  </td>
                  <td>{line?.balls ?? 0}</td>
                  <td>{line?.fours ?? 0}</td>
                  <td>{line?.sixes ?? 0}</td>
                  <td>{line ? strikeRate(line.runs, line.balls) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {state?.currentBowler ? (
          <table className="lv-table">
            <thead>
              <tr>
                <th>Bowler</th>
                <th>O</th>
                <th>M</th>
                <th>R</th>
                <th>W</th>
                <th>Econ</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const line = state.bowlers?.[state.currentBowler];
                return (
                  <tr>
                    <th scope="row">{name(state.currentBowler)}</th>
                    <td>{oversOf(line?.legalBalls ?? 0)}</td>
                    <td>{line?.maidens ?? 0}</td>
                    <td>{line?.runs ?? 0}</td>
                    <td>
                      <b>{line?.wickets ?? 0}</b>
                    </td>
                    <td>
                      {line?.legalBalls ? ((line.runs * per) / line.legalBalls).toFixed(2) : '—'}
                    </td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        ) : null}
        <div className="lv-over">
          <span>This over</span>
          <div>
            {state?.lastOver?.length ? (
              state.lastOver.map((label, index) => <Chip key={index} label={label} />)
            ) : (
              <small>New over</small>
            )}
          </div>
        </div>
      </section>
    ) : null;

  const commentaryList = (entries: CommentaryEntry[]) => (
    <ol className="lv-commentary">
      {entries.map((entry) => (
        <li key={entry.sequence} className={entry.wicket ? 'is-wicket' : ''}>
          <span className="lv-commentary__over">{entry.over}</span>
          <Chip label={ballLabel(entry)} />
          <span className="lv-commentary__text">
            <strong>
              {name(entry.bowler)} to {name(entry.batter)}
            </strong>
            <span>
              {[
                entry.label,
                entry.wicket
                  ? `OUT! ${name(entry.outBatter ?? entry.batter)} ${dismissals.get(`${entry.innings}:${entry.outBatter ?? entry.batter}`) ?? ''}`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );

  const liveTab = (
    <div className="lv-stack">
      {nowPlaying}
      <section className="lv-card">
        <header className="lv-card__header">
          <h2>Latest balls</h2>
          {commentary.length ? (
            <button type="button" className="lv-link" onClick={() => setTab('commentary')}>
              Full commentary →
            </button>
          ) : null}
        </header>
        {commentary.length ? (
          commentaryList(commentary.slice(0, 8))
        ) : (
          <p className="lv-muted">Ball-by-ball updates appear here once play starts.</p>
        )}
      </section>
    </div>
  );

  const shown = innings[shownInnings - 1];
  const scorecardTab = shown ? (
    <div className="lv-stack">
      {inningsSwitcher}
      <section className="lv-card">
        <header className="lv-card__header">
          <h2>{teamName(shown.batting)} innings</h2>
          <span>
            {shown.score}/{shown.wickets} ({shown.overs} ov)
          </span>
        </header>
        <div className="lv-scorecard">
          <div>
            <table className="lv-table">
              <thead>
                <tr>
                  <th>Batter</th>
                  <th>R</th>
                  <th>B</th>
                  <th>4s</th>
                  <th>6s</th>
                  <th>SR</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(shown.batters ?? {}).map(([id, line]) => (
                  <tr key={id}>
                    <th scope="row">
                      {name(id)}
                      <small>
                        {line.out
                          ? (dismissals.get(`${shownInnings}:${id}`) ?? 'out')
                          : id === shown.striker || id === shown.nonStriker
                            ? shown.ended || !live
                              ? 'not out'
                              : 'batting'
                            : 'retired'}
                      </small>
                    </th>
                    <td>
                      <b>{line.runs}</b>
                    </td>
                    <td>{line.balls}</td>
                    <td>{line.fours}</td>
                    <td>{line.sixes}</td>
                    <td>{strikeRate(line.runs, line.balls)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.extras ? (
              <p className="lv-note">
                <b>Extras</b>{' '}
                {shown.extras.wides +
                  shown.extras.noBalls +
                  shown.extras.byes +
                  shown.extras.legByes +
                  shown.extras.penalty}{' '}
                (wd {shown.extras.wides}, nb {shown.extras.noBalls}, b {shown.extras.byes}, lb{' '}
                {shown.extras.legByes})
              </p>
            ) : null}
            <p className="lv-note lv-note--total">
              <b>Total</b> {shown.score}/{shown.wickets} ({shown.overs} ov)
            </p>
            {shown.fallOfWickets?.length ? (
              <p className="lv-note">
                <b>Fall of wickets</b>{' '}
                {shown.fallOfWickets
                  .map(
                    (fall) =>
                      `${fall.score}-${fall.wicket} (${name(fall.batter)}, ${oversOf(fall.ball)})`,
                  )
                  .join(' · ')}
              </p>
            ) : null}
          </div>
          <div>
            <table className="lv-table">
              <thead>
                <tr>
                  <th>Bowler</th>
                  <th>O</th>
                  <th>M</th>
                  <th>R</th>
                  <th>W</th>
                  <th>Econ</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(shown.bowlers ?? {}).map(([id, line]) => (
                  <tr key={id}>
                    <th scope="row">{name(id)}</th>
                    <td>{oversOf(line.legalBalls)}</td>
                    <td>{line.maidens}</td>
                    <td>{line.runs}</td>
                    <td>
                      <b>{line.wickets}</b>
                    </td>
                    <td>
                      {line.legalBalls ? ((line.runs * per) / line.legalBalls).toFixed(2) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  ) : (
    <p className="lv-muted">The scorecard appears once the first innings starts.</p>
  );

  const shownOvers = overs.filter((group) => group.innings === shownInnings);
  const commentaryTab = innings.length ? (
    <div className="lv-stack">
      {inningsSwitcher}
      {shownOvers.length ? (
        shownOvers.map((group) => (
          <section key={group.key} className="lv-card">
            <header className="lv-card__header">
              <h2>Over {group.over}</h2>
              <span>
                {group.runs} run{group.runs === 1 ? '' : 's'}
              </span>
            </header>
            {commentaryList(group.items)}
          </section>
        ))
      ) : (
        <p className="lv-muted">No balls bowled in this innings yet.</p>
      )}
    </div>
  ) : (
    <p className="lv-muted">Commentary appears once play starts.</p>
  );

  return (
    <PublicTournamentShell
      tournament={data.match.tournament.name}
      status={data.match.status}
      links={links}
    >
      <div className="tournament-content lv">
        <section className="lv-hero" aria-label="Match score">
          <div className="lv-hero__meta">
            <span>
              {data.match.code}
              {data.match.name ? ` · ${data.match.name}` : ''}
              {state?.maxOvers ? ` · ${state.maxOvers} overs` : ''}
            </span>
            {live && !current?.ended ? (
              <span className="lv-pill lv-pill--live">Live</span>
            ) : status === 'COMPLETED' ? (
              <span className="lv-pill">Result</span>
            ) : live ? (
              <span className="lv-pill lv-pill--break">Break</span>
            ) : (
              <span className="lv-pill">Upcoming</span>
            )}
          </div>
          <div className="lv-hero__teams">
            {teamRow('A')}
            {teamRow('B')}
          </div>
          {headline ? <p className="lv-hero__headline">{headline}</p> : null}
          {potm ? (
            <div className="lv-potm" aria-label="Player of the match">
              <span className="lv-potm__medal" aria-hidden="true">
                🏅
              </span>
              <div>
                <small>Player of the match</small>
                <strong>{potm.name}</strong>
              </div>
              {potm.team || potm.figures ? (
                <span className="lv-potm__figures">
                  {[potm.team, potm.figures].filter(Boolean).join(' · ')}
                </span>
              ) : null}
            </div>
          ) : null}
          {inningsLive ? (
            <dl className="lv-hero__stats">
              <div>
                <dt>CRR</dt>
                <dd>{state?.runRate?.toFixed(2) ?? '0.00'}</dd>
              </div>
              {state?.target ? (
                <div>
                  <dt>Target</dt>
                  <dd>{state.target}</dd>
                </div>
              ) : null}
              {state?.requiredRunRate !== undefined ? (
                <div>
                  <dt>RRR</dt>
                  <dd>{state.requiredRunRate.toFixed(2)}</dd>
                </div>
              ) : null}
              {state?.partnership ? (
                <div>
                  <dt>P'ship</dt>
                  <dd>
                    {state.partnership.runs} ({state.partnership.balls})
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </section>

        <nav className="lv-tabs" aria-label="Match sections">
          {(
            [
              ['live', 'Live'],
              ['scorecard', 'Scorecard'],
              ['commentary', 'Commentary'],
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

        {tab === 'live' ? liveTab : tab === 'scorecard' ? scorecardTab : commentaryTab}

        <p className="lv-connection">
          <span className={connected ? 'is-on' : ''} />
          {connected ? 'Updating live' : 'Refreshing every 15 seconds'}
        </p>
      </div>
    </PublicTournamentShell>
  );
}
