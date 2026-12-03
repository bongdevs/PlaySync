import type { SportModuleDescriptor } from '@playsync/sports-core';

export const cricketModuleDescriptor: SportModuleDescriptor = {
  code: 'cricket',
  displayName: 'Cricket',
  eventSchemaVersion: 1,
};

export type TeamSide = 'A' | 'B';
export type WicketKind =
  | 'BOWLED'
  | 'CAUGHT'
  | 'LBW'
  | 'RUN_OUT'
  | 'STUMPED'
  | 'HIT_WICKET'
  | 'RETIRED_OUT'
  | 'OBSTRUCTING_THE_FIELD'
  | 'TIMED_OUT';
export type CommandType =
  | 'START_MATCH'
  | 'RECORD_TOSS'
  | 'CONFIRM_PLAYING_XI'
  | 'START_INNINGS'
  | 'SELECT_OPENING_BATTERS'
  | 'SELECT_BOWLER'
  | 'RECORD_DELIVERY'
  | 'RECORD_LEGAL_DELIVERY'
  | 'RECORD_BATTER_RUNS'
  | 'RECORD_BYE'
  | 'RECORD_LEG_BYE'
  | 'RECORD_WIDE'
  | 'RECORD_NO_BALL'
  | 'RECORD_PENALTY_RUNS'
  | 'RECORD_WICKET'
  | 'END_OVER'
  | 'SWAP_STRIKE'
  | 'CHANGE_BOWLER'
  | 'RETIRE_BATTER'
  | 'RESUME_BATTER'
  | 'END_INNINGS'
  | 'ABANDON_MATCH'
  | 'COMPLETE_MATCH'
  | 'SET_PLAYER_OF_MATCH'
  | 'REVERSE_EVENT'
  | 'CORRECT_EVENT';

export type MatchSettings = {
  overs: number;
  ballsPerOver?: number;
  maxOversPerBowler?: number;
  powerplayOvers?: number;
  superOver?: boolean;
  points?: { win?: number; tie?: number; loss?: number; noResult?: number };
};
export type BatterStats = {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
};
export type BowlerStats = {
  runs: number;
  wickets: number;
  legalBalls: number;
  wides: number;
  noBalls: number;
  maidens: number;
  currentOverRuns: number;
};
export type Partnership = { runs: number; balls: number; batters: [string, string] };
export type InningsState = {
  batting: TeamSide;
  score: number;
  wickets: number;
  legalBalls: number;
  striker?: string;
  nonStriker?: string;
  bowler?: string;
  batters: Record<string, BatterStats>;
  bowlers: Record<string, BowlerStats>;
  extras: { wides: number; noBalls: number; byes: number; legByes: number; penalty: number };
  partnerships: Partnership[];
  currentPartnership?: Partnership;
  lastOver: string[];
  /** Set when an over ends, so `lastOver` shows it until the first ball of the next over. */
  overComplete?: boolean;
  fallOfWickets: Array<{ wicket: number; score: number; batter: string; ball: number }>;
  ended: boolean;
};
export type CricketState = {
  status: 'CREATED' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
  settings: Required<Pick<MatchSettings, 'overs' | 'ballsPerOver'>> & MatchSettings;
  toss?: { winner: TeamSide; decision: 'BAT' | 'BOWL' };
  playingXi: Partial<Record<TeamSide, string[]>>;
  innings: InningsState[];
  currentInnings?: number;
  result?: { winner?: TeamSide; tie?: boolean; noResult?: boolean; margin?: string };
  /** Player of the match chosen by the scorer; the organizer can still override it. */
  playerOfMatch?: string;
  version: number;
  processedCommands: Record<string, number>;
};
export type CricketEvent = {
  sequence: number;
  id: string;
  commandId: string;
  type: CommandType;
  version: number;
  payload: Record<string, unknown>;
  occurredAt: string;
};
export type CricketCommand = {
  commandId: string;
  expectedVersion: number;
  type: CommandType;
  payload?: Record<string, unknown>;
};

const side = (value: unknown): TeamSide => (value === 'B' ? 'B' : 'A');
const text = (value: unknown, name: string) => {
  if (typeof value !== 'string' || !value) throw new Error(`${name} is required.`);
  return value;
};
const innings = (batting: TeamSide): InningsState => ({
  batting,
  score: 0,
  wickets: 0,
  legalBalls: 0,
  batters: {},
  bowlers: {},
  extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
  partnerships: [],
  lastOver: [],
  fallOfWickets: [],
  ended: false,
});

export function createInitialState(settings: MatchSettings): CricketState {
  if (!Number.isInteger(settings.overs) || settings.overs < 1)
    throw new Error('Overs must be positive.');
  const ballsPerOver = settings.ballsPerOver ?? 6;
  if (!Number.isInteger(ballsPerOver) || ballsPerOver < 1)
    throw new Error('Balls per over must be positive.');
  return {
    status: 'CREATED',
    settings: { ...settings, overs: settings.overs, ballsPerOver },
    playingXi: {},
    innings: [],
    version: 0,
    processedCommands: {},
  };
}

function current(state: CricketState): InningsState {
  if (state.currentInnings === undefined || !state.innings[state.currentInnings])
    throw new Error('An innings is not active.');
  return state.innings[state.currentInnings];
}
function ensureBatter(i: InningsState, id: string) {
  i.batters[id] ??= { runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
}
function ensureBowler(i: InningsState, id: string) {
  i.bowlers[id] ??= {
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    wides: 0,
    noBalls: 0,
    maidens: 0,
    currentOverRuns: 0,
  };
}
function rotate(i: InningsState) {
  const s = i.striker;
  i.striker = i.nonStriker;
  i.nonStriker = s;
}

function deriveResult(state: CricketState): CricketState['result'] {
  const [first, second] = state.innings;
  if (!first || !second) return { noResult: true };
  if (first.score === second.score) return { tie: true };
  if (second.score > first.score) {
    const remaining = Math.max(0, 10 - second.wickets);
    return {
      winner: second.batting,
      margin: `${remaining} wicket${remaining === 1 ? '' : 's'}`,
    };
  }
  const runs = first.score - second.score;
  return { winner: first.batting, margin: `${runs} run${runs === 1 ? '' : 's'}` };
}

export function reduce(state: CricketState, event: CricketEvent): CricketState {
  const next: CricketState = structuredClone(state);
  const p = event.payload;
  switch (event.type) {
    case 'START_MATCH':
      next.status = 'LIVE';
      break;
    case 'RECORD_TOSS':
      next.toss = { winner: side(p.winner), decision: p.decision === 'BOWL' ? 'BOWL' : 'BAT' };
      break;
    case 'CONFIRM_PLAYING_XI':
      next.playingXi[side(p.team)] = (p.players as string[]).slice();
      break;
    case 'START_INNINGS':
      next.innings.push(innings(side(p.batting)));
      next.currentInnings = next.innings.length - 1;
      break;
    case 'SELECT_OPENING_BATTERS': {
      const i = current(next);
      i.striker = text(p.striker, 'striker');
      i.nonStriker = text(p.nonStriker, 'nonStriker');
      ensureBatter(i, i.striker);
      ensureBatter(i, i.nonStriker);
      i.currentPartnership = { runs: 0, balls: 0, batters: [i.striker, i.nonStriker] };
      break;
    }
    case 'SELECT_BOWLER': {
      const i = current(next);
      i.bowler = text(p.bowler, 'bowler');
      ensureBowler(i, i.bowler);
      break;
    }
    case 'CHANGE_BOWLER': {
      const i = current(next);
      i.bowler = text(p.bowler, 'bowler');
      ensureBowler(i, i.bowler);
      break;
    }
    case 'RECORD_DELIVERY': {
      const i = current(next);
      if (!i.striker || !i.nonStriker || !i.bowler)
        throw new Error('Select batters and bowler first.');
      const runs = Number(p.runs ?? 0);
      if (!Number.isInteger(runs) || runs < 0)
        throw new Error('Runs must be a non-negative integer.');
      const wides = Number(p.wides ?? 0),
        noBall = Boolean(p.noBall),
        byes = Number(p.byes ?? 0),
        legByes = Number(p.legByes ?? 0),
        penalty = Number(p.penalty ?? 0);
      if ([wides, byes, legByes, penalty].some((v) => !Number.isInteger(v) || v < 0))
        throw new Error('Extras must be non-negative integers.');
      ensureBatter(i, i.striker);
      ensureBowler(i, i.bowler);
      if (i.overComplete) {
        i.lastOver = [];
        i.overComplete = false;
      }
      const bowler = i.bowlers[i.bowler];
      const batterId = i.striker;
      const batter = i.batters[batterId];
      const legal = wides === 0 && !noBall;
      const total = runs + wides + (noBall ? 1 : 0) + byes + legByes + penalty;
      i.score += total;
      i.extras.wides += wides;
      i.extras.noBalls += noBall ? 1 : 0;
      i.extras.byes += byes;
      i.extras.legByes += legByes;
      i.extras.penalty += penalty;
      const conceded = total - penalty - byes - legByes;
      bowler.runs += conceded;
      bowler.currentOverRuns += conceded;
      bowler.wides += wides;
      bowler.noBalls += noBall ? 1 : 0;
      batter.runs += runs;
      batter.fours += runs === 4 ? 1 : 0;
      batter.sixes += runs === 6 ? 1 : 0;
      const legalLabel = byes ? `${byes}B` : legByes ? `${legByes}LB` : `${runs}`;
      if (legal) {
        i.legalBalls++;
        bowler.legalBalls++;
        batter.balls++;
        i.lastOver.push(`${legalLabel}${p.wicket ? 'W' : ''}`);
      } else
        i.lastOver.push(
          `${noBall ? `${runs + byes + legByes}NB` : `${wides}WD`}${p.wicket ? 'W' : ''}`,
        );
      if (i.currentPartnership) {
        i.currentPartnership.runs += total;
        if (legal) i.currentPartnership.balls++;
      }
      // Runs the batters actually ran decide the strike: off the bat, byes, leg byes and any
      // runs taken on top of a wide.
      const ran = runs + byes + legByes + Math.max(0, wides - 1);
      if (ran % 2 === 1) rotate(i);
      if (p.wicket) {
        const kind = text(p.wicket, 'wicket') as WicketKind;
        // A run-out can dismiss either batter; after the runs are taken the dismissed batter
        // is whoever was at the named end, so look them up by id.
        const outId =
          kind === 'RUN_OUT' && typeof p.outBatter === 'string' && i.batters[p.outBatter]
            ? p.outBatter
            : batterId;
        i.batters[outId].out = true;
        i.wickets++;
        bowler.wickets +=
          kind === 'RUN_OUT' || kind === 'RETIRED_OUT' || kind === 'TIMED_OUT' ? 0 : 1;
        i.fallOfWickets.push({
          wicket: i.wickets,
          score: i.score,
          batter: outId,
          ball: i.legalBalls,
        });
        if (i.currentPartnership) {
          i.partnerships.push(i.currentPartnership);
          i.currentPartnership = undefined;
        }
        // Except for a run-out, the incoming batter takes strike.
        if (kind === 'RUN_OUT') {
          if (i.striker === outId) i.striker = undefined;
          else if (i.nonStriker === outId) i.nonStriker = undefined;
        } else {
          if (i.nonStriker === outId) i.nonStriker = i.striker;
          i.striker = undefined;
        }
      }
      if (legal && i.legalBalls % next.settings.ballsPerOver === 0) {
        if (bowler.currentOverRuns === 0) bowler.maidens++;
        bowler.currentOverRuns = 0;
        i.overComplete = true;
        rotate(i);
      }
      if (
        i.legalBalls >= next.settings.overs * next.settings.ballsPerOver ||
        i.wickets >= 10 ||
        (next.currentInnings === 1 && next.innings[0] && i.score > next.innings[0].score)
      )
        i.ended = true;
      break;
    }
    case 'END_OVER': {
      const i = current(next);
      if (i.legalBalls % next.settings.ballsPerOver !== 0) throw new Error('Over is not complete.');
      rotate(i);
      break;
    }
    case 'SWAP_STRIKE':
      rotate(current(next));
      break;
    case 'RETIRE_BATTER': {
      const i = current(next);
      const batter = text(p.batter, 'batter');
      ensureBatter(i, batter);
      i.batters[batter].out = false;
      if (i.currentPartnership && (i.striker === batter || i.nonStriker === batter)) {
        i.partnerships.push(i.currentPartnership);
        i.currentPartnership = undefined;
      }
      if (i.striker === batter) i.striker = undefined;
      if (i.nonStriker === batter) i.nonStriker = undefined;
      break;
    }
    case 'RESUME_BATTER': {
      const i = current(next);
      const batter = text(p.batter, 'batter');
      if (!i.striker) i.striker = batter;
      else if (!i.nonStriker) i.nonStriker = batter;
      ensureBatter(i, batter);
      if (i.striker && i.nonStriker && !i.currentPartnership)
        i.currentPartnership = { runs: 0, balls: 0, batters: [i.striker, i.nonStriker] };
      break;
    }
    case 'END_INNINGS':
      current(next).ended = true;
      break;
    case 'ABANDON_MATCH':
      next.status = 'ABANDONED';
      break;
    case 'COMPLETE_MATCH':
      next.status = 'COMPLETED';
      next.result ??= deriveResult(next);
      break;
    case 'SET_PLAYER_OF_MATCH':
      if (typeof p.player === 'string' && p.player) next.playerOfMatch = p.player;
      else delete next.playerOfMatch;
      break;
    case 'REVERSE_EVENT':
      break;
    case 'CORRECT_EVENT':
      break;
  }
  next.version = event.sequence;
  next.processedCommands[event.commandId] = event.sequence;
  return next;
}

export function executeCommand(
  state: CricketState,
  command: CricketCommand,
): { state: CricketState; event?: CricketEvent } {
  if (state.processedCommands[command.commandId]) return { state };
  if (command.expectedVersion !== state.version) throw new Error('MATCH_VERSION_CONFLICT');
  const aliases: Partial<Record<CommandType, Record<string, unknown>>> = {
    RECORD_LEGAL_DELIVERY: {},
    RECORD_BATTER_RUNS: {},
    RECORD_BYE: { byes: command.payload?.runs ?? 0, runs: 0 },
    RECORD_LEG_BYE: { legByes: command.payload?.runs ?? 0, runs: 0 },
    RECORD_WIDE: { wides: command.payload?.runs ?? 1, runs: 0 },
    RECORD_NO_BALL: { noBall: true },
    RECORD_PENALTY_RUNS: { penalty: command.payload?.runs ?? 0, runs: 0 },
    RECORD_WICKET: { wicket: command.payload?.wicket },
  };
  const normalizedType = aliases[command.type] ? 'RECORD_DELIVERY' : command.type;
  const p = aliases[command.type]
    ? { ...(command.payload ?? {}), ...aliases[command.type] }
    : (command.payload ?? {});
  if (normalizedType === 'RECORD_DELIVERY' && state.currentInnings === undefined)
    throw new Error('An innings is not active.');
  if (command.type === 'START_INNINGS' && state.innings.length >= 2)
    throw new Error('Only two innings are supported.');
  const event: CricketEvent = {
    sequence: state.version + 1,
    id: `cricket-${state.version + 1}`,
    commandId: command.commandId,
    type: normalizedType,
    version: 1,
    payload: p,
    occurredAt: new Date().toISOString(),
  };
  return { state: reduce(state, event), event };
}

export function rebuild(events: readonly CricketEvent[], settings: MatchSettings): CricketState {
  const ordered = [...events].sort((left, right) => left.sequence - right.sequence);
  const reversed = new Set<number>();
  for (const event of ordered) {
    if (event.type === 'REVERSE_EVENT') {
      const target = Number(event.payload.targetSequence);
      if (Number.isInteger(target) && target > 0) reversed.add(target);
    }
  }
  const state = ordered
    .filter((event) => event.type !== 'REVERSE_EVENT' && !reversed.has(event.sequence))
    .reduce((current, event) => reduce(current, event), createInitialState(settings));
  for (const event of ordered) state.processedCommands[event.commandId] = event.sequence;
  state.version = ordered.at(-1)?.sequence ?? 0;
  return state;
}

export function reverse(
  events: readonly CricketEvent[],
  commandId: string,
  settings: MatchSettings,
): CricketEvent[] {
  void settings;
  const target = events.find((event) => event.commandId === commandId);
  if (!target) throw new Error('EVENT_NOT_FOUND');
  return [
    ...events,
    {
      sequence: events.length + 1,
      id: `cricket-${events.length + 1}`,
      commandId: `reverse:${commandId}`,
      type: 'REVERSE_EVENT',
      version: 1,
      payload: { targetSequence: target.sequence },
      occurredAt: new Date().toISOString(),
    },
  ];
}

export function correct(
  events: readonly CricketEvent[],
  targetSequence: number,
  replacement: CricketCommand,
  settings: MatchSettings,
): CricketEvent[] {
  void settings;
  if (!events.some((event) => event.sequence === targetSequence))
    throw new Error('EVENT_NOT_FOUND');
  const retained = events.filter((event) => event.sequence !== targetSequence);
  const base = rebuild(retained, settings);
  const result = executeCommand(base, { ...replacement, expectedVersion: base.version });
  return [...retained, ...(result.event ? [result.event] : [])].map((event, index) => ({
    ...event,
    sequence: index + 1,
  }));
}

export function project(state: CricketState) {
  const i = state.currentInnings === undefined ? undefined : state.innings[state.currentInnings];
  const overs = i
    ? `${Math.floor(i.legalBalls / state.settings.ballsPerOver)}.${i.legalBalls % state.settings.ballsPerOver}`
    : '0.0';
  const previous = state.innings[0];
  const target = state.currentInnings === 1 && previous ? previous.score + 1 : undefined;
  const oversText = (balls: number) =>
    `${Math.floor(balls / state.settings.ballsPerOver)}.${balls % state.settings.ballsPerOver}`;
  return {
    status: state.status,
    inningsNumber: state.currentInnings === undefined ? 0 : state.currentInnings + 1,
    battingSide: i?.batting,
    inningsEnded: i?.ended ?? false,
    maxOvers: state.settings.overs,
    ballsPerOver: state.settings.ballsPerOver,
    toss: state.toss,
    innings: state.innings.map((entry) => ({
      batting: entry.batting,
      score: entry.score,
      wickets: entry.wickets,
      overs: oversText(entry.legalBalls),
      legalBalls: entry.legalBalls,
      ended: entry.ended,
      striker: entry.striker,
      nonStriker: entry.nonStriker,
      batters: entry.batters,
      bowlers: entry.bowlers,
      extras: entry.extras,
      fallOfWickets: entry.fallOfWickets,
    })),
    score: i?.score ?? 0,
    wickets: i?.wickets ?? 0,
    overs,
    legalBalls: i?.legalBalls ?? 0,
    striker: i?.striker,
    nonStriker: i?.nonStriker,
    currentBowler: i?.bowler,
    batters: i?.batters ?? {},
    bowlers: i?.bowlers ?? {},
    extras: i?.extras,
    partnership: i?.currentPartnership,
    lastOver: i?.lastOver ?? [],
    fallOfWickets: i?.fallOfWickets ?? [],
    runRate: i && i.legalBalls ? (i.score * state.settings.ballsPerOver) / i.legalBalls : 0,
    target,
    requiredRunRate:
      state.status === 'LIVE' &&
      target &&
      i &&
      !i.ended &&
      i.legalBalls < state.settings.overs * state.settings.ballsPerOver
        ? (Math.max(0, target - i.score) * state.settings.ballsPerOver) /
          (state.settings.overs * state.settings.ballsPerOver - i.legalBalls)
        : undefined,
    result: state.result,
    playerOfMatch: state.playerOfMatch,
  };
}

export type CommentaryEntry = {
  sequence: number;
  innings: number;
  over: string;
  batter?: string;
  bowler?: string;
  runs: number;
  label: string;
  wicket?: string;
  /** Fielder credited with a catch, stumping or run-out, when the scorer recorded one. */
  fielder?: string;
  /** The batter dismissed; differs from `batter` when the non-striker is run out. */
  outBatter?: string;
};

/**
 * Builds a newest-first ball-by-ball log from the effective (non-reversed) delivery events.
 * Player identifiers are returned as-is so callers can resolve public display names.
 */
export function commentary(
  events: readonly CricketEvent[],
  settings: MatchSettings,
  limit = 30,
): CommentaryEntry[] {
  const ordered = [...events].sort((left, right) => left.sequence - right.sequence);
  const reversed = new Set<number>();
  for (const event of ordered)
    if (event.type === 'REVERSE_EVENT') reversed.add(Number(event.payload.targetSequence));
  let state = createInitialState(settings);
  const entries: CommentaryEntry[] = [];
  for (const event of ordered) {
    if (event.type === 'REVERSE_EVENT' || reversed.has(event.sequence)) continue;
    const before =
      state.currentInnings === undefined ? undefined : state.innings[state.currentInnings];
    const batter = before?.striker;
    const bowler = before?.bowler;
    try {
      state = reduce(state, event);
    } catch {
      continue;
    }
    if (event.type !== 'RECORD_DELIVERY' || state.currentInnings === undefined) continue;
    const after = state.innings[state.currentInnings];
    const p = event.payload;
    const runs = Number(p.runs ?? 0);
    const wides = Number(p.wides ?? 0);
    const byes = Number(p.byes ?? 0);
    const legByes = Number(p.legByes ?? 0);
    const parts: string[] = [];
    if (wides) parts.push(`${wides} wide${wides === 1 ? '' : 's'}`);
    if (p.noBall) parts.push('no ball');
    if (byes) parts.push(`${byes} bye${byes === 1 ? '' : 's'}`);
    if (legByes) parts.push(`${legByes} leg bye${legByes === 1 ? '' : 's'}`);
    if (runs === 4) parts.push('FOUR');
    else if (runs === 6) parts.push('SIX');
    else if (runs > 0) parts.push(`${runs} run${runs === 1 ? '' : 's'}`);
    if (!parts.length && !p.wicket) parts.push('dot ball');
    const legalAfter = after.legalBalls;
    const legal = !wides && !p.noBall;
    const ballIndex = legal ? legalAfter : legalAfter + 1;
    const overNumber = Math.floor((ballIndex - 1) / state.settings.ballsPerOver);
    const ball = ((ballIndex - 1) % state.settings.ballsPerOver) + 1;
    entries.push({
      sequence: event.sequence,
      innings: state.currentInnings + 1,
      over: `${overNumber}.${ball}`,
      batter,
      bowler,
      runs: runs + wides + (p.noBall ? 1 : 0) + byes + legByes + Number(p.penalty ?? 0),
      label: parts.join(', '),
      wicket: typeof p.wicket === 'string' ? p.wicket : undefined,
      fielder: typeof p.fielder === 'string' ? p.fielder : undefined,
      outBatter: p.wicket
        ? typeof p.outBatter === 'string' && p.wicket === 'RUN_OUT'
          ? p.outBatter
          : batter
        : undefined,
    });
  }
  return entries.reverse().slice(0, limit);
}

export * from './statistics.js';
