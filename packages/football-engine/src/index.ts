import type { SportModuleDescriptor } from '@playsync/sports-core';

export const footballModuleDescriptor: SportModuleDescriptor = {
  code: 'football',
  displayName: 'Football',
  eventSchemaVersion: 1,
};

export type TeamSide = 'HOME' | 'AWAY';
export type MatchPhase =
  | 'PRE_MATCH'
  | 'FIRST_HALF'
  | 'HALF_TIME'
  | 'SECOND_HALF'
  | 'FULL_TIME'
  | 'EXTRA_TIME_FIRST'
  | 'EXTRA_TIME_BREAK'
  | 'EXTRA_TIME_SECOND'
  | 'SHOOTOUT'
  | 'COMPLETED'
  | 'ABANDONED';
export type FootballEventType =
  | 'CONFIRM_LINEUP'
  | 'START_MATCH'
  | 'START_FIRST_HALF'
  | 'END_FIRST_HALF'
  | 'START_SECOND_HALF'
  | 'END_SECOND_HALF'
  | 'PAUSE_CLOCK'
  | 'RESUME_CLOCK'
  | 'SET_ADDED_TIME'
  | 'RECORD_GOAL'
  | 'RECORD_OWN_GOAL'
  | 'RECORD_PENALTY_GOAL'
  | 'RECORD_MISSED_PENALTY'
  | 'RECORD_ASSIST'
  | 'GIVE_YELLOW_CARD'
  | 'GIVE_SECOND_YELLOW'
  | 'GIVE_RED_CARD'
  | 'SUBSTITUTE_PLAYER'
  | 'START_EXTRA_TIME'
  | 'END_EXTRA_TIME_FIRST'
  | 'START_EXTRA_TIME_SECOND'
  | 'END_EXTRA_TIME'
  | 'START_PENALTY_SHOOTOUT'
  | 'RECORD_SHOOTOUT_ATTEMPT'
  | 'CANCEL_EVENT'
  | 'CORRECT_EVENT'
  | 'ABANDON_MATCH'
  | 'COMPLETE_MATCH'
  | 'RECORD_SHOT'
  | 'RECORD_CORNER'
  | 'RECORD_FOUL'
  | 'RECORD_OFFSIDE';

/** Team match statistics shown on broadcasts and the public match page. */
export type TeamStats = {
  shots: number;
  shotsOnTarget: number;
  corners: number;
  fouls: number;
  offsides: number;
  saves: number;
  yellowCards: number;
  redCards: number;
};
export type Lineup = {
  starters: string[];
  substitutes: string[];
  goalkeeperId?: string;
  captainId?: string;
};

export type FootballSettings = {
  /** Players on the pitch per side: 11 for full football, 5/6/7/9 for small-sided games. */
  playersPerSide?: number;
  regulationMinutes?: number;
  halfMinutes?: number;
  extraTimeEnabled?: boolean;
  extraTimeMinutes?: number;
  penaltyShootoutEnabled?: boolean;
  substitutionLimit?: number;
  squadLimit?: number;
  pointsForWin?: number;
  pointsForDraw?: number;
  pointsForLoss?: number;
  rankingRules?: Array<'POINTS' | 'GOAL_DIFFERENCE' | 'GOALS_FOR' | 'WINS' | 'NAME'>;
  yellowCardsForSuspension?: number;
  redCardSuspensionMatches?: number;
};

export type ResolvedFootballSettings = Required<FootballSettings>;
export type FootballEvent = {
  sequence: number;
  id: string;
  commandId: string;
  type: FootballEventType;
  version: number;
  payload: Record<string, unknown>;
  occurredAt: string;
};
export type ClockSegment = {
  phase: MatchPhase;
  startedAt: string;
  startSecond: number;
  stoppedAt?: string;
  endSecond?: number;
};
export type TimelineItem = {
  sequence: number;
  type: FootballEventType;
  side?: TeamSide;
  playerId?: string;
  relatedPlayerId?: string;
  minute: number;
  /** Playing period the event happened in, used for stoppage-time labels such as 45+2'. */
  phase?: MatchPhase;
  payload: Record<string, unknown>;
};
export type FootballState = {
  status: 'CREATED' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED';
  phase: MatchPhase;
  settings: ResolvedFootballSettings;
  lineups: Partial<Record<TeamSide, Lineup>>;
  score: Record<TeamSide, number>;
  stats: Record<TeamSide, TeamStats>;
  shootout: Record<TeamSide, { scored: number; attempts: number }>;
  clock: {
    elapsedSeconds: number;
    running: boolean;
    segments: ClockSegment[];
    addedTime: Partial<Record<MatchPhase, number>>;
  };
  goals: TimelineItem[];
  cards: TimelineItem[];
  substitutions: TimelineItem[];
  penalties: TimelineItem[];
  timeline: TimelineItem[];
  yellowCards: Record<string, number>;
  sentOff: string[];
  result?: {
    winner?: TeamSide;
    draw: boolean;
    abandoned: boolean;
    decidedBy?: 'REGULATION' | 'EXTRA_TIME' | 'PENALTIES';
  };
  version: number;
};

const defaults: ResolvedFootballSettings = {
  playersPerSide: 11,
  regulationMinutes: 90,
  halfMinutes: 45,
  extraTimeEnabled: true,
  extraTimeMinutes: 30,
  penaltyShootoutEnabled: true,
  substitutionLimit: 5,
  squadLimit: 23,
  pointsForWin: 3,
  pointsForDraw: 1,
  pointsForLoss: 0,
  rankingRules: ['POINTS', 'GOAL_DIFFERENCE', 'GOALS_FOR', 'WINS', 'NAME'],
  yellowCardsForSuspension: 2,
  redCardSuspensionMatches: 1,
};

const integer = (value: unknown, name: string, minimum = 0) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum) throw new Error(`${name} is invalid.`);
  return parsed;
};
const text = (value: unknown, name: string) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required.`);
  return value.trim();
};
const side = (value: unknown): TeamSide => {
  if (value !== 'HOME' && value !== 'AWAY') throw new Error('side must be HOME or AWAY.');
  return value;
};
const other = (value: TeamSide): TeamSide => (value === 'HOME' ? 'AWAY' : 'HOME');
const instant = (value: string) => {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error('occurredAt must be a valid timestamp.');
  return parsed;
};

export function resolveSettings(settings: FootballSettings = {}): ResolvedFootballSettings {
  const resolved = { ...defaults, ...settings };
  for (const [name, minimum] of [
    ['playersPerSide', 3],
    ['regulationMinutes', 2],
    ['halfMinutes', 1],
    ['extraTimeMinutes', 2],
    ['substitutionLimit', 0],
    ['squadLimit', 3],
    ['yellowCardsForSuspension', 1],
    ['redCardSuspensionMatches', 1],
  ] as const)
    integer(resolved[name], name, minimum);
  if (resolved.playersPerSide > 11) throw new Error('playersPerSide cannot exceed 11.');
  if (resolved.squadLimit < resolved.playersPerSide)
    throw new Error('squadLimit must be at least playersPerSide.');
  if (resolved.halfMinutes * 2 !== resolved.regulationMinutes)
    throw new Error('halfMinutes must be half of regulationMinutes.');
  if (new Set(resolved.rankingRules).size !== resolved.rankingRules.length)
    throw new Error('rankingRules must be unique.');
  return resolved;
}

const emptyStats = (): TeamStats => ({
  shots: 0,
  shotsOnTarget: 0,
  corners: 0,
  fouls: 0,
  offsides: 0,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
});

export function createInitialState(settings: FootballSettings = {}): FootballState {
  return {
    status: 'CREATED',
    phase: 'PRE_MATCH',
    settings: resolveSettings(settings),
    lineups: {},
    score: { HOME: 0, AWAY: 0 },
    stats: { HOME: emptyStats(), AWAY: emptyStats() },
    shootout: { HOME: { scored: 0, attempts: 0 }, AWAY: { scored: 0, attempts: 0 } },
    clock: { elapsedSeconds: 0, running: false, segments: [], addedTime: {} },
    goals: [],
    cards: [],
    substitutions: [],
    penalties: [],
    timeline: [],
    yellowCards: {},
    sentOff: [],
    version: 0,
  };
}

export function visibleClockSeconds(
  state: FootballState,
  now: string | number | Date = Date.now(),
) {
  if (!state.clock.running) return state.clock.elapsedSeconds;
  const segment = state.clock.segments.at(-1);
  if (!segment || segment.stoppedAt) return state.clock.elapsedSeconds;
  const nowMs = now instanceof Date ? now.getTime() : typeof now === 'number' ? now : instant(now);
  return Math.max(
    segment.startSecond,
    segment.startSecond + (nowMs - instant(segment.startedAt)) / 1000,
  );
}

/** Regulation end minute of a playing period, or undefined outside one. */
export function periodLimitMinute(
  phase: MatchPhase | undefined,
  settings: Pick<ResolvedFootballSettings, 'halfMinutes' | 'extraTimeMinutes'>,
) {
  const half = settings.halfMinutes;
  if (phase === 'FIRST_HALF') return half;
  if (phase === 'SECOND_HALF') return half * 2;
  if (phase === 'EXTRA_TIME_FIRST') return half * 2 + settings.extraTimeMinutes / 2;
  if (phase === 'EXTRA_TIME_SECOND') return half * 2 + settings.extraTimeMinutes;
  return undefined;
}

/** Broadcast-style minute: 23', or 45+2' in stoppage time. */
export function minuteLabel(
  minute: number,
  phase: MatchPhase | undefined,
  settings: Pick<ResolvedFootballSettings, 'halfMinutes' | 'extraTimeMinutes'>,
) {
  const limit = periodLimitMinute(phase, settings);
  return limit !== undefined && minute > limit ? `${limit}+${minute - limit}'` : `${minute}'`;
}

export function formatClock(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function phaseStartSecond(state: FootballState, phase: MatchPhase) {
  if (phase === 'SECOND_HALF') return state.settings.halfMinutes * 60;
  if (phase === 'EXTRA_TIME_FIRST') return state.settings.regulationMinutes * 60;
  if (phase === 'EXTRA_TIME_SECOND')
    return (state.settings.regulationMinutes + state.settings.extraTimeMinutes / 2) * 60;
  return phase === 'FIRST_HALF' ? 0 : state.clock.elapsedSeconds;
}

function startClock(state: FootballState, event: FootballEvent, phase: MatchPhase) {
  if (state.clock.running) throw new Error('Clock is already running.');
  const startSecond = Math.max(state.clock.elapsedSeconds, phaseStartSecond(state, phase));
  state.phase = phase;
  state.status = 'LIVE';
  state.clock.elapsedSeconds = startSecond;
  state.clock.running = true;
  state.clock.segments.push({ phase, startedAt: event.occurredAt, startSecond });
}

function stopClock(state: FootballState, event: FootballEvent) {
  if (!state.clock.running) throw new Error('Clock is not running.');
  const segment = state.clock.segments.at(-1);
  if (!segment) throw new Error('Running clock segment is missing.');
  const endSecond = visibleClockSeconds(state, event.occurredAt);
  segment.stoppedAt = event.occurredAt;
  segment.endSecond = endSecond;
  state.clock.elapsedSeconds = endSecond;
  state.clock.running = false;
}

function requireLive(state: FootballState) {
  if (!['LIVE', 'PAUSED'].includes(state.status)) throw new Error('Match is not live.');
}

function item(state: FootballState, event: FootballEvent, payload = event.payload): TimelineItem {
  const result: TimelineItem = {
    sequence: event.sequence,
    type: event.type,
    minute: Math.floor(visibleClockSeconds(state, event.occurredAt) / 60) + 1,
    phase: state.phase,
    payload: { ...payload },
  };
  if (payload.side !== undefined) result.side = side(payload.side);
  if (payload.playerId !== undefined) result.playerId = text(payload.playerId, 'playerId');
  if (payload.relatedPlayerId !== undefined)
    result.relatedPlayerId = text(payload.relatedPlayerId, 'relatedPlayerId');
  return result;
}

function assertRostered(state: FootballState, team: TeamSide, playerId: string) {
  const lineup = state.lineups[team];
  if (!lineup || ![...lineup.starters, ...lineup.substitutes].includes(playerId))
    throw new Error('Player is not in the confirmed lineup.');
}

function goal(state: FootballState, event: FootballEvent, ownGoal = false) {
  requireLive(state);
  const playerSide = side(event.payload.side);
  const playerId = text(event.payload.playerId, 'playerId');
  assertRostered(state, playerSide, playerId);
  const scoringSide = ownGoal ? other(playerSide) : playerSide;
  state.score[scoringSide]++;
  if (!ownGoal) {
    state.stats[scoringSide].shots++;
    state.stats[scoringSide].shotsOnTarget++;
  }
  const entry = item(state, event, { ...event.payload, side: scoringSide, playerSide });
  state.goals.push(entry);
  state.timeline.push(entry);
}

export function reduce(state: FootballState, event: FootballEvent): FootballState {
  const next = structuredClone(state);
  const p = event.payload;
  switch (event.type) {
    case 'CONFIRM_LINEUP': {
      if (next.status !== 'CREATED') throw new Error('Lineups must be confirmed before kickoff.');
      const team = side(p.side);
      const starters = Array.isArray(p.starters) ? p.starters.map((id) => text(id, 'starter')) : [];
      const substitutes = Array.isArray(p.substitutes)
        ? p.substitutes.map((id) => text(id, 'substitute'))
        : [];
      const size = next.settings.playersPerSide;
      if (starters.length !== size) throw new Error(`A lineup requires exactly ${size} starters.`);
      if (starters.length + substitutes.length > next.settings.squadLimit)
        throw new Error('Lineup exceeds the squad limit.');
      if (new Set([...starters, ...substitutes]).size !== starters.length + substitutes.length)
        throw new Error('A player cannot appear twice in a lineup.');
      const lineup: Lineup = { starters, substitutes };
      for (const key of ['goalkeeperId', 'captainId'] as const) {
        if (p[key] === undefined || p[key] === null || p[key] === '') continue;
        const playerId = text(p[key], key);
        if (!starters.includes(playerId)) throw new Error(`${key} must be a starter.`);
        lineup[key] = playerId;
      }
      next.lineups[team] = lineup;
      break;
    }
    case 'START_MATCH':
      if (!next.lineups.HOME || !next.lineups.AWAY)
        throw new Error('Both lineups must be confirmed before kickoff.');
      if (next.phase !== 'PRE_MATCH') throw new Error('Match has already started.');
      next.status = 'LIVE';
      break;
    case 'START_FIRST_HALF':
      if (next.phase !== 'PRE_MATCH' || next.status !== 'LIVE')
        throw new Error('First half cannot start now.');
      startClock(next, event, 'FIRST_HALF');
      break;
    case 'END_FIRST_HALF':
      if (next.phase !== 'FIRST_HALF') throw new Error('First half is not active.');
      if (next.clock.running) stopClock(next, event);
      next.phase = 'HALF_TIME';
      next.status = 'PAUSED';
      break;
    case 'START_SECOND_HALF':
      if (next.phase !== 'HALF_TIME') throw new Error('Second half cannot start now.');
      startClock(next, event, 'SECOND_HALF');
      break;
    case 'END_SECOND_HALF':
      if (next.phase !== 'SECOND_HALF') throw new Error('Second half is not active.');
      if (next.clock.running) stopClock(next, event);
      next.phase = 'FULL_TIME';
      next.status = 'PAUSED';
      break;
    case 'PAUSE_CLOCK':
      requireLive(next);
      stopClock(next, event);
      next.status = 'PAUSED';
      break;
    case 'RESUME_CLOCK':
      if (
        next.status !== 'PAUSED' ||
        !['FIRST_HALF', 'SECOND_HALF', 'EXTRA_TIME_FIRST', 'EXTRA_TIME_SECOND'].includes(next.phase)
      )
        throw new Error('Clock cannot resume now.');
      startClock(next, event, next.phase);
      break;
    case 'SET_ADDED_TIME':
      if (
        !['FIRST_HALF', 'SECOND_HALF', 'EXTRA_TIME_FIRST', 'EXTRA_TIME_SECOND'].includes(next.phase)
      )
        throw new Error('Added time requires an active playing period.');
      next.clock.addedTime[next.phase] = integer(p.minutes, 'minutes');
      break;
    case 'RECORD_GOAL':
    case 'RECORD_PENALTY_GOAL':
      goal(next, event);
      break;
    case 'RECORD_OWN_GOAL':
      goal(next, event, true);
      break;
    case 'RECORD_MISSED_PENALTY': {
      requireLive(next);
      const team = side(p.side);
      assertRostered(next, team, text(p.playerId, 'playerId'));
      next.stats[team].shots++;
      const entry = item(next, event);
      next.penalties.push(entry);
      next.timeline.push(entry);
      break;
    }
    case 'RECORD_ASSIST': {
      const goalSequence = integer(p.goalSequence, 'goalSequence', 1);
      const found = next.goals.find((entry) => entry.sequence === goalSequence);
      if (!found) throw new Error('Goal event was not found.');
      const playerId = text(p.playerId, 'playerId');
      if (!found.side) throw new Error('Goal side is unavailable.');
      assertRostered(next, found.side, playerId);
      found.relatedPlayerId = playerId;
      found.payload.assistPlayerId = playerId;
      const timelineGoal = next.timeline.find((entry) => entry.sequence === goalSequence);
      if (timelineGoal) {
        timelineGoal.relatedPlayerId = playerId;
        timelineGoal.payload.assistPlayerId = playerId;
      }
      break;
    }
    case 'GIVE_YELLOW_CARD':
    case 'GIVE_SECOND_YELLOW':
    case 'GIVE_RED_CARD': {
      requireLive(next);
      const team = side(p.side);
      const playerId = text(p.playerId, 'playerId');
      assertRostered(next, team, playerId);
      if (next.sentOff.includes(playerId)) throw new Error('Player has already been sent off.');
      const previousYellows = next.yellowCards[playerId] ?? 0;
      if (event.type === 'GIVE_YELLOW_CARD') next.stats[team].yellowCards++;
      else next.stats[team].redCards++;
      if (event.type === 'GIVE_YELLOW_CARD') {
        next.yellowCards[playerId] = previousYellows + 1;
      } else if (event.type === 'GIVE_SECOND_YELLOW') {
        if (previousYellows < 1) throw new Error('A second yellow requires a prior yellow card.');
        next.yellowCards[playerId] = previousYellows + 1;
        next.sentOff.push(playerId);
      } else {
        next.sentOff.push(playerId);
      }
      const entry = item(next, event, {
        ...p,
        color: event.type === 'GIVE_YELLOW_CARD' ? 'YELLOW' : 'RED',
        reason: event.type === 'GIVE_SECOND_YELLOW' ? 'SECOND_YELLOW' : p.reason,
      });
      next.cards.push(entry);
      next.timeline.push(entry);
      break;
    }
    case 'SUBSTITUTE_PLAYER': {
      requireLive(next);
      const team = side(p.side);
      const playerOutId = text(p.playerOutId, 'playerOutId');
      const playerInId = text(p.playerInId, 'playerInId');
      const lineup = next.lineups[team];
      if (!lineup?.starters.includes(playerOutId) || !lineup.substitutes.includes(playerInId))
        throw new Error('Substitution players are not eligible.');
      if (
        next.substitutions.filter((entry) => entry.side === team).length >=
        next.settings.substitutionLimit
      )
        throw new Error('Substitution limit reached.');
      lineup.starters = lineup.starters.map((id) => (id === playerOutId ? playerInId : id));
      lineup.substitutes = lineup.substitutes.filter((id) => id !== playerInId);
      const entry = item(next, event, {
        ...p,
        playerId: playerOutId,
        relatedPlayerId: playerInId,
      });
      next.substitutions.push(entry);
      next.timeline.push(entry);
      break;
    }
    case 'START_EXTRA_TIME':
      if (
        !next.settings.extraTimeEnabled ||
        next.phase !== 'FULL_TIME' ||
        next.score.HOME !== next.score.AWAY
      )
        throw new Error('Extra time is not available.');
      startClock(next, event, 'EXTRA_TIME_FIRST');
      break;
    case 'END_EXTRA_TIME_FIRST':
      if (next.phase !== 'EXTRA_TIME_FIRST')
        throw new Error('First extra-time period is not active.');
      if (next.clock.running) stopClock(next, event);
      next.phase = 'EXTRA_TIME_BREAK';
      next.status = 'PAUSED';
      break;
    case 'START_EXTRA_TIME_SECOND':
      if (next.phase !== 'EXTRA_TIME_BREAK')
        throw new Error('Second extra-time period cannot start.');
      startClock(next, event, 'EXTRA_TIME_SECOND');
      break;
    case 'END_EXTRA_TIME':
      if (next.phase !== 'EXTRA_TIME_SECOND')
        throw new Error('Second extra-time period is not active.');
      if (next.clock.running) stopClock(next, event);
      next.phase = 'FULL_TIME';
      next.status = 'PAUSED';
      break;
    case 'START_PENALTY_SHOOTOUT':
      if (
        !next.settings.penaltyShootoutEnabled ||
        next.phase !== 'FULL_TIME' ||
        next.score.HOME !== next.score.AWAY
      )
        throw new Error('Penalty shootout is not available.');
      next.phase = 'SHOOTOUT';
      next.status = 'LIVE';
      break;
    case 'RECORD_SHOOTOUT_ATTEMPT': {
      if (next.phase !== 'SHOOTOUT') throw new Error('Penalty shootout is not active.');
      const team = side(p.side);
      const playerId = text(p.playerId, 'playerId');
      assertRostered(next, team, playerId);
      next.shootout[team].attempts++;
      if (p.scored === true) next.shootout[team].scored++;
      const entry = item(next, event);
      next.penalties.push(entry);
      next.timeline.push(entry);
      break;
    }
    case 'ABANDON_MATCH':
      if (next.clock.running) stopClock(next, event);
      next.phase = 'ABANDONED';
      next.status = 'ABANDONED';
      next.result = { draw: false, abandoned: true };
      break;
    case 'COMPLETE_MATCH': {
      if (!['FULL_TIME', 'SHOOTOUT'].includes(next.phase))
        throw new Error('Playing periods are not finished.');
      let winner: TeamSide | undefined;
      let decidedBy: 'REGULATION' | 'EXTRA_TIME' | 'PENALTIES' = 'REGULATION';
      if (next.score.HOME !== next.score.AWAY)
        winner = next.score.HOME > next.score.AWAY ? 'HOME' : 'AWAY';
      else if (next.phase === 'SHOOTOUT') {
        if (next.shootout.HOME.scored === next.shootout.AWAY.scored)
          throw new Error('Shootout is still tied.');
        winner = next.shootout.HOME.scored > next.shootout.AWAY.scored ? 'HOME' : 'AWAY';
        decidedBy = 'PENALTIES';
      }
      if (next.clock.elapsedSeconds > next.settings.regulationMinutes * 60)
        decidedBy = winner && decidedBy !== 'PENALTIES' ? 'EXTRA_TIME' : decidedBy;
      next.phase = 'COMPLETED';
      next.status = 'COMPLETED';
      next.result = {
        ...(winner ? { winner } : {}),
        draw: !winner,
        abandoned: false,
        decidedBy,
      };
      break;
    }
    case 'RECORD_SHOT': {
      requireLive(next);
      const team = side(p.side);
      if (p.playerId !== undefined && p.playerId !== null)
        assertRostered(next, team, text(p.playerId, 'playerId'));
      const outcome = p.outcome ?? 'OFF_TARGET';
      if (
        typeof outcome !== 'string' ||
        !['ON_TARGET', 'OFF_TARGET', 'BLOCKED', 'WOODWORK'].includes(outcome)
      )
        throw new Error('Shot outcome is invalid.');
      next.stats[team].shots++;
      if (outcome === 'ON_TARGET') {
        next.stats[team].shotsOnTarget++;
        next.stats[other(team)].saves++;
      }
      break;
    }
    case 'RECORD_CORNER':
      requireLive(next);
      next.stats[side(p.side)].corners++;
      break;
    case 'RECORD_FOUL':
    case 'RECORD_OFFSIDE': {
      requireLive(next);
      const team = side(p.side);
      if (p.playerId !== undefined && p.playerId !== null)
        assertRostered(next, team, text(p.playerId, 'playerId'));
      if (event.type === 'RECORD_FOUL') next.stats[team].fouls++;
      else next.stats[team].offsides++;
      break;
    }
    case 'CANCEL_EVENT':
    case 'CORRECT_EVENT':
      throw new Error('Correction events are resolved during rebuild.');
  }
  next.version = event.sequence;
  return next;
}

export function rebuild(events: FootballEvent[], settings: FootballSettings = {}) {
  const ordered = [...events].sort((a, b) => a.sequence - b.sequence);
  const cancelled = new Set<number>();
  const corrections = new Map<number, FootballEvent>();
  for (const event of ordered) {
    if (event.type === 'CANCEL_EVENT')
      cancelled.add(integer(event.payload.targetSequence, 'targetSequence', 1));
    if (event.type === 'CORRECT_EVENT') {
      const target = integer(event.payload.targetSequence, 'targetSequence', 1);
      const replacementType = text(
        event.payload.replacementType,
        'replacementType',
      ) as FootballEventType;
      if (replacementType === 'CANCEL_EVENT' || replacementType === 'CORRECT_EVENT')
        throw new Error('A correction cannot contain another correction.');
      corrections.set(target, {
        ...event,
        sequence: target,
        type: replacementType,
        payload:
          event.payload.replacementPayload && typeof event.payload.replacementPayload === 'object'
            ? (event.payload.replacementPayload as Record<string, unknown>)
            : {},
      });
    }
  }
  let state = createInitialState(settings);
  for (const event of ordered) {
    if (
      event.type === 'CANCEL_EVENT' ||
      event.type === 'CORRECT_EVENT' ||
      cancelled.has(event.sequence)
    )
      continue;
    state = reduce(state, corrections.get(event.sequence) ?? event);
  }
  state.version = ordered.at(-1)?.sequence ?? 0;
  return state;
}

export type FootballMatchProjection = {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
  state: FootballState;
};
export type FootballStanding = {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  rank: number;
};

export function calculateStandings(
  matches: FootballMatchProjection[],
  settings: FootballSettings = {},
) {
  const config = resolveSettings(settings);
  const rows = new Map<string, Omit<FootballStanding, 'rank'>>();
  const row = (teamId: string) => {
    let value = rows.get(teamId);
    if (!value) {
      value = {
        teamId,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
      };
      rows.set(teamId, value);
    }
    return value;
  };
  for (const match of matches) {
    const home = row(match.homeTeamId);
    const away = row(match.awayTeamId);
    if (match.state.status !== 'COMPLETED') continue;
    home.played++;
    away.played++;
    home.goalsFor += match.state.score.HOME;
    home.goalsAgainst += match.state.score.AWAY;
    away.goalsFor += match.state.score.AWAY;
    away.goalsAgainst += match.state.score.HOME;
    const resultWinner = match.state.result?.winner;
    if (!resultWinner && match.state.score.HOME === match.state.score.AWAY) {
      home.drawn++;
      away.drawn++;
      home.points += config.pointsForDraw;
      away.points += config.pointsForDraw;
    } else {
      const winner = resultWinner
        ? resultWinner === 'HOME'
          ? home
          : away
        : match.state.score.HOME > match.state.score.AWAY
          ? home
          : away;
      const loser = winner === home ? away : home;
      winner.won++;
      loser.lost++;
      winner.points += config.pointsForWin;
      loser.points += config.pointsForLoss;
    }
  }
  for (const value of rows.values()) value.goalDifference = value.goalsFor - value.goalsAgainst;
  const compare = (a: Omit<FootballStanding, 'rank'>, b: Omit<FootballStanding, 'rank'>) => {
    for (const key of config.rankingRules) {
      const difference =
        key === 'POINTS'
          ? b.points - a.points
          : key === 'GOAL_DIFFERENCE'
            ? b.goalDifference - a.goalDifference
            : key === 'GOALS_FOR'
              ? b.goalsFor - a.goalsFor
              : key === 'WINS'
                ? b.won - a.won
                : a.teamId.localeCompare(b.teamId);
      if (difference) return difference;
    }
    return a.teamId.localeCompare(b.teamId);
  };
  return [...rows.values()].sort(compare).map((value, index) => ({ ...value, rank: index + 1 }));
}

export function calculatePlayerStatistics(matches: FootballMatchProjection[]) {
  const players = new Map<
    string,
    {
      playerId: string;
      goals: number;
      assists: number;
      yellowCards: number;
      redCards: number;
      cleanSheets: number;
    }
  >();
  const get = (playerId: string) => {
    let value = players.get(playerId);
    if (!value) {
      value = { playerId, goals: 0, assists: 0, yellowCards: 0, redCards: 0, cleanSheets: 0 };
      players.set(playerId, value);
    }
    return value;
  };
  for (const match of matches) {
    if (match.state.status !== 'COMPLETED') continue;
    for (const goalItem of match.state.goals) {
      if (goalItem.playerId && goalItem.type !== 'RECORD_OWN_GOAL') get(goalItem.playerId).goals++;
      if (goalItem.relatedPlayerId) get(goalItem.relatedPlayerId).assists++;
    }
    for (const card of match.state.cards) {
      if (!card.playerId) continue;
      if (card.payload.color === 'YELLOW') get(card.playerId).yellowCards++;
      else get(card.playerId).redCards++;
    }
    for (const team of ['HOME', 'AWAY'] as const) {
      if (match.state.score[other(team)] !== 0) continue;
      for (const playerId of match.state.lineups[team]?.starters ?? []) get(playerId).cleanSheets++;
    }
  }
  return [...players.values()].sort(
    (a, b) => b.goals - a.goals || b.assists - a.assists || a.playerId.localeCompare(b.playerId),
  );
}

export function project(state: FootballState, now: string | number | Date = Date.now()) {
  return {
    sport: 'football' as const,
    status: state.status,
    phase: state.phase,
    score: state.score,
    stats: state.stats,
    playersPerSide: state.settings.playersPerSide,
    halfMinutes: state.settings.halfMinutes,
    extraTimeMinutes: state.settings.extraTimeMinutes,
    shootout: state.shootout,
    clockSeconds: visibleClockSeconds(state, now),
    clock: formatClock(visibleClockSeconds(state, now)),
    clockRunning: state.clock.running,
    clockSegments: state.clock.segments,
    addedTime: state.clock.addedTime,
    lineups: state.lineups,
    timeline: state.timeline,
    goals: state.goals,
    cards: state.cards,
    substitutions: state.substitutions,
    result: state.result,
    version: state.version,
  };
}
