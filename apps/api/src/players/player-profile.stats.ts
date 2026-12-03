import {
  calculatePlayerStatistics as cricketPlayerStatistics,
  deriveMatchOutcome,
  type TournamentMatchSource,
} from '@playsync/cricket-engine';
import {
  calculatePlayerStatistics as footballPlayerStatistics,
  type FootballMatchProjection,
} from '@playsync/football-engine';

export type MatchContext = {
  matchId: string;
  matchCode: string;
  date: string | null;
  tournament: { name: string; slug: string };
  team: { id: string; name: string; shortName: string | null; primaryColor: string | null };
  opponent: { id: string; name: string; shortName: string | null; primaryColor: string | null };
  side: 'HOME' | 'AWAY';
};

export type CricketLine = MatchContext & {
  result: 'W' | 'L' | 'T' | 'NR';
  batted: boolean;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  bowled: boolean;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  catches: number;
  stumpings: number;
  runOuts: number;
  playerOfMatch: boolean;
};

export type FootballLine = MatchContext & {
  result: 'W' | 'D' | 'L';
  score: { for: number; against: number };
  started: boolean;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  cleanSheet: boolean;
};

/** One cricket match from the profile's point of view, or null when they did not take part. */
export function cricketLine(
  source: TournamentMatchSource,
  playerIds: ReadonlySet<string>,
  context: MatchContext,
): CricketLine | null {
  const outcome = deriveMatchOutcome(source);
  if (outcome.kind === 'INCOMPLETE') return null;
  const xiSide = context.side === 'HOME' ? 'A' : 'B';
  const inXi = (outcome.state.playingXi[xiSide] ?? []).some((id) => playerIds.has(id));
  const rows = cricketPlayerStatistics([source]).filter((row) => playerIds.has(row.playerId));
  if (!inXi && !rows.length) return null;
  const sum = (key: keyof (typeof rows)[number]) =>
    rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  let balls = 0;
  let out = false;
  let batted = false;
  for (const innings of outcome.state.innings)
    for (const [playerId, batter] of Object.entries(innings.batters))
      if (playerIds.has(playerId)) {
        batted = true;
        balls += batter.balls;
        out ||= batter.out;
      }
  const ballsBowled = sum('ballsBowled');
  return {
    ...context,
    result:
      outcome.kind === 'WIN'
        ? outcome.winnerTeamId === context.team.id
          ? 'W'
          : 'L'
        : outcome.kind === 'TIE'
          ? 'T'
          : 'NR',
    batted,
    runs: sum('runs'),
    balls,
    fours: sum('fours'),
    sixes: sum('sixes'),
    out,
    bowled: ballsBowled > 0,
    wickets: sum('wickets'),
    ballsBowled,
    runsConceded: sum('runsConceded'),
    catches: sum('catches'),
    stumpings: sum('stumpings'),
    runOuts: sum('runOuts'),
    playerOfMatch: sum('playerOfMatchAwards') > 0,
  };
}

/** One football match from the profile's point of view, or null when they did not play. */
export function footballLine(
  projection: FootballMatchProjection,
  playerIds: ReadonlySet<string>,
  context: MatchContext,
): FootballLine | null {
  const state = projection.state;
  if (state.status !== 'COMPLETED') return null;
  const mine = (id: string | undefined) => Boolean(id && playerIds.has(id));
  const subs = state.substitutions.filter((entry) => entry.side === context.side);
  const cameOn = subs.some((entry) => mine(entry.relatedPlayerId));
  const wentOff = subs.some((entry) => mine(entry.playerId));
  const onPitchAtEnd = (state.lineups[context.side]?.starters ?? []).some((id) =>
    playerIds.has(id),
  );
  const rows = footballPlayerStatistics([projection]).filter((row) => playerIds.has(row.playerId));
  if (!onPitchAtEnd && !cameOn && !wentOff && !rows.length) return null;
  const sum = (key: 'goals' | 'assists' | 'yellowCards' | 'redCards' | 'cleanSheets') =>
    rows.reduce((total, row) => total + row[key], 0);
  const goalsFor = state.score[context.side];
  const goalsAgainst = state.score[context.side === 'HOME' ? 'AWAY' : 'HOME'];
  const winner =
    state.result?.winner ??
    (goalsFor === goalsAgainst ? undefined : goalsFor > goalsAgainst ? context.side : 'other');
  return {
    ...context,
    result: !winner || state.result?.draw ? 'D' : winner === context.side ? 'W' : 'L',
    score: { for: goalsFor, against: goalsAgainst },
    started: wentOff || (onPitchAtEnd && !cameOn),
    goals: sum('goals'),
    assists: sum('assists'),
    yellowCards: sum('yellowCards'),
    redCards: sum('redCards'),
    cleanSheet: sum('cleanSheets') > 0,
  };
}

const round = (value: number, places = 2) => Math.round(value * 10 ** places) / 10 ** places;

export function cricketCareer(lines: readonly CricketLine[]) {
  const innings = lines.filter((line) => line.batted);
  const outs = innings.filter((line) => line.out).length;
  const runs = innings.reduce((total, line) => total + line.runs, 0);
  const balls = innings.reduce((total, line) => total + line.balls, 0);
  const wickets = lines.reduce((total, line) => total + line.wickets, 0);
  const ballsBowled = lines.reduce((total, line) => total + line.ballsBowled, 0);
  const runsConceded = lines.reduce((total, line) => total + line.runsConceded, 0);
  const best = lines
    .filter((line) => line.bowled)
    .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0];
  const highest = innings.sort((a, b) => b.runs - a.runs || Number(a.out) - Number(b.out))[0];
  return {
    matches: lines.length,
    wins: lines.filter((line) => line.result === 'W').length,
    innings: innings.length,
    runs,
    notOuts: innings.length - outs,
    highestScore: highest ? `${highest.runs}${highest.out ? '' : '*'}` : null,
    battingAverage: outs ? round(runs / outs) : null,
    strikeRate: balls ? round((runs * 100) / balls) : null,
    fifties: innings.filter((line) => line.runs >= 50 && line.runs < 100).length,
    hundreds: innings.filter((line) => line.runs >= 100).length,
    fours: lines.reduce((total, line) => total + line.fours, 0),
    sixes: lines.reduce((total, line) => total + line.sixes, 0),
    wickets,
    ballsBowled,
    runsConceded,
    bestBowling: best ? `${best.wickets}/${best.runsConceded}` : null,
    economy: ballsBowled ? round((runsConceded * 6) / ballsBowled) : null,
    bowlingAverage: wickets ? round(runsConceded / wickets) : null,
    catches: lines.reduce((total, line) => total + line.catches, 0),
    stumpings: lines.reduce((total, line) => total + line.stumpings, 0),
    runOuts: lines.reduce((total, line) => total + line.runOuts, 0),
    playerOfMatchAwards: lines.filter((line) => line.playerOfMatch).length,
  };
}

export function footballCareer(lines: readonly FootballLine[]) {
  const goals = lines.reduce((total, line) => total + line.goals, 0);
  return {
    matches: lines.length,
    starts: lines.filter((line) => line.started).length,
    wins: lines.filter((line) => line.result === 'W').length,
    draws: lines.filter((line) => line.result === 'D').length,
    losses: lines.filter((line) => line.result === 'L').length,
    goals,
    assists: lines.reduce((total, line) => total + line.assists, 0),
    goalsPerMatch: lines.length ? round(goals / lines.length) : null,
    yellowCards: lines.reduce((total, line) => total + line.yellowCards, 0),
    redCards: lines.reduce((total, line) => total + line.redCards, 0),
    cleanSheets: lines.filter((line) => line.cleanSheet).length,
  };
}

/** Totals for each tournament, newest first, using the same career maths. */
export function byTournament<T extends MatchContext, R>(
  lines: readonly T[],
  career: (lines: readonly T[]) => R,
) {
  const groups = new Map<string, { tournament: T['tournament']; team: T['team']; lines: T[] }>();
  for (const line of lines) {
    const group = groups.get(line.tournament.slug) ?? {
      tournament: line.tournament,
      team: line.team,
      lines: [] as T[],
    };
    group.lines.push(line);
    groups.set(line.tournament.slug, group);
  }
  return [...groups.values()].map((group) => ({
    tournament: group.tournament,
    team: group.team,
    totals: career(group.lines),
  }));
}

/** Six digits, never starting with zero, so the ID reads the same typed or spoken. */
export function randomProfileDigits(random: () => number = Math.random) {
  return String(100000 + Math.floor(random() * 900000));
}

export const sportPrefix = (sportCode: string) => (sportCode === 'football' ? 'FB' : 'CR');

/** Accepts "CR-482193", "cr482193", "CR 482193" or just "482193". */
export function parseProfileCode(value: string) {
  const match = /^\s*(cr|fb)?[\s-]*(\d{6})\s*$/i.exec(value);
  if (!match) return null;
  return { prefix: match[1]?.toUpperCase() ?? null, digits: match[2]! };
}
