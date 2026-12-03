'use client';

import type {
  OnAirGraphic,
  OverlayKind,
  OverlayPlayer,
  OverlayRealtimeEvent,
  OverlaySnapshot,
  OverlayTeam,
} from '@playsync/overlay-sdk';
import { useEffect, useState, type ReactNode } from 'react';

/* ------------------------------------------------------------------ helpers */

type Side = 'A' | 'B';
export type Snap = OverlaySnapshot;

export const sideTeam = (snap: Snap, side: Side | undefined): OverlayTeam | undefined =>
  side === 'B'
    ? (snap.teams.find((t) => t.side === 'AWAY') ?? snap.teams[1])
    : (snap.teams.find((t) => t.side === 'HOME') ?? snap.teams[0]);

const otherSide = (side: Side | undefined): Side => (side === 'B' ? 'A' : 'B');

export function findPlayer(snap: Snap, id: string | undefined): OverlayPlayer | undefined {
  if (!id) return undefined;
  for (const team of snap.teams) {
    const player = team.players.find((p) => p.id === id);
    if (player) return player;
  }
  return undefined;
}

export function teamOfPlayer(snap: Snap, id: string | undefined): OverlayTeam | undefined {
  if (!id) return undefined;
  return snap.teams.find((team) => team.players.some((p) => p.id === id));
}

const fullName = (snap: Snap, id: string | undefined) => findPlayer(snap, id)?.name ?? '—';

/** "Tamim Iqbal" → "T Iqbal" for tight spaces. */
function shortName(snap: Snap, id: string | undefined) {
  const name = findPlayer(snap, id)?.name;
  if (!name) return '—';
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  return `${parts[0]![0]} ${parts.slice(1).join(' ')}`;
}

function oversOf(balls: number, perOver: number) {
  return `${Math.floor(balls / perOver)}.${balls % perOver}`;
}

const strikeRate = (runs: number, balls: number) =>
  balls ? ((runs / balls) * 100).toFixed(1) : '0.0';

const economy = (runs: number, balls: number, perOver: number) =>
  balls ? ((runs * perOver) / balls).toFixed(2) : '0.00';

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function ballClass(ball: string) {
  if (ball.includes('W') && !ball.includes('WD')) return 'bx-ball bx-ball--w';
  if (ball === '6') return 'bx-ball bx-ball--6';
  if (ball === '4') return 'bx-ball bx-ball--4';
  if (/WD|NB|LB|B/.test(ball)) return 'bx-ball bx-ball--x';
  if (ball === '0') return 'bx-ball bx-ball--0';
  return 'bx-ball';
}

function ballLabel(ball: string) {
  if (ball === '0') return '•';
  return ball.replace('WD', 'wd').replace('NB', 'nb').replace('LB', 'lb');
}

export function teamStyle(team: OverlayTeam | undefined) {
  return { '--team': team?.color ?? 'var(--bx-accent)' } as React.CSSProperties;
}

/* ------------------------------------------------------------------ atoms */

export function Badge({
  team,
  size = 'md',
}: {
  team: OverlayTeam | undefined;
  size?: 'sm' | 'md' | 'lg';
}) {
  const cls = `bx-badge bx-badge--${size}`;
  if (team?.logoUrl)
    return (
      <span className={cls} style={teamStyle(team)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={team.logoUrl} alt="" />
      </span>
    );
  return (
    <span className={`${cls} bx-badge--text`} style={teamStyle(team)}>
      {(team?.shortName ?? '?').slice(0, 3).toUpperCase()}
    </span>
  );
}

export function Photo({
  player,
  team,
  size = 'md',
}: {
  player: OverlayPlayer | undefined;
  team?: OverlayTeam | undefined;
  size?: 'md' | 'lg';
}) {
  return (
    <span className={`bx-photo bx-photo--${size}`} style={teamStyle(team)}>
      {player?.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={player.photoUrl} alt="" />
      ) : (
        <b>{initials(player?.name ?? '?')}</b>
      )}
    </span>
  );
}

export function TournamentMark({ snap }: { snap: Snap }) {
  if (snap.match.tournamentLogoUrl)
    return (
      <span className="bx-tmark">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={snap.match.tournamentLogoUrl} alt="" />
      </span>
    );
  return <span className="bx-tmark bx-tmark--text">{initials(snap.match.tournamentName)}</span>;
}

export function sponsorList(snap: Snap) {
  return snap.sponsors?.length ? snap.sponsors : snap.sponsor ? [snap.sponsor] : [];
}

function useRotation(length: number, ms = 8_000) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    if (length < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % length), ms);
    return () => window.clearInterval(timer);
  }, [length, ms]);
  return index;
}

export function SponsorMark({ snap, compact = false }: { snap: Snap; compact?: boolean }) {
  const sponsors = sponsorList(snap);
  const index = useRotation(sponsors.length);
  const sponsor = sponsors[index];
  if (!sponsor) return null;
  return (
    <div className={compact ? 'bx-spon bx-spon--compact' : 'bx-spon'} key={index}>
      {compact ? null : <small>Presented by</small>}
      {sponsor.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl} alt={sponsor.name} />
      ) : (
        <strong>{sponsor.name}</strong>
      )}
    </div>
  );
}

/** Title strap used by every panel: tournament mark, kicker, title, optional right slot. */
export function PanelHead({
  snap,
  kicker,
  title,
  right,
}: {
  snap: Snap;
  kicker: string;
  title: ReactNode;
  right?: ReactNode;
}) {
  return (
    <header className="bx-head">
      <TournamentMark snap={snap} />
      <div className="bx-head__copy">
        <small>{kicker}</small>
        <strong>{title}</strong>
      </div>
      {right ? <div className="bx-head__right">{right}</div> : null}
    </header>
  );
}

export function PanelFoot({ snap, children }: { snap: Snap; children?: ReactNode }) {
  return (
    <footer className="bx-foot">
      <span>{children ?? snap.match.tournamentName}</span>
      <SponsorMark snap={snap} compact />
    </footer>
  );
}

/* ------------------------------------------------------------------ derived data */

export function chaseInfo(snap: Snap) {
  const s = snap.score;
  if (!s.target || s.inningsNumber !== 2) return null;
  const perOver = s.ballsPerOver ?? 6;
  const totalBalls = (s.maxOvers ?? 0) * perOver;
  const legal = s.legalBalls ?? 0;
  const need = Math.max(0, s.target - s.score);
  const ballsLeft = totalBalls ? Math.max(0, totalBalls - legal) : undefined;
  return { need, ballsLeft, target: s.target, rrr: s.requiredRunRate };
}

function statusLine(snap: Snap): string {
  const s = snap.score;
  const result = s.result;
  if (result) {
    if (result.noResult) return 'No result';
    if (result.tie) return 'Match tied';
    const winner = sideTeam(snap, result.winner);
    return `${winner?.name ?? 'Winner'} won${result.margin ? ` by ${result.margin}` : ''}`;
  }
  const chase = chaseInfo(snap);
  if (chase) {
    if (chase.need === 0) return 'Scores level';
    return chase.ballsLeft !== undefined
      ? `Need ${chase.need} run${chase.need === 1 ? '' : 's'} from ${chase.ballsLeft} ball${chase.ballsLeft === 1 ? '' : 's'}`
      : `Need ${chase.need} to win`;
  }
  if (s.toss && (s.inningsNumber ?? 0) <= 1 && (s.legalBalls ?? 0) < 12) {
    const winner = sideTeam(snap, s.toss.winner);
    return `${winner?.shortName ?? 'Team'} won the toss, chose to ${s.toss.decision === 'BAT' ? 'bat' : 'bowl'}`;
  }
  if (s.maxOvers)
    return `${snap.match.roundLabel ?? 'Innings'} ${s.inningsNumber ?? 1} · ${s.maxOvers} overs`;
  return snap.match.roundLabel ?? snap.match.tournamentName;
}

/* ------------------------------------------------------------------ scorebar */

export function Scorebar({ snap }: { snap: Snap }) {
  const s = snap.score;
  const batting = sideTeam(snap, s.battingSide);
  const bowling = sideTeam(snap, otherSide(s.battingSide));
  const perOver = s.ballsPerOver ?? 6;
  const batters = [s.striker, s.nonStriker].filter((id): id is string => Boolean(id));
  const bowler = s.currentBowler ? s.bowlers[s.currentBowler] : undefined;
  const chase = chaseInfo(snap);
  const showSponsor = snap.configuration.sponsorOnScorebar && sponsorList(snap).length > 0;
  const started = (s.inningsNumber ?? 0) > 0;
  return (
    <section className="bx-bar" style={teamStyle(batting)} aria-label="Live score">
      <div className="bx-bar__main">
        <TournamentMark snap={snap} />
        <div className="bx-bar__team">
          <Badge team={batting} size="sm" />
          <strong>{batting?.shortName ?? 'TBC'}</strong>
          <small>v {bowling?.shortName ?? 'TBC'}</small>
        </div>
        <div className="bx-bar__score">
          <strong>
            {s.score}
            <span>-</span>
            {s.wickets}
          </strong>
          <small>
            {s.overs}
            {s.maxOvers ? <i>/{s.maxOvers}</i> : null} ov
          </small>
        </div>
        <div className="bx-bar__batters">
          {started && batters.length ? (
            batters.map((id) => {
              const b = s.batters[id] ?? { runs: 0, balls: 0 };
              const onStrike = id === s.striker;
              return (
                <div key={id} className={onStrike ? 'bx-bat bx-bat--on' : 'bx-bat'}>
                  <span className="bx-bat__name">
                    {onStrike ? <i className="bx-strike" /> : null}
                    {shortName(snap, id)}
                  </span>
                  <strong>{b.runs}</strong>
                  <small>{b.balls}</small>
                </div>
              );
            })
          ) : (
            <div className="bx-bat bx-bat--wait">{statusLine(snap)}</div>
          )}
        </div>
        <div className="bx-bar__bowler">
          {bowler && s.currentBowler ? (
            <>
              <span className="bx-bat__name">{shortName(snap, s.currentBowler)}</span>
              <strong>
                {bowler.wickets}-{bowler.runs}
              </strong>
              <small>{oversOf(bowler.legalBalls, perOver)}</small>
            </>
          ) : (
            <span className="bx-bat__name bx-muted">Bowler —</span>
          )}
        </div>
        <div className="bx-bar__over">
          {s.lastOver.length ? (
            s.lastOver.slice(-8).map((ball, index) => (
              <span className={ballClass(ball)} key={`${index}-${ball}`}>
                {ballLabel(ball)}
              </span>
            ))
          ) : (
            <span className="bx-muted bx-tiny">This over</span>
          )}
        </div>
        {showSponsor ? (
          <div className="bx-bar__spon">
            <SponsorMark snap={snap} compact />
          </div>
        ) : null}
      </div>
      <div className="bx-bar__strip">
        <span>{statusLine(snap)}</span>
        <span className="bx-bar__rates">
          <b>CRR {s.runRate.toFixed(2)}</b>
          {chase?.rrr !== undefined ? <b>RRR {chase.rrr.toFixed(2)}</b> : null}
          {chase ? <b>Target {chase.target}</b> : null}
          {s.partnership && s.partnership.balls ? (
            <b>
              P'ship {s.partnership.runs} ({s.partnership.balls})
            </b>
          ) : null}
        </span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ lower-area cards */

export function Batters({ snap }: { snap: Snap }) {
  const s = snap.score;
  const team = sideTeam(snap, s.battingSide);
  const ids = [s.striker, s.nonStriker].filter((id): id is string => Boolean(id));
  return (
    <section className="bx-card bx-card--wide" style={teamStyle(team)}>
      <PanelHead
        snap={snap}
        kicker="At the crease"
        title={team?.name ?? 'Batting'}
        right={
          <span className="bx-big">
            {s.score}-{s.wickets} <small>({s.overs})</small>
          </span>
        }
      />
      <div className="bx-duo">
        {ids.length ? (
          ids.map((id) => {
            const b = s.batters[id] ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
            return (
              <div className={id === s.striker ? 'bx-player bx-player--on' : 'bx-player'} key={id}>
                <Photo player={findPlayer(snap, id)} team={team} />
                <div className="bx-player__copy">
                  <strong>
                    {fullName(snap, id)}
                    {id === s.striker ? <i className="bx-strike" /> : null}
                  </strong>
                  <div className="bx-stats">
                    <span>
                      <b>{b.runs}</b>
                      <small>Runs</small>
                    </span>
                    <span>
                      <b>{b.balls}</b>
                      <small>Balls</small>
                    </span>
                    <span>
                      <b>{b.fours}</b>
                      <small>4s</small>
                    </span>
                    <span>
                      <b>{b.sixes}</b>
                      <small>6s</small>
                    </span>
                    <span>
                      <b>{strikeRate(b.runs, b.balls)}</b>
                      <small>SR</small>
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="bx-empty">Waiting for the batters to walk out</div>
        )}
      </div>
      <PanelFoot snap={snap}>
        {s.partnership
          ? `Partnership ${s.partnership.runs} runs from ${s.partnership.balls} balls`
          : undefined}
      </PanelFoot>
    </section>
  );
}

export function Bowler({ snap }: { snap: Snap }) {
  const s = snap.score;
  const team = sideTeam(snap, otherSide(s.battingSide));
  const id = s.currentBowler;
  const b = id ? s.bowlers[id] : undefined;
  const perOver = s.ballsPerOver ?? 6;
  const innings = s.innings?.[(s.inningsNumber ?? 1) - 1];
  const maidens = id ? (innings?.bowlers[id]?.maidens ?? 0) : 0;
  return (
    <section className="bx-card" style={teamStyle(team)}>
      <PanelHead snap={snap} kicker="Bowling" title={team?.name ?? 'Bowler'} />
      {b && id ? (
        <div className="bx-player bx-player--solo">
          <Photo player={findPlayer(snap, id)} team={team} size="lg" />
          <div className="bx-player__copy">
            <strong>{fullName(snap, id)}</strong>
            <div className="bx-stats">
              <span>
                <b>{oversOf(b.legalBalls, perOver)}</b>
                <small>Overs</small>
              </span>
              <span>
                <b>{maidens}</b>
                <small>Maidens</small>
              </span>
              <span>
                <b>{b.runs}</b>
                <small>Runs</small>
              </span>
              <span>
                <b>{b.wickets}</b>
                <small>Wkts</small>
              </span>
              <span>
                <b>{economy(b.runs, b.legalBalls, perOver)}</b>
                <small>Econ</small>
              </span>
            </div>
            <div className="bx-over-row">
              {s.lastOver.map((ball, index) => (
                <span className={ballClass(ball)} key={`${index}-${ball}`}>
                  {ballLabel(ball)}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="bx-empty">Bowler not selected yet</div>
      )}
      <PanelFoot snap={snap} />
    </section>
  );
}

export function LastOver({ snap }: { snap: Snap }) {
  const s = snap.score;
  // Labels look like "4", "1W", "2LB", "1WD", "3NB" (a no-ball adds its one-run penalty).
  const runs = s.lastOver.reduce(
    (total, ball) => total + (Number.parseInt(ball, 10) || 0) + (ball.includes('NB') ? 1 : 0),
    0,
  );
  return (
    <section className="bx-card">
      <PanelHead
        snap={snap}
        kicker="This over"
        title={s.currentBowler ? fullName(snap, s.currentBowler) : 'Over'}
        right={
          <span className="bx-big">
            {runs} <small>runs</small>
          </span>
        }
      />
      <div className="bx-over-big">
        {s.lastOver.length ? (
          s.lastOver.map((ball, index) => (
            <span className={ballClass(ball)} key={`${index}-${ball}`}>
              {ballLabel(ball)}
            </span>
          ))
        ) : (
          <div className="bx-empty">Waiting for the first ball</div>
        )}
      </div>
      <PanelFoot snap={snap}>
        {s.score}-{s.wickets} after {s.overs} overs
      </PanelFoot>
    </section>
  );
}

export function Partnership({ snap }: { snap: Snap }) {
  const s = snap.score;
  const team = sideTeam(snap, s.battingSide);
  const p = s.partnership;
  const [a, b] = p?.batters ?? [s.striker, s.nonStriker];
  const statA = a ? s.batters[a] : undefined;
  const statB = b ? s.batters[b] : undefined;
  const contribution = (statA?.runs ?? 0) + (statB?.runs ?? 0) || 1;
  const pctA = Math.round(((statA?.runs ?? 0) / contribution) * 100);
  return (
    <section className="bx-card bx-card--wide" style={teamStyle(team)}>
      <PanelHead
        snap={snap}
        kicker={`Partnership · ${s.wickets + 1}${['st', 'nd', 'rd'][s.wickets] ?? 'th'} wicket`}
        title={
          <>
            {p?.runs ?? 0} <small>runs</small> · {p?.balls ?? 0} <small>balls</small>
          </>
        }
      />
      <div className="bx-pship">
        <div className="bx-pship__side">
          <Photo player={findPlayer(snap, a)} team={team} />
          <div>
            <strong>{fullName(snap, a)}</strong>
            <span>
              {statA?.runs ?? 0} ({statA?.balls ?? 0})
            </span>
          </div>
        </div>
        <div className="bx-pship__meter">
          <i style={{ width: `${pctA}%` }} />
        </div>
        <div className="bx-pship__side bx-pship__side--end">
          <div>
            <strong>{fullName(snap, b)}</strong>
            <span>
              {statB?.runs ?? 0} ({statB?.balls ?? 0})
            </span>
          </div>
          <Photo player={findPlayer(snap, b)} team={team} />
        </div>
      </div>
      <PanelFoot snap={snap}>
        Run rate in stand{' '}
        {p && p.balls ? ((p.runs * (s.ballsPerOver ?? 6)) / p.balls).toFixed(2) : '0.00'}
      </PanelFoot>
    </section>
  );
}

export function Chase({ snap }: { snap: Snap }) {
  const s = snap.score;
  const team = sideTeam(snap, s.battingSide);
  const chase = chaseInfo(snap);
  if (!chase) {
    const firstInnings = s.innings?.[0];
    return (
      <section className="bx-card bx-card--wide" style={teamStyle(team)}>
        <PanelHead snap={snap} kicker="Projected score" title={team?.name ?? 'Batting'} />
        <div className="bx-proj">
          {[s.runRate, 6, 8, 10].map((rate, index) => {
            const perOver = s.ballsPerOver ?? 6;
            const left = Math.max(0, (s.maxOvers ?? 0) * perOver - (s.legalBalls ?? 0));
            const total = Math.round(s.score + (rate * left) / perOver);
            return (
              <span key={index}>
                <small>{index === 0 ? `Current (${rate.toFixed(2)})` : `${rate} rpo`}</small>
                <b>{total}</b>
              </span>
            );
          })}
        </div>
        <PanelFoot snap={snap}>
          {firstInnings ? `${s.score}-${s.wickets} (${s.overs})` : statusLine(snap)}
        </PanelFoot>
      </section>
    );
  }
  const progress = Math.min(100, Math.round((s.score / chase.target) * 100));
  return (
    <section className="bx-card bx-card--wide" style={teamStyle(team)}>
      <PanelHead snap={snap} kicker="The chase" title={team?.name ?? 'Chasing'} />
      <div className="bx-chase">
        <div className="bx-chase__need">
          <small>Need</small>
          <b>{chase.need}</b>
          <small>runs</small>
        </div>
        <div className="bx-chase__need">
          <small>From</small>
          <b>{chase.ballsLeft ?? '—'}</b>
          <small>balls</small>
        </div>
        <div className="bx-chase__rates">
          <span>
            Target <b>{chase.target}</b>
          </span>
          <span>
            Req. rate <b>{chase.rrr?.toFixed(2) ?? '—'}</b>
          </span>
          <span>
            Current <b>{s.runRate.toFixed(2)}</b>
          </span>
          <span>
            Wickets left <b>{Math.max(0, 10 - s.wickets)}</b>
          </span>
        </div>
      </div>
      <div className="bx-progress">
        <i style={{ width: `${progress}%` }} />
      </div>
      <PanelFoot snap={snap}>{statusLine(snap)}</PanelFoot>
    </section>
  );
}

export function PlayerCard({ snap }: { snap: Snap }) {
  const s = snap.score;
  const id = snap.configuration.spotlightPlayerId ?? s.striker ?? s.currentBowler;
  const player = findPlayer(snap, id ?? undefined);
  const team = teamOfPlayer(snap, id ?? undefined);
  const innings = s.innings ?? [];
  const bat = innings.map((entry) => entry.batters[id ?? '']).find(Boolean);
  const bowl = innings.map((entry) => entry.bowlers[id ?? '']).find(Boolean);
  const perOver = s.ballsPerOver ?? 6;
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
            {player?.name ?? 'Player'}
          </strong>
          <span className="bx-pcard__role">
            {[
              player?.role?.replaceAll('_', ' ').toLowerCase(),
              player?.captain ? 'captain' : '',
              player?.wicketkeeper ? 'wicket-keeper' : '',
            ]
              .filter(Boolean)
              .join(' · ') || 'Player'}
          </span>
          <div className="bx-stats">
            {bat ? (
              <>
                <span>
                  <b>
                    {bat.runs}
                    {bat.out ? '' : '*'}
                  </b>
                  <small>Runs</small>
                </span>
                <span>
                  <b>{bat.balls}</b>
                  <small>Balls</small>
                </span>
                <span>
                  <b>
                    {bat.fours}/{bat.sixes}
                  </b>
                  <small>4s/6s</small>
                </span>
                <span>
                  <b>{strikeRate(bat.runs, bat.balls)}</b>
                  <small>SR</small>
                </span>
              </>
            ) : null}
            {bowl ? (
              <>
                <span>
                  <b>
                    {bowl.wickets}-{bowl.runs}
                  </b>
                  <small>Figures</small>
                </span>
                <span>
                  <b>{oversOf(bowl.legalBalls, perOver)}</b>
                  <small>Overs</small>
                </span>
              </>
            ) : null}
            {!bat && !bowl ? (
              <span>
                <b>—</b>
                <small>Yet to feature</small>
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <PanelFoot snap={snap} />
    </section>
  );
}

/** "CTK need 25 runs from 18 balls": compact above the scorebar, or a large on-air banner. */
export function Equation({ snap, compact = false }: { snap: Snap; compact?: boolean }) {
  const s = snap.score;
  const team = sideTeam(snap, s.battingSide);
  const chase = chaseInfo(snap);
  const live = chase && !s.result && chase.need > 0;
  if (compact && !live) return null;
  const plural = (n: number, word: string) => `${word}${n === 1 ? '' : 's'}`;
  return (
    <section
      className={compact ? 'bx-eq bx-eq--compact' : 'bx-eq'}
      style={teamStyle(team)}
      aria-label="Runs needed"
    >
      <Badge team={team} size="sm" />
      {live && chase ? (
        <span className="bx-eq__text">
          <b>{team?.shortName ?? 'Team'}</b> need <strong>{chase.need}</strong>{' '}
          {plural(chase.need, 'run')}
          {chase.ballsLeft !== undefined ? (
            <>
              {' '}
              from <strong>{chase.ballsLeft}</strong> {plural(chase.ballsLeft, 'ball')}
            </>
          ) : null}
        </span>
      ) : (
        <span className="bx-eq__text">{statusLine(snap)}</span>
      )}
      {!compact && live && chase ? (
        <span className="bx-eq__meta">
          <span>
            Target <b>{chase.target}</b>
          </span>
          <span>
            Req. rate <b>{chase.rrr?.toFixed(2) ?? '—'}</b>
          </span>
          <span>
            Wickets left <b>{Math.max(0, 10 - s.wickets)}</b>
          </span>
        </span>
      ) : null}
    </section>
  );
}

export function LowerThird({ snap }: { snap: Snap }) {
  const { title, subtitle } = snap.configuration.lowerThird;
  return (
    <section className="bx-l3">
      <TournamentMark snap={snap} />
      <div className="bx-l3__copy">
        <strong>{title || snap.match.tournamentName}</strong>
        <span>{subtitle || snap.match.name || snap.match.roundLabel || ''}</span>
      </div>
      <SponsorMark snap={snap} compact />
    </section>
  );
}

/* ------------------------------------------------------------------ full-frame panels */

export function MatchIntro({ snap }: { snap: Snap }) {
  const [home, away] = [sideTeam(snap, 'A'), sideTeam(snap, 'B')];
  const when = snap.match.scheduledAt ? new Date(snap.match.scheduledAt) : null;
  return (
    <section className="bx-panel bx-intro">
      <PanelHead
        snap={snap}
        kicker={snap.match.roundLabel ?? 'Match day'}
        title={snap.match.tournamentName}
      />
      <div className="bx-vs">
        <div className="bx-vs__team" style={teamStyle(home)}>
          <Badge team={home} size="lg" />
          <strong>{home?.name ?? 'Home'}</strong>
        </div>
        <span className="bx-vs__mid">VS</span>
        <div className="bx-vs__team" style={teamStyle(away)}>
          <Badge team={away} size="lg" />
          <strong>{away?.name ?? 'Away'}</strong>
        </div>
      </div>
      <div className="bx-intro__meta">
        {snap.match.venue ? <span>{snap.match.venue}</span> : null}
        {when ? (
          <span>
            {when.toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}{' '}
            · {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
          </span>
        ) : null}
        {snap.score.maxOvers ? <span>{snap.score.maxOvers} overs a side</span> : null}
      </div>
      <PanelFoot snap={snap}>{snap.match.name ?? snap.match.code}</PanelFoot>
    </section>
  );
}

export function Toss({ snap }: { snap: Snap }) {
  const toss = snap.score.toss;
  const winner = toss ? sideTeam(snap, toss.winner) : undefined;
  return (
    <section className="bx-card bx-card--wide" style={teamStyle(winner)}>
      <PanelHead
        snap={snap}
        kicker="Toss"
        title={snap.match.roundLabel ?? snap.match.tournamentName}
      />
      <div className="bx-toss">
        <Badge team={winner} size="lg" />
        <div>
          <strong>{toss ? `${winner?.name ?? 'Team'} won the toss` : 'Toss to come'}</strong>
          <span>
            {toss
              ? `and elected to ${toss.decision === 'BAT' ? 'bat first' : 'bowl first'}`
              : 'Waiting for the toss'}
          </span>
        </div>
      </div>
      <PanelFoot snap={snap} />
    </section>
  );
}

export function PlayingXi({ snap }: { snap: Snap }) {
  return (
    <section className="bx-panel bx-xi">
      <PanelHead snap={snap} kicker="Team sheets" title="Playing XI" />
      <div className="bx-xi__grid">
        {(['A', 'B'] as const).map((side) => {
          const team = sideTeam(snap, side);
          return (
            <div className="bx-xi__team" key={side} style={teamStyle(team)}>
              <header>
                <Badge team={team} size="sm" />
                <strong>{team?.name ?? side}</strong>
              </header>
              <ol>
                {(team?.players ?? []).slice(0, 11).map((player) => (
                  <li key={player.id}>
                    <small>{player.shirtNumber ?? ''}</small>
                    <span>{player.name}</span>
                    <em>
                      {player.captain ? <b>C</b> : null}
                      {player.wicketkeeper ? <b>WK</b> : null}
                    </em>
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      </div>
      <PanelFoot snap={snap} />
    </section>
  );
}

function InningsCard({ snap, index }: { snap: Snap; index: number }) {
  const s = snap.score;
  const perOver = s.ballsPerOver ?? 6;
  const innings = s.innings?.[index];
  if (!innings) return null;
  const team = sideTeam(snap, innings.batting);
  const live = index === (s.inningsNumber ?? 1) - 1;
  const batters = Object.entries(innings.batters);
  const bowlers = Object.entries(innings.bowlers);
  const extras = innings.extras;
  const extrasTotal = extras
    ? extras.wides + extras.noBalls + extras.byes + extras.legByes + extras.penalty
    : 0;
  return (
    <section className="bx-panel bx-sc" style={teamStyle(team)}>
      <PanelHead
        snap={snap}
        kicker={`Innings ${index + 1}${live && !innings.ended ? ' · live' : ''}`}
        title={
          <>
            <Badge team={team} size="sm" /> {team?.name ?? 'Batting'}
          </>
        }
        right={
          <span className="bx-big">
            {innings.score}-{innings.wickets} <small>({innings.overs} ov)</small>
          </span>
        }
      />
      <div className="bx-sc__grid">
        <table className="bx-table">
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
            {batters.map(([id, b]) => {
              const atCrease = live && !b.out && (id === s.striker || id === s.nonStriker);
              return (
                <tr key={id} className={b.out ? 'is-out' : atCrease ? 'is-on' : ''}>
                  <td>
                    {fullName(snap, id)}
                    {atCrease ? <i className="bx-strike" /> : null}
                    <small>{b.out ? 'out' : 'not out'}</small>
                  </td>
                  <td>
                    <b>{b.runs}</b>
                  </td>
                  <td>{b.balls}</td>
                  <td>{b.fours}</td>
                  <td>{b.sixes}</td>
                  <td>{strikeRate(b.runs, b.balls)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <table className="bx-table">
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
            {bowlers.map(([id, b]) => (
              <tr key={id}>
                <td>{fullName(snap, id)}</td>
                <td>{oversOf(b.legalBalls, perOver)}</td>
                <td>{b.maidens ?? 0}</td>
                <td>{b.runs}</td>
                <td>
                  <b>{b.wickets}</b>
                </td>
                <td>{economy(b.runs, b.legalBalls, perOver)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="bx-sc__extras">
        <span>
          Extras <b>{extrasTotal}</b>
          {extras
            ? ` (wd ${extras.wides}, nb ${extras.noBalls}, b ${extras.byes}, lb ${extras.legByes})`
            : ''}
        </span>
        {innings.fallOfWickets?.length ? (
          <span className="bx-sc__fow">
            FoW{' '}
            {innings.fallOfWickets
              .map(
                (f) =>
                  `${f.score}-${f.wicket} (${shortName(snap, f.batter)}, ${oversOf(f.ball, perOver)})`,
              )
              .join(' · ')}
          </span>
        ) : null}
      </div>
      <PanelFoot snap={snap} />
    </section>
  );
}

export function FullScorecard({ snap }: { snap: Snap }) {
  const count = snap.score.innings?.length ?? 0;
  // Show the live innings; after the match, alternate between both innings.
  const finished = Boolean(snap.score.result);
  const index = useRotation(finished ? count : 1, 12_000);
  if (!count)
    return (
      <section className="bx-panel">
        <PanelHead snap={snap} kicker="Scorecard" title={snap.match.tournamentName} />
        <div className="bx-empty">The scorecard appears once the first innings starts</div>
        <PanelFoot snap={snap} />
      </section>
    );
  const current = finished ? index : Math.max(0, (snap.score.inningsNumber ?? 1) - 1);
  return <InningsCard snap={snap} index={current} />;
}

export function PointsTable({ snap }: { snap: Snap }) {
  return (
    <section className="bx-panel bx-points">
      <PanelHead snap={snap} kicker="Standings" title="Points table" />
      <table className="bx-table bx-table--points">
        <thead>
          <tr>
            <th>#</th>
            <th>Team</th>
            <th>P</th>
            <th>W</th>
            <th>L</th>
            <th>T/NR</th>
            <th>Pts</th>
          </tr>
        </thead>
        <tbody>
          {snap.standings.map((row, index) => {
            const team = snap.teams.find((item) => item.id === row.teamId);
            const playing = Boolean(team);
            return (
              <tr key={row.teamId} className={playing ? 'is-on' : ''}>
                <td>{index + 1}</td>
                <td>
                  <span className="bx-points__team">
                    {team ? <Badge team={team} size="sm" /> : <span className="bx-dot" />}
                    {row.name}
                  </span>
                </td>
                <td>{row.played}</td>
                <td>{row.won}</td>
                <td>{row.lost}</td>
                <td>{row.tied}</td>
                <td>
                  <b>{row.points}</b>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!snap.standings.length ? <div className="bx-empty">No completed matches yet</div> : null}
      <PanelFoot snap={snap}>2 points for a win · 1 for a tie or no result</PanelFoot>
    </section>
  );
}

export function MatchResult({ snap }: { snap: Snap }) {
  const s = snap.score;
  const result = s.result;
  const winner = result?.winner ? sideTeam(snap, result.winner) : undefined;
  const potm = s.playerOfMatch;
  const potmPlayer = findPlayer(snap, potm);
  const potmTeam = teamOfPlayer(snap, potm);
  return (
    <section className="bx-panel bx-result" style={teamStyle(winner)}>
      <PanelHead
        snap={snap}
        kicker="Result"
        title={snap.match.roundLabel ?? snap.match.tournamentName}
      />
      <div className="bx-result__hero">
        {winner ? <Badge team={winner} size="lg" /> : null}
        <div>
          <strong>{result ? statusLine(snap) : 'Match in progress'}</strong>
          <div className="bx-result__lines">
            {(s.innings ?? []).map((entry, index) => {
              const team = sideTeam(snap, entry.batting);
              return (
                <span key={index}>
                  <Badge team={team} size="sm" />
                  {team?.shortName}
                  <b>
                    {entry.score}-{entry.wickets}
                  </b>
                  <small>({entry.overs})</small>
                </span>
              );
            })}
          </div>
        </div>
      </div>
      {potm ? (
        <div className="bx-potm" style={teamStyle(potmTeam)}>
          <Photo player={potmPlayer} team={potmTeam} />
          <div>
            <small>Player of the match</small>
            <strong>{potmPlayer?.name ?? '—'}</strong>
            <span>{potmTeam?.name}</span>
          </div>
        </div>
      ) : null}
      <PanelFoot snap={snap} />
    </section>
  );
}

export function SponsorPanel({ snap }: { snap: Snap }) {
  return (
    <section className="bx-sponsor-card">
      <SponsorMark snap={snap} />
    </section>
  );
}

/* ------------------------------------------------------------------ event burst */

export type BurstInfo = {
  id: string;
  label: 'FOUR' | 'SIX' | 'WICKET' | 'FIFTY' | 'HUNDRED' | 'RESULT';
  playerId?: string | undefined;
  detail?: string | undefined;
  /** Played by the operator, so it shows even when automatic animations are off. */
  manual?: boolean;
  /** Wickets recorded by the scorer: how the batter was out. */
  dismissal?: { kind: string; fielder?: string | undefined; bowler?: string | undefined };
  /** The dismissed batter's final score. */
  score?: { runs: number; balls: number };
};

/** Work out which celebration (if any) an incoming event deserves, using the snapshot from
 *  before the event so the striker is the batter who faced the ball. */
export function burstFor(event: OverlayRealtimeEvent, before: Snap | undefined): BurstInfo | null {
  const type = event.eventType.toUpperCase();
  const p = event.payload;
  const striker = before?.score.striker;
  if (type === 'RECORD_DELIVERY') {
    if (p.wicket) {
      const out = typeof p.outBatter === 'string' ? p.outBatter : striker;
      const legal = !Number(p.wides ?? 0) && !p.noBall;
      const prev = out ? before?.score.batters[out] : undefined;
      const facing = out === striker;
      return {
        id: event.eventId,
        label: 'WICKET',
        playerId: out,
        dismissal: {
          kind: typeof p.wicket === 'string' ? p.wicket : 'OUT',
          fielder: typeof p.fielder === 'string' ? p.fielder : undefined,
          bowler: before?.score.currentBowler,
        },
        score: {
          runs: (prev?.runs ?? 0) + (facing ? Number(p.runs ?? 0) : 0),
          balls: (prev?.balls ?? 0) + (facing && legal ? 1 : 0),
        },
      };
    }
    const runs = Number(p.runs ?? 0);
    const extras = Number(p.wides ?? 0) + Number(p.byes ?? 0) + Number(p.legByes ?? 0);
    if (!extras && (runs === 6 || runs === 4)) {
      const prev = striker ? (before?.score.batters[striker]?.runs ?? 0) : 0;
      const now = prev + runs;
      const milestone =
        prev < 100 && now >= 100 ? 'HUNDRED' : prev < 50 && now >= 50 ? 'FIFTY' : null;
      return {
        id: event.eventId,
        label: milestone ?? (runs === 6 ? 'SIX' : 'FOUR'),
        playerId: striker,
        detail: milestone ? `${now} runs` : undefined,
      };
    }
    if (striker && runs > 0) {
      const prev = before?.score.batters[striker]?.runs ?? 0;
      const now = prev + runs;
      if (prev < 100 && now >= 100)
        return { id: event.eventId, label: 'HUNDRED', playerId: striker, detail: `${now} runs` };
      if (prev < 50 && now >= 50)
        return { id: event.eventId, label: 'FIFTY', playerId: striker, detail: `${now} runs` };
    }
    return null;
  }
  // Preview/test buttons in the studio send bare names.
  if (type.includes('WICKET')) return { id: event.eventId, label: 'WICKET', playerId: striker };
  if (type.includes('SIX')) return { id: event.eventId, label: 'SIX', playerId: striker };
  if (type.includes('FOUR')) return { id: event.eventId, label: 'FOUR', playerId: striker };
  if (type.includes('FIFTY')) return { id: event.eventId, label: 'FIFTY', playerId: striker };
  if (type.includes('HUNDRED')) return { id: event.eventId, label: 'HUNDRED', playerId: striker };
  if (type === 'COMPLETE_MATCH' || type.includes('RESULT'))
    return { id: event.eventId, label: 'RESULT' };
  return null;
}

const dismissalWords: Record<string, string> = {
  BOWLED: 'Bowled',
  CAUGHT: 'Caught',
  LBW: 'LBW',
  RUN_OUT: 'Run out',
  STUMPED: 'Stumped',
  HIT_WICKET: 'Hit wicket',
  RETIRED_OUT: 'Retired out',
  OBSTRUCTING_THE_FIELD: 'Obstructing',
  TIMED_OUT: 'Timed out',
};

/** Scorecard notation, e.g. "c Liton Das b Rubel Hossain". */
function howOut(snap: Snap, dismissal: NonNullable<BurstInfo['dismissal']>) {
  const bowler = dismissal.bowler ? fullName(snap, dismissal.bowler) : '';
  const fielder = dismissal.fielder ? fullName(snap, dismissal.fielder) : '';
  const b = bowler ? `b ${bowler}` : '';
  switch (dismissal.kind) {
    case 'BOWLED':
      return b;
    case 'CAUGHT':
      if (fielder && dismissal.fielder === dismissal.bowler) return `c & b ${bowler}`;
      return [fielder ? `c ${fielder}` : 'caught', b].filter(Boolean).join(' ');
    case 'LBW':
      return ['lbw', b].filter(Boolean).join(' ');
    case 'RUN_OUT':
      return fielder ? `run out (${fielder})` : 'run out';
    case 'STUMPED':
      return [fielder ? `st ${fielder}` : 'stumped', b].filter(Boolean).join(' ');
    case 'HIT_WICKET':
      return ['hit wicket', b].filter(Boolean).join(' ');
    default:
      return (dismissalWords[dismissal.kind] ?? dismissal.kind).toLowerCase();
  }
}

export function EventBurst({ snap, burst }: { snap: Snap; burst: BurstInfo }) {
  const player = findPlayer(snap, burst.playerId);
  const team = teamOfPlayer(snap, burst.playerId) ?? sideTeam(snap, snap.score.battingSide);
  const stats = burst.playerId ? snap.score.batters[burst.playerId] : undefined;
  const label =
    burst.label === 'RESULT'
      ? 'Match result'
      : burst.label === 'HUNDRED'
        ? 'Century'
        : burst.label === 'FIFTY'
          ? 'Fifty'
          : burst.label;
  return (
    <section
      className={`bx-burst bx-burst--${burst.label.toLowerCase()}`}
      style={teamStyle(team)}
      key={burst.id}
    >
      <div className="bx-burst__wipe" />
      <div className="bx-burst__body">
        <span className="bx-burst__title">
          {burst.dismissal ? <small className="bx-burst__kicker">Wicket</small> : null}
          <strong className="bx-burst__label">
            {burst.dismissal ? (dismissalWords[burst.dismissal.kind] ?? 'Out') : label}
          </strong>
        </span>
        {burst.label === 'RESULT' ? (
          <span className="bx-burst__who">{statusLine(snap)}</span>
        ) : player ? (
          <span className="bx-burst__who">
            <Photo player={player} team={team} />
            <span>
              <b>{player.name}</b>
              <small>
                {burst.dismissal
                  ? [
                      howOut(snap, burst.dismissal),
                      burst.score ? `${burst.score.runs} (${burst.score.balls})` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : (burst.detail ??
                    (stats ? `${stats.runs} (${stats.balls})` : (team?.name ?? '')))}
              </small>
            </span>
          </span>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ routing */

/** Where a graphic sits on the 16:9 frame. */
export function slotOf(kind: OverlayKind | OnAirGraphic): 'bar' | 'lower' | 'center' | 'corner' {
  switch (kind) {
    case 'scorebar':
      return 'bar';
    case 'full-scorecard':
    case 'playing-xi':
    case 'points-table':
    case 'match-intro':
    case 'match-result':
      return 'center';
    case 'sponsor':
      return 'corner';
    default:
      return 'lower';
  }
}

export function CricketGraphic({ kind, snap }: { kind: OverlayKind; snap: Snap }) {
  switch (kind) {
    case 'scorebar':
      return <Scorebar snap={snap} />;
    case 'batters':
      return <Batters snap={snap} />;
    case 'bowler':
      return <Bowler snap={snap} />;
    case 'last-over':
      return <LastOver snap={snap} />;
    case 'partnership':
      return <Partnership snap={snap} />;
    case 'equation':
      return <Equation snap={snap} />;
    case 'chase':
      return <Chase snap={snap} />;
    case 'full-scorecard':
      return <FullScorecard snap={snap} />;
    case 'playing-xi':
      return <PlayingXi snap={snap} />;
    case 'points-table':
      return <PointsTable snap={snap} />;
    case 'match-intro':
      return <MatchIntro snap={snap} />;
    case 'toss':
      return <Toss snap={snap} />;
    case 'player-card':
      return <PlayerCard snap={snap} />;
    case 'match-result':
      return <MatchResult snap={snap} />;
    case 'lower-third':
      return <LowerThird snap={snap} />;
    case 'sponsor':
      return <SponsorPanel snap={snap} />;
    default:
      return null;
  }
}
