import {
  rebuild,
  type CricketEvent,
  type CricketState,
  type MatchSettings,
  type TeamSide,
} from './index.js';

export const rankingKeys = ['POINTS', 'WINS', 'NRR', 'RUN_RATE', 'NAME'] as const;
export type RankingKey = (typeof rankingKeys)[number];

export type StandingsConfig = {
  pointsForWin: number;
  pointsForTie: number;
  pointsForNoResult: number;
  pointsForLoss: number;
  walkoverWinPoints: number;
  walkoverLossPoints: number;
  walkoverCountsAsPlayed: boolean;
  qualificationPlaces: number;
  rankingPriority: RankingKey[];
};

export const defaultStandingsConfig: StandingsConfig = {
  pointsForWin: 2,
  pointsForTie: 1,
  pointsForNoResult: 1,
  pointsForLoss: 0,
  walkoverWinPoints: 2,
  walkoverLossPoints: 0,
  walkoverCountsAsPlayed: true,
  qualificationPlaces: 4,
  rankingPriority: ['POINTS', 'WINS', 'NRR', 'NAME'],
};

export type TournamentMatchSource = {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  status: string;
  walkoverTeamId?: string | null;
  events: CricketEvent[];
  settings: MatchSettings;
  playerOfMatchId?: string | null;
};

export type MatchOutcome =
  | {
      kind: 'WIN';
      winnerTeamId: string;
      loserTeamId: string;
      walkover: boolean;
      state: CricketState;
    }
  | { kind: 'TIE'; walkover: false; state: CricketState }
  | { kind: 'NO_RESULT'; walkover: false; state: CricketState }
  | { kind: 'INCOMPLETE'; reason: string; walkover: false; state: CricketState };

export type TeamStanding = {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResults: number;
  points: number;
  runsFor: number;
  runsAgainst: number;
  legalBallsFor: number;
  legalBallsAgainst: number;
  nrr: number;
  runRate: number;
  rank: number;
  qualificationStatus: 'QUALIFIED' | 'ELIMINATED' | 'PENDING';
};

export type PlayerStatistic = {
  playerId: string;
  teamId: string | null;
  matches: number;
  runs: number;
  innings: number;
  notOuts: number;
  highestScore: number;
  battingAverage: number | null;
  strikeRate: number;
  fours: number;
  sixes: number;
  wickets: number;
  bowlingAverage: number | null;
  economy: number;
  bowlingStrikeRate: number | null;
  bestBowlingWickets: number;
  bestBowlingRuns: number;
  maidens: number;
  catches: number;
  stumpings: number;
  runOuts: number;
  playerOfMatchAwards: number;
  ballsFaced: number;
  ballsBowled: number;
  runsConceded: number;
};

const sideTeam = (source: TournamentMatchSource, side: TeamSide) =>
  side === 'A' ? source.homeTeamId : source.awayTeamId;

export function deriveMatchOutcome(source: TournamentMatchSource): MatchOutcome {
  const state = rebuild(source.events, source.settings);
  if (source.walkoverTeamId) {
    const loser =
      source.walkoverTeamId === source.homeTeamId ? source.awayTeamId : source.homeTeamId;
    if (![source.homeTeamId, source.awayTeamId].includes(source.walkoverTeamId))
      return {
        kind: 'INCOMPLETE',
        reason: 'Walkover winner is not a match participant.',
        walkover: false,
        state,
      };
    return {
      kind: 'WIN',
      winnerTeamId: source.walkoverTeamId,
      loserTeamId: loser,
      walkover: true,
      state,
    };
  }
  if (source.status === 'ABANDONED' || state.status === 'ABANDONED')
    return { kind: 'NO_RESULT', walkover: false, state };
  if (!['COMPLETED', 'FINAL'].includes(source.status) && state.status !== 'COMPLETED')
    return {
      kind: 'INCOMPLETE',
      reason: 'Match has not been completed.',
      walkover: false,
      state,
    };
  const first = state.innings[0];
  const second = state.innings[1];
  if (!first || !second)
    return {
      kind: 'INCOMPLETE',
      reason: 'Both innings are required for an on-field result.',
      walkover: false,
      state,
    };
  if (!first.ended || (!second.ended && second.score <= first.score))
    return {
      kind: 'INCOMPLETE',
      reason: 'An innings is still incomplete.',
      walkover: false,
      state,
    };
  if (first.score === second.score) return { kind: 'TIE', walkover: false, state };
  const winnerSide = first.score > second.score ? first.batting : second.batting;
  const loserSide: TeamSide = winnerSide === 'A' ? 'B' : 'A';
  return {
    kind: 'WIN',
    winnerTeamId: sideTeam(source, winnerSide),
    loserTeamId: sideTeam(source, loserSide),
    walkover: false,
    state,
  };
}

function emptyStanding(teamId: string): TeamStanding {
  return {
    teamId,
    played: 0,
    won: 0,
    lost: 0,
    tied: 0,
    noResults: 0,
    points: 0,
    runsFor: 0,
    runsAgainst: 0,
    legalBallsFor: 0,
    legalBallsAgainst: 0,
    nrr: 0,
    runRate: 0,
    rank: 0,
    qualificationStatus: 'PENDING',
  };
}

function nrrBalls(state: CricketState, inningsIndex: number): number {
  const innings = state.innings[inningsIndex];
  if (!innings) return 0;
  return innings.wickets >= 10
    ? state.settings.overs * state.settings.ballsPerOver
    : innings.legalBalls;
}

function addNrr(
  row: TeamStanding,
  opponent: TeamStanding,
  state: CricketState,
  inningsIndex: number,
) {
  const innings = state.innings[inningsIndex];
  if (!innings) return;
  const balls = nrrBalls(state, inningsIndex);
  row.runsFor += innings.score;
  row.legalBallsFor += balls;
  opponent.runsAgainst += innings.score;
  opponent.legalBallsAgainst += balls;
}

function compareRows(left: TeamStanding, right: TeamStanding, priority: RankingKey[]): number {
  for (const key of priority) {
    const value =
      key === 'POINTS'
        ? right.points - left.points
        : key === 'WINS'
          ? right.won - left.won
          : key === 'NRR'
            ? right.nrr - left.nrr
            : key === 'RUN_RATE'
              ? right.runRate - left.runRate
              : left.teamId.localeCompare(right.teamId);
    if (Math.abs(value) > 1e-12) return value;
  }
  return left.teamId.localeCompare(right.teamId);
}

export function calculateStandings(
  teamIds: readonly string[],
  matches: readonly TournamentMatchSource[],
  config: StandingsConfig = defaultStandingsConfig,
): TeamStanding[] {
  const rows = new Map(teamIds.map((teamId) => [teamId, emptyStanding(teamId)]));
  for (const source of matches) {
    const home = rows.get(source.homeTeamId) ?? emptyStanding(source.homeTeamId);
    const away = rows.get(source.awayTeamId) ?? emptyStanding(source.awayTeamId);
    rows.set(home.teamId, home);
    rows.set(away.teamId, away);
    const outcome = deriveMatchOutcome(source);
    if (outcome.kind === 'INCOMPLETE') continue;
    if (outcome.kind === 'WIN' && outcome.walkover) {
      if (config.walkoverCountsAsPlayed) {
        home.played++;
        away.played++;
      }
      const winner = rows.get(outcome.winnerTeamId)!;
      const loser = rows.get(outcome.loserTeamId)!;
      winner.won++;
      loser.lost++;
      winner.points += config.walkoverWinPoints;
      loser.points += config.walkoverLossPoints;
      continue;
    }
    home.played++;
    away.played++;
    if (outcome.kind === 'NO_RESULT') {
      home.noResults++;
      away.noResults++;
      home.points += config.pointsForNoResult;
      away.points += config.pointsForNoResult;
      continue;
    }
    if (outcome.kind === 'TIE') {
      home.tied++;
      away.tied++;
      home.points += config.pointsForTie;
      away.points += config.pointsForTie;
    } else {
      const winner = rows.get(outcome.winnerTeamId)!;
      const loser = rows.get(outcome.loserTeamId)!;
      winner.won++;
      loser.lost++;
      winner.points += config.pointsForWin;
      loser.points += config.pointsForLoss;
    }
    for (let index = 0; index < outcome.state.innings.length; index++) {
      const innings = outcome.state.innings[index];
      const batting = rows.get(sideTeam(source, innings.batting))!;
      const fielding = innings.batting === 'A' ? away : home;
      addNrr(batting, fielding, outcome.state, index);
    }
  }
  for (const row of rows.values()) {
    const ballsPerOver = matches[0]?.settings.ballsPerOver ?? 6;
    const forRate = row.legalBallsFor ? (row.runsFor * ballsPerOver) / row.legalBallsFor : 0;
    const againstRate = row.legalBallsAgainst
      ? (row.runsAgainst * ballsPerOver) / row.legalBallsAgainst
      : 0;
    row.runRate = forRate;
    row.nrr = forRate - againstRate;
  }
  const sorted = [...rows.values()].sort((a, b) => compareRows(a, b, config.rankingPriority));
  sorted.forEach((row, index) => {
    row.rank = index + 1;
    row.qualificationStatus =
      row.played === 0
        ? 'PENDING'
        : index < config.qualificationPlaces
          ? 'QUALIFIED'
          : 'ELIMINATED';
  });
  return sorted;
}

type MutablePlayer = PlayerStatistic & { outs: number; seenMatches: Set<string> };

function emptyPlayer(playerId: string): MutablePlayer {
  return {
    playerId,
    teamId: null,
    matches: 0,
    runs: 0,
    innings: 0,
    notOuts: 0,
    highestScore: 0,
    battingAverage: null,
    strikeRate: 0,
    fours: 0,
    sixes: 0,
    wickets: 0,
    bowlingAverage: null,
    economy: 0,
    bowlingStrikeRate: null,
    bestBowlingWickets: 0,
    bestBowlingRuns: 0,
    maidens: 0,
    catches: 0,
    stumpings: 0,
    runOuts: 0,
    playerOfMatchAwards: 0,
    ballsFaced: 0,
    ballsBowled: 0,
    runsConceded: 0,
    outs: 0,
    seenMatches: new Set(),
  };
}

function fielders(payload: Record<string, unknown>): string[] {
  const values = [
    typeof payload.fielderId === 'string' ? payload.fielderId : null,
    typeof payload.fielder === 'string' ? payload.fielder : null,
    ...(Array.isArray(payload.fielders)
      ? payload.fielders.filter((item): item is string => typeof item === 'string')
      : []),
  ];
  return [...new Set(values.filter((item): item is string => Boolean(item)))];
}

export function calculatePlayerStatistics(
  matches: readonly TournamentMatchSource[],
): PlayerStatistic[] {
  const players = new Map<string, MutablePlayer>();
  const get = (playerId: string) => {
    const row = players.get(playerId) ?? emptyPlayer(playerId);
    players.set(playerId, row);
    return row;
  };
  for (const source of matches) {
    const outcome = deriveMatchOutcome(source);
    if (outcome.kind === 'INCOMPLETE' || outcome.walkover) continue;
    for (const innings of outcome.state.innings) {
      const battingTeamId = sideTeam(source, innings.batting);
      const bowlingTeamId = innings.batting === 'A' ? source.awayTeamId : source.homeTeamId;
      for (const [playerId, batter] of Object.entries(innings.batters)) {
        const row = get(playerId);
        row.teamId = battingTeamId;
        row.seenMatches.add(source.id);
        row.runs += batter.runs;
        row.ballsFaced += batter.balls;
        row.innings++;
        row.fours += batter.fours;
        row.sixes += batter.sixes;
        row.highestScore = Math.max(row.highestScore, batter.runs);
        if (batter.out) row.outs++;
        else row.notOuts++;
      }
      for (const [playerId, bowler] of Object.entries(innings.bowlers)) {
        const row = get(playerId);
        row.teamId = bowlingTeamId;
        row.seenMatches.add(source.id);
        row.wickets += bowler.wickets;
        row.ballsBowled += bowler.legalBalls;
        row.runsConceded += bowler.runs;
        row.maidens += bowler.maidens;
        if (
          bowler.wickets > row.bestBowlingWickets ||
          (bowler.wickets === row.bestBowlingWickets &&
            (row.bestBowlingWickets === 0 || bowler.runs < row.bestBowlingRuns))
        ) {
          row.bestBowlingWickets = bowler.wickets;
          row.bestBowlingRuns = bowler.runs;
        }
      }
    }
    for (const event of source.events) {
      if (event.type !== 'RECORD_DELIVERY' || typeof event.payload.wicket !== 'string') continue;
      const ids = fielders(event.payload);
      for (const playerId of ids) {
        const row = get(playerId);
        row.seenMatches.add(source.id);
        if (event.payload.wicket === 'CAUGHT') row.catches++;
        else if (event.payload.wicket === 'STUMPED') row.stumpings++;
        else if (event.payload.wicket === 'RUN_OUT') row.runOuts++;
      }
    }
    if (source.playerOfMatchId) {
      const row = get(source.playerOfMatchId);
      row.seenMatches.add(source.id);
      row.playerOfMatchAwards++;
    }
  }
  return [...players.values()]
    .map(({ outs, seenMatches, ...row }) => ({
      ...row,
      matches: seenMatches.size,
      battingAverage: outs ? row.runs / outs : null,
      strikeRate: row.ballsFaced ? (row.runs * 100) / row.ballsFaced : 0,
      bowlingAverage: row.wickets ? row.runsConceded / row.wickets : null,
      economy: row.ballsBowled ? (row.runsConceded * 6) / row.ballsBowled : 0,
      bowlingStrikeRate: row.wickets ? row.ballsBowled / row.wickets : null,
    }))
    .sort(
      (a, b) => b.runs - a.runs || b.wickets - a.wickets || a.playerId.localeCompare(b.playerId),
    );
}
