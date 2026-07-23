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
  | 'CHANGE_BOWLER'
  | 'RETIRE_BATTER'
  | 'RESUME_BATTER'
  | 'END_INNINGS'
  | 'ABANDON_MATCH'
  | 'COMPLETE_MATCH'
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
  i.bowlers[id] ??= { runs: 0, wickets: 0, legalBalls: 0, wides: 0, noBalls: 0 };
}
function rotate(i: InningsState) {
  const s = i.striker;
  i.striker = i.nonStriker;
  i.nonStriker = s;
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
      const bowler = i.bowlers[i.bowler];
      const batter = i.batters[i.striker];
      const legal = wides === 0 && !noBall;
      const total = runs + wides + (noBall ? 1 : 0) + byes + legByes + penalty;
      i.score += total;
      i.extras.wides += wides;
      i.extras.noBalls += noBall ? 1 : 0;
      i.extras.byes += byes;
      i.extras.legByes += legByes;
      i.extras.penalty += penalty;
      bowler.runs += total - penalty - byes - legByes;
      bowler.wides += wides;
      bowler.noBalls += noBall ? 1 : 0;
      batter.runs += runs;
      batter.fours += runs === 4 ? 1 : 0;
      batter.sixes += runs === 6 ? 1 : 0;
      if (legal) {
        i.legalBalls++;
        bowler.legalBalls++;
        batter.balls++;
        i.lastOver.push(`${runs}${p.wicket ? 'W' : ''}`);
        if (i.currentPartnership) {
          i.currentPartnership.runs += total;
          i.currentPartnership.balls++;
        }
      } else i.lastOver.push(noBall ? `${runs}NB` : `${wides}WD`);
      if (p.wicket) {
        const kind = text(p.wicket, 'wicket') as WicketKind;
        batter.out = true;
        i.wickets++;
        bowler.wickets +=
          kind === 'RUN_OUT' || kind === 'RETIRED_OUT' || kind === 'TIMED_OUT' ? 0 : 1;
        i.fallOfWickets.push({
          wicket: i.wickets,
          score: i.score,
          batter: i.striker,
          ball: i.legalBalls,
        });
        if (i.currentPartnership) {
          i.partnerships.push(i.currentPartnership);
          i.currentPartnership = undefined;
        }
        i.striker = undefined;
      }
      if (runs % 2 === 1) rotate(i);
      if (legal && i.legalBalls % next.settings.ballsPerOver === 0) {
        if (i.currentPartnership) i.partnerships.push(i.currentPartnership);
        i.currentPartnership =
          i.striker && i.nonStriker
            ? { runs: 0, balls: 0, batters: [i.striker, i.nonStriker] }
            : undefined;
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
    case 'RETIRE_BATTER': {
      const i = current(next);
      const batter = text(p.batter, 'batter');
      ensureBatter(i, batter);
      i.batters[batter].out = false;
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
  return events.reduce((state, event) => reduce(state, event), createInitialState(settings));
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
  return {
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
      target && i && i.legalBalls < state.settings.overs * state.settings.ballsPerOver
        ? ((target - i.score) * state.settings.ballsPerOver) /
          (state.settings.overs * state.settings.ballsPerOver - i.legalBalls)
        : undefined,
    result: state.result,
  };
}
